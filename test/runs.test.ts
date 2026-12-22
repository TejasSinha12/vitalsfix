import { afterEach, describe, expect, it, vi } from "vitest";
import { compare, runSpreadOf, unsteadyCls, unsteadyMetrics, type Report } from "../src/findings.js";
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

  it("names the LCP elements when the runs didn't agree on which one was the largest", () => {
    /** A run whose LCP element is the given selector. */
    const withElement = (lcp: number, selector: string) => {
      const r = run(0.9, 1780, lcp);
      r.audits["lcp-breakdown-insight"] = { id: "lcp-breakdown-insight", title: "", score: 1, details: { type: "list", items: [
        { type: "table", items: [{ subpart: "timeToFirstByte", label: "Time to first byte", duration: 5 }, { subpart: "elementRenderDelay", label: "Element render delay", duration: 500 }] },
        { type: "node", selector },
      ] } } as LighthouseResult["audits"][string];
      return r;
    };
    // the real 5 runs of beautiful-jekyll's home page (one build): the subheading won 3 runs, the first post's text 2
    const heading = "div.row > div.col-xl-8 > div.page-heading > span.page-subheading";
    const post = "ul.posts-list > li.post-preview > article > div.post-entry";
    const spread = runSpreadOf([withElement(4449, post), withElement(2771, heading), withElement(2863, heading), withElement(4362, post), withElement(2800, heading)])!;
    expect(spread.lcpElements).toEqual([
      { element: heading, runs: 3, lcp: [2771, 2863] },
      { element: post, runs: 2, lcp: [4362, 4449] },
    ]);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    printReport({ ...base, metrics: { fcp: 1780, lcp: 2800 }, runs: spread });
    const text = log.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(text).toContain("The largest element was not the same in every run:");
    expect(text).toContain("div.page-heading > span.page-subheading: 3 runs, LCP 2.8 s");
    expect(text).toContain("article > div.post-entry: 2 runs, LCP 4.4 s");
    expect(text).not.toContain("how busy the machine is");
    const before = { ...base, metrics: { fcp: 1780, lcp: 2800 }, runs: spread };
    expect(compare(before, base).mismatches).toContain("the before report's 5 runs disagreed on LCP (2.8 s to 4.4 s) and on which element was the largest, so a change that size can be noise");
    expect(spread.lcpUnnamed).toBeUndefined();
    // a run with no LCP element is counted, so the listed runs add up to all of them
    const partly = runSpreadOf([withElement(4449, post), withElement(2771, heading), run(0.9, 1780, 2800)])!;
    expect(partly.lcpUnnamed).toBe(1);
    log.mockClear();
    printReport({ ...base, metrics: { fcp: 1780, lcp: 2800 }, runs: partly });
    expect(log.mock.calls.map((c) => c.join(" ")).join("\n")).toContain("not named by Lighthouse: 1 run");
    // the same element in every run: nothing to name
    expect(runSpreadOf([withElement(2771, heading), withElement(4449, heading)])!.lcpElements).toBeUndefined();
  });

  it("warns when layout shift was far higher in some runs than in others", () => {
    const withCls = (cls: number) => {
      const r = run(0.9, 1700, 3000);
      r.audits["cumulative-layout-shift"] = { id: "cumulative-layout-shift", title: "", score: 1, numericValue: cls };
      return r;
    };
    const spread = runSpreadOf([withCls(0.7661), withCls(0), withCls(0.7661)])!;
    expect(spread.cls).toEqual([0, 0.766]);
    const report = { ...base, metrics: { cls: 0.766 }, runs: spread };
    expect(unsteadyCls(report)).toEqual({ min: 0, max: 0.766 });
    expect(reportMarkdown(report)).toContain("The 3 runs disagreed on layout shift: CLS 0.000 to 0.766.");
    expect(compare(report, base).mismatches).toEqual(["the before report's 3 runs disagreed on layout shift (CLS 0.000 to 0.766), so a change that size can be noise"]);
    // the real 5 runs of Dimension with its fonts and icons fixed: over 0.1 in all, but 8 times apart
    expect(unsteadyCls({ ...base, runs: { count: 5, cls: [0.105, 0.824] } })).toEqual({ min: 0.105, max: 0.824 });
    // much the same in every run, good in every run, or barely across the line: nothing to warn about
    for (const cls of [[0.745, 0.824], [0, 0.09], [0.08, 0.11]] as [number, number][]) expect(unsteadyCls({ ...base, runs: { count: 3, cls } })).toBeUndefined();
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
