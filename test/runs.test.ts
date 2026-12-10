import { afterEach, describe, expect, it, vi } from "vitest";
import { compare, runSpreadOf, unsteadyMetrics, type Report } from "../src/findings.js";
import { medianRun, type LighthouseResult } from "../src/lighthouse.js";
import { reportMarkdown } from "../src/markdown.js";
import { printReport } from "../src/report.js";

/** A Lighthouse result with only a score, first paint and LCP. */
function run(score: number, fcp: number, lcp: number): LighthouseResult {
  return {
    lighthouseVersion: "13.6.0", requestedUrl: "http://127.0.0.1/", finalDisplayedUrl: "http://127.0.0.1/", fetchTime: "",
    categories: { performance: { score, auditRefs: [] } },
    audits: {
      "first-contentful-paint": { id: "first-contentful-paint", title: "", score: 1, numericValue: fcp },
      "largest-contentful-paint": { id: "largest-contentful-paint", title: "", score: 1, numericValue: lcp },
    },
  } as unknown as LighthouseResult;
}

const base: Report = { url: "http://127.0.0.1/", measuredAt: "", device: "mobile", lighthouseVersion: "13.6.0", score: 100, metrics: { fcp: 756, lcp: 756 }, findings: [] };

afterEach(() => vi.restoreAllMocks());

describe("several runs of one page", () => {
  it("keeps the run with the median score", () => {
    const runs = [run(0.9, 1, 1), run(0.5, 2, 2), run(1, 3, 3)];
    expect(medianRun(runs)).toBe(runs[0]);
  });

  it("records the lowest and highest first paint and LCP, and nothing for one run", () => {
    // the real spread of 5 runs of one SvelteKit blog post (same build)
    expect(runSpreadOf([run(1, 753, 2404), run(1, 1380, 2417), run(1, 1368, 2406)])).toEqual({ count: 3, fcp: [753, 1380], lcp: [2404, 2417] });
    expect(runSpreadOf([run(1, 756, 756)])).toBeUndefined();
  });

  it("calls runs unsteady only when they differ by 40% and 300 ms", () => {
    expect(unsteadyMetrics({ ...base, runs: { count: 5, fcp: [756, 1400], lcp: [756, 1400] } })).toEqual([
      { metric: "fcp", min: 756, max: 1400 },
      { metric: "lcp", min: 756, max: 1400 },
    ]);
    // 40% but only 100 ms: normal noise on a fast page
    expect(unsteadyMetrics({ ...base, runs: { count: 5, fcp: [250, 350] } })).toEqual([]);
    // 400 ms but only 10%: normal noise on a slow page
    expect(unsteadyMetrics({ ...base, runs: { count: 5, lcp: [4000, 4400] } })).toEqual([]);
    expect(unsteadyMetrics(base)).toEqual([]);
  });

  it("warns in the audit and in Markdown when the runs disagreed", () => {
    const report = { ...base, runs: { count: 5, fcp: [756, 1400] as [number, number], lcp: [756, 1400] as [number, number] } };
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    printReport(report);
    const text = log.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(text).toContain("The 5 runs disagreed: first paint 756 ms to 1.4 s, LCP 756 ms to 1.4 s.");
    expect(reportMarkdown(report)).toContain("⚠️ The 5 runs disagreed: first paint 756 ms to 1.4 s");
    log.mockClear();
    printReport(base);
    expect(log.mock.calls.join("\n")).not.toContain("disagreed");
  });

  it("tells compare that a change in an unsteady metric can be noise", () => {
    const before = { ...base, metrics: { fcp: 1517, lcp: 1517 }, runs: { count: 5, fcp: [1385, 1520] as [number, number] } };
    const after = { ...base, runs: { count: 5, fcp: [756, 1400] as [number, number] } };
    expect(compare(before, after).mismatches).toEqual([
      "the after report's 5 runs disagreed on first paint (756 ms to 1.4 s), so a change that size can be noise",
    ]);
    expect(compare(before, { ...after, runs: undefined }).mismatches).toEqual([]);
  });
});
