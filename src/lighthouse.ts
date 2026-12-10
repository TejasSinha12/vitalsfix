import * as chromeLauncher from "chrome-launcher";
import lighthouse from "lighthouse";
import desktopConfig from "lighthouse/core/config/desktop-config.js";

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
}

export interface RunOptions {
  /** Measure as a desktop instead of a phone (Lighthouse's default is a mid-range phone on 4G). */
  desktop?: boolean;
}

const CHROME_FLAGS = ["--headless=new", "--no-first-run", "--disable-extensions"];

/**
 * Start headless Chrome, trying a second time if the first start fails. On a busy machine or CI runner Chrome can
 * take longer than chrome-launcher's default 25 s to report its debugging port ("waiting for dynamic debugging port
 * in chrome-err.log"), so wait up to 60 s and then try once more with a fresh Chrome.
 */
export async function launchChrome(
  launch: (opts: chromeLauncher.Options) => Promise<chromeLauncher.LaunchedChrome> = chromeLauncher.launch,
  attempts = 2,
): Promise<chromeLauncher.LaunchedChrome> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await launch({ chromeFlags: CHROME_FLAGS, maxConnectionRetries: 120 });
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Chrome did not start (tried ${attempts} times): ${(lastError as Error)?.message ?? lastError}`);
}

/** Measure one page with Lighthouse in headless Chrome. Only the performance category is run. */
export async function measure(url: string, options: RunOptions = {}): Promise<LighthouseResult> {
  const chrome = await launchChrome();
  try {
    const result = await lighthouse(
      url,
      { port: chrome.port, output: "json", logLevel: "error", onlyCategories: ["performance"] },
      options.desktop ? desktopConfig : undefined,
    );
    if (!result) throw new Error("Lighthouse returned no result for " + url);
    const lhr = result.lhr as unknown as LighthouseResult & { runtimeError?: { code: string; message: string } };
    if (lhr.runtimeError) throw new Error(`Lighthouse could not load ${url}: ${lhr.runtimeError.message}`);
    return lhr;
  } finally {
    await chrome.kill();
  }
}

/** Measure a page `runs` times (at least once) and return every result, in the order they ran. */
export async function measureRuns(url: string, runs: number, options: RunOptions = {}): Promise<LighthouseResult[]> {
  const results: LighthouseResult[] = [];
  for (let i = 0; i < Math.max(1, runs); i++) results.push(await measure(url, options));
  return results;
}

/**
 * The run with the median performance score. Single Lighthouse runs vary by a few points, so comparing before and
 * after on one run each can call a real improvement a regression.
 */
export function medianRun(results: LighthouseResult[]): LighthouseResult {
  const sorted = [...results].sort((a, b) => (a.categories.performance.score ?? 0) - (b.categories.performance.score ?? 0));
  return sorted[Math.floor(sorted.length / 2)];
}
