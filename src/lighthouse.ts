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

/** Measure one page with Lighthouse in headless Chrome. Only the performance category is run. */
export async function measure(url: string, options: RunOptions = {}): Promise<LighthouseResult> {
  const chrome = await chromeLauncher.launch({ chromeFlags: ["--headless=new", "--no-first-run", "--disable-extensions"] });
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

/**
 * Measure a page several times and keep the run with the median score. Single Lighthouse runs vary by a few
 * points, so comparing before and after on one run each can call a real improvement a regression.
 */
export async function measureMedian(url: string, runs: number, options: RunOptions = {}): Promise<LighthouseResult> {
  const results: LighthouseResult[] = [];
  for (let i = 0; i < Math.max(1, runs); i++) results.push(await measure(url, options));
  results.sort((a, b) => (a.categories.performance.score ?? 0) - (b.categories.performance.score ?? 0));
  return results[Math.floor(results.length / 2)];
}
