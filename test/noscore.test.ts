import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compare, toReport } from "../src/findings.js";
import { medianRun, type LighthouseResult } from "../src/lighthouse.js";
import { comparisonMarkdown, foldersMarkdown, pagesMarkdown, reportMarkdown } from "../src/markdown.js";
import { printComparison, printFoldersSummary, printPagesSummary, printReport } from "../src/report.js";

const scored = JSON.parse(readFileSync(new URL("./fixtures/slow-site.lhr.json", import.meta.url), "utf8")) as LighthouseResult;
// what Lighthouse returns when a page is still loading at its time limit: no blocking time, so no score
const cut = structuredClone(scored);
cut.categories.performance.score = null;
cut.audits["total-blocking-time"] = { id: "total-blocking-time", title: "", score: null, scoreDisplayMode: "error" };
const before = toReport(scored);
const after = toReport(cut);

function printed(print: () => void): string {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  print();
  return log.mock.calls.map((c) => c.join(" ")).join("\n");
}
afterEach(() => vi.restoreAllMocks());

describe("a page without a score", () => {
  it("is not reported as 0", () => {
    expect(after.noScore).toBe(true);
    expect(before.noScore).toBeUndefined();
    for (const text of [printed(() => printReport(after)), reportMarkdown(after)]) {
      expect(text).toMatch(/Score \S*none/);
      expect(text).toContain("still loading at Lighthouse's time limit");
      expect(text).not.toContain("0/100");
    }
    expect(printed(() => printPagesSummary([before, after], ["a", "b"], [], 1))).toMatch(/^ {2}b +none/m);
    expect(pagesMarkdown([before, after], ["a", "b"], [])).toContain("| b | none |");
  });

  it("is neither slower nor faster than another", () => {
    const c = compare(before, after);
    expect(c).toMatchObject({ noScore: ["after"], regressed: false });
    expect(c.mismatches).toContainEqual(expect.stringContaining("the after report has no score"));
    for (const text of [printed(() => printComparison(c)), comparisonMarkdown(c)]) {
      expect(text).toMatch(/(->|→) \S*none/);
      expect(text).toContain("Can't say whether it got slower");
      expect(text).not.toContain("No regression");
    }
    expect(printed(() => printFoldersSummary([{ ...c, page: "home" }], [], []))).toMatch(/home +\d+ -> none$/m);
    expect(foldersMarkdown([{ ...c, page: "home" }], [], [])).toMatch(/\| home \| \d+ \| none \| - \| ⚠️ no score \|/);
  });

  it("loses to a run that has one", () => {
    expect(medianRun([cut, scored, cut])).toBe(scored);
    expect(medianRun([cut, cut])).toBe(cut);
  });
});
