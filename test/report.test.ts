import { afterEach, describe, expect, it, vi } from "vitest";
import { compare, type Report } from "../src/findings.js";
import { printComparison, printReport } from "../src/report.js";

function printed(report: Report, print: (r: Report) => void = printReport): string {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  print(report);
  return log.mock.calls.map((c) => c.join(" ")).join("\n");
}

const lcp = {
  element: "main > p",
  phases: [
    { phase: "server" as const, label: "Time to first byte", ms: 40, share: 5 },
    { phase: "drawing" as const, label: "Element render delay", ms: 760, share: 95 },
  ],
  biggest: "drawing" as const,
  recipe: "render-blocking",
};

const base: Report = {
  url: "http://localhost:4321/", measuredAt: "", device: "mobile", lighthouseVersion: "13", score: 100,
  metrics: { lcp: 753 }, lcp, findings: [],
};

afterEach(() => vi.restoreAllMocks());

describe("printReport", () => {
  it("doesn't send a fast page after an LCP fix", () => {
    const text = printed(base);
    expect(text).toContain("server 5%, drawing 95%");
    expect(text).toContain("LCP is already good");
    expect(text).not.toContain("vitalsfix recipe render-blocking");
  });

  it("names the recipe for the longest phase when LCP is slow", () => {
    const text = printed({ ...base, score: 60, metrics: { lcp: 4200 } });
    expect(text).toContain("mostly drawing (Element render delay): vitalsfix recipe render-blocking");
  });

  it("says thing, not things, for one finding", () => {
    const finding = { check: "cache-insight", recipe: "caching", problem: "Files are not cached", savings: {}, impact: 1, items: [] };
    expect(printed({ ...base, findings: [finding] })).toContain("1 thing to fix");
  });
});

describe("printComparison", () => {
  it("shows page weight saved, even when the score stays at 100", () => {
    const before = { ...base, metrics: { lcp: 753, weight: 600 * 1024 } };
    const after = { ...base, metrics: { lcp: 753, weight: 460 * 1024 } };
    const text = printed(before, (b) => printComparison(compare(b, after)));
    expect(text).toMatch(/Page weight\s+600 KB ->\s+460 KB\s+.*-140 KB/);
    expect(text).toContain("No regression.");
  });
});
