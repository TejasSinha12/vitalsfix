import * as chromeLauncher from "chrome-launcher";
import { lcpRedraw, type LcpRedraw } from "./redraw.js";

/** The parts of a Lighthouse result vitalsfix reads. */
export interface LighthouseAudit {
  id: string;
  title: string;
  score: number | null;
  scoreDisplayMode?: string;
  displayValue?: string;
  numericValue?: number;
  metricSavings?: Record<string, number>;
  details?: { type?: string; items?: unknown[]; headings?: unknown[] } & Record<string, unknown>;
}

export interface LighthouseResult {
  lighthouseVersion: string;
  requestedUrl?: string;
  finalDisplayedUrl?: string;
  fetchTime?: string;
  categories: { performance: { score: number | null; auditRefs: { id: string; group?: string; weight?: number }[] } };
  audits: Record<string, LighthouseAudit>;
  /** From the trace, which is not part of the result: the largest text was drawn twice (see redraw.ts). */
  lcpRedraw?: LcpRedraw;
  /** Warnings the page wrote to the console, which errors-in-console leaves out (see hydration.ts). */
  consoleWarnings?: string[];
}

/** Which version of a page to load. */
export interface PageOptions {
  /** As a desktop instead of a phone (Lighthouse's default is a mid-range phone on 4G). */
  desktop?: boolean;
  /** As a visitor whose device is in dark mode sees it. */
  dark?: boolean;
  /** Addresses the browser doesn't load, to see what they cost: parts of an address, with * for anything (see blockPatterns). */
  block?: string[];
}

/**
 * What --block names as Chrome reads it: "googletagmanager.com" is every address with that in it. Commas separate several, and a
 * pattern with a * of its own is taken as it is ("*.js").
 */
export function blockPatterns(given: string[]): string[] {
  const names = given.flatMap((g) => g.split(",")).map((g) => g.trim()).filter(Boolean);
  return [...new Set(names)].map((n) => (n.includes("*") ? n : `*${n}*`));
}

export interface RunOptions extends PageOptions {
  /**
   * Slow Chrome's connection and processor down for real. Lighthouse's default loads the page at full speed and calculates
   * what a slow phone would have seen, which can leave out the wait for scripts that draw the page: an Angular portfolio
   * got a first paint of 0.6 s that way and 3.1 s with a slowed connection.
   */
  throttled?: boolean;
}

/**
 * preferredColorScheme is 0 for dark and 1 for light, the default here. Without it headless Chrome takes the computer's own setting: on a Mac in dark mode
 * Quarto's docs were measured with their dark pictures, so a report from the evening (macOS can switch by itself) or
 * from a CI server was about another page than one from the morning.
 */
const CHROME_FLAGS = ["--headless=new", "--no-first-run", "--disable-extensions"];

/**
 * Start headless Chrome, trying a second time if the first start fails. On a busy machine or CI runner Chrome can
 * take longer than chrome-launcher's default 25 s to report its debugging port ("waiting for dynamic debugging port
 * in chrome-err.log"), so wait up to 60 s and then try once more with a fresh Chrome.
 */
export async function launchChrome(
  launch: (opts: chromeLauncher.Options) => Promise<chromeLauncher.LaunchedChrome> = chromeLauncher.launch,
  attempts = 2,
  dark = false,
): Promise<chromeLauncher.LaunchedChrome> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await launch({ chromeFlags: [...CHROME_FLAGS, `--blink-settings=preferredColorScheme=${dark ? 0 : 1}`], maxConnectionRetries: 120 });
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Chrome did not start (tried ${attempts} times): ${(lastError as Error)?.message ?? lastError}`);
}

/** Lighthouse loaded the page but reported a runtime error, with its code (e.g. "NO_FCP"). */
export class LoadError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

/**
 * Runtime errors worth one more try with a fresh Chrome. NO_FCP ("The page did not paint any content") came twice on
 * one day of measuring a Fuwari (Astro) blog served with `npx serve`, each time on a page that loaded fine in every
 * other run, and the second try painted. Before, one such run threw away the other runs of a `--runs 5` audit.
 */
export const RETRY_CODES = new Set(["NO_FCP"]);

/** Audits outside the performance category that explain its numbers (see hydration.ts). They don't change the score. */
const EXTRA_AUDITS = ["errors-in-console"];

/** Measure one page with Lighthouse in headless Chrome. Only the performance category is run, and EXTRA_AUDITS. */
export async function measure(url: string, options: RunOptions = {}): Promise<LighthouseResult> {
  // loaded here, not at the top: `recipe`, `compare` and `init` never measure, and loading Lighthouse takes far longer
  // than all of their own work
  const [{ default: lighthouse }, { default: desktopConfig }] = await Promise.all([
    import("lighthouse"),
    import("lighthouse/core/config/desktop-config.js"),
  ]);
  const chrome = await launchChrome(undefined, undefined, options.dark);
  try {
    const result = await lighthouse(
      url,
      { port: chrome.port, output: "json", logLevel: "error", onlyCategories: ["performance"], onlyAudits: EXTRA_AUDITS, ...(options.throttled ? { throttlingMethod: "devtools" as const } : {}), ...(options.block?.length ? { blockedUrlPatterns: blockPatterns(options.block) } : {}) },
      options.desktop ? desktopConfig : undefined,
    );
    if (!result) throw new Error("Lighthouse returned no result for " + url);
    const lhr = result.lhr as unknown as LighthouseResult & { runtimeError?: { code: string; message: string } };
    if (lhr.runtimeError) throw new LoadError(`Lighthouse could not load ${url}: ${lhr.runtimeError.message}`, lhr.runtimeError.code);
    const trace = (result.artifacts as unknown as { Trace?: { traceEvents: Parameters<typeof lcpRedraw>[0] } }).Trace;
    const redraw = trace && lcpRedraw(trace.traceEvents);
    if (redraw) lhr.lcpRedraw = redraw;
    const messages = (result.artifacts as unknown as { ConsoleMessages?: { level?: string; text?: string }[] }).ConsoleMessages ?? [];
    const warnings = messages.filter((m) => m.level === "warning" && m.text).map((m) => m.text!);
    if (warnings.length) lhr.consoleWarnings = warnings;
    return lhr;
  } finally {
    await chrome.kill();
  }
}

/**
 * Measure a page `runs` times (at least once) and return every result, in the order they ran. A run that fails with
 * one of RETRY_CODES is tried once more; a page that fails twice in a row stops the audit with that error.
 */
export async function measureRuns(
  url: string,
  runs: number,
  options: RunOptions = {},
  measureOnce: (url: string, options: RunOptions) => Promise<LighthouseResult> = measure,
): Promise<LighthouseResult[]> {
  const results: LighthouseResult[] = [];
  for (let i = 0; i < Math.max(1, runs); i++) {
    try {
      results.push(await measureOnce(url, options));
    } catch (error) {
      if (!(error instanceof LoadError) || !RETRY_CODES.has(error.code)) throw error;
      results.push(await measureOnce(url, options));
    }
  }
  return results;
}

/**
 * The run with the median performance score. Single Lighthouse runs vary by a few points, so comparing before and
 * after on one run each can call a real improvement a regression.
 */
export function medianRun(results: LighthouseResult[]): LighthouseResult {
  // a run that hit Lighthouse's time limit has no score (see Report.noScore): it only counts when every run did
  const scored = results.filter((r) => r.categories.performance.score !== null);
  const sorted = [...(scored.length ? scored : results)].sort((a, b) => (a.categories.performance.score ?? 0) - (b.categories.performance.score ?? 0));
  return sorted[Math.floor(sorted.length / 2)];
}
