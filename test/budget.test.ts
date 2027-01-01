import { describe, expect, it } from "vitest";
import { checkBudget, parseBudget } from "../src/budget.js";
import type { Report } from "../src/findings.js";

const report = { score: 72, metrics: { fcp: 1800, lcp: 3100, tbt: 150, cls: 0.12, speedIndex: 2900 }, findings: [] } as unknown as Report;

describe("parseBudget", () => {
  it("reads a bare number as the minimum score", () => {
    expect(parseBudget("90")).toEqual({ score: 90, metrics: {} });
  });

  it("reads score and metric limits, with units", () => {
    expect(parseBudget("score=85, lcp=2.5s, tbt=200ms, cls=0.1, si=3400")).toEqual({
      score: 85,
      metrics: { lcp: 2500, tbt: 200, cls: 0.1, speedIndex: 3400 },
    });
  });

  it("reads page weight in bytes, KB or MB", () => {
    expect(parseBudget("weight=1.5mb").metrics.weight).toBe(1572864);
    expect(parseBudget("weight=800kb").metrics.weight).toBe(819200);
    expect(() => parseBudget("lcp=2mb")).toThrow(/not a number/);
  });

  it("doesn't take a word every object knows for a limit", () => {
    expect(() => parseBudget("constructor=5")).toThrow(/Unknown budget "constructor"/);
  });

  it("explains bad budgets", () => {
    expect(() => parseBudget("inp=200")).toThrow(/Unknown budget "inp"/);
    expect(() => parseBudget("lcp=fast")).toThrow(/not a number/);
    expect(() => parseBudget("120")).toThrow(/0 to 100/);
    expect(() => parseBudget(" , ")).toThrow(/empty/);
  });
});

describe("checkBudget", () => {
  it("passes when everything is within the limits", () => {
    expect(checkBudget(report, parseBudget("score=70,lcp=3100,cls=0.15"))).toEqual([]);
  });

  it("lists each limit the page is over", () => {
    expect(checkBudget(report, parseBudget("score=90,lcp=2500,tbt=200,cls=0.1"))).toEqual([
      { what: "score", limit: 90, actual: 72 },
      { what: "lcp", limit: 2500, actual: 3100 },
      { what: "cls", limit: 0.1, actual: 0.12 },
    ]);
  });
});

describe("a limit with the wrong unit", () => {
  it("is refused instead of read as another number", () => {
    // 0.1s was read as a CLS limit of 100, which no page is over
    expect(() => parseBudget("cls=0.1s")).toThrow('"0.1s" is not a number in the budget for cls');
    expect(() => parseBudget("90ms")).toThrow("is not a number");
    expect(() => parseBudget("lcp=2500=1")).toThrow("is not a number");
  });
});
