import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHECKS, compare, toReport, type Report } from "../src/findings.js";
import type { LighthouseResult } from "../src/lighthouse.js";

const lhr = JSON.parse(readFileSync(new URL("./fixtures/slow-site.lhr.json", import.meta.url), "utf8")) as LighthouseResult;

describe("toReport on a real Lighthouse 13 result of the slow test site", () => {
  const report = toReport(lhr);

  it("reads the score and Core Web Vitals", () => {
    expect(report.score).toBe(52);
    expect(report.metrics.lcp).toBeGreaterThan(10_000);
    expect(report.metrics.cls).toBeCloseTo(0.225, 2);
    expect(report.device).toBe("mobile");
  });

  it("finds every mistake the test site was built with", () => {
    const checks = report.findings.map((f) => f.check);
    for (const id of ["image-delivery-insight", "unused-javascript", "unused-css-rules", "render-blocking-insight",
      "cls-culprits-insight", "lcp-discovery-insight", "unsized-images"]) {
      expect(checks).toContain(id);
    }
  });

  it("puts the biggest win first", () => {
    expect(report.findings[0].check).toBe("image-delivery-insight");
    const impacts = report.findings.map((f) => f.impact);
    expect([...impacts].sort((a, b) => b - a)).toEqual(impacts);
  });

  it("links known checks to recipes and says the problem plainly", () => {
    const images = report.findings.find((f) => f.check === "image-delivery-insight")!;
    expect(images.recipe).toBe("images");
    expect(images.problem).toBe(CHECKS["image-delivery-insight"].problem);
    expect(images.items[0]).toMatchObject({ element: "body > img.hero", url: expect.stringContaining("hero.png") });
    expect(images.items[0].wastedBytes).toBeGreaterThan(1_000_000);
  });

  it("turns checklist checks into readable notes", () => {
    const lcp = report.findings.find((f) => f.check === "lcp-discovery-insight")!;
    expect(lcp.items.map((i) => i.note)).toContain("LCP resources shouldn’t use loading=lazy");
  });

  it("leaves out metrics and Lighthouse's hidden checks", () => {
    const checks = report.findings.map((f) => f.check);
    expect(checks).not.toContain("largest-contentful-paint");
    expect(checks).not.toContain("interactive");
    expect(checks).not.toContain("layout-shifts");
  });
});

describe("compare", () => {
  const before = toReport(lhr);
  const fixedImages: Report = {
    ...before,
    score: 78,
    metrics: { ...before.metrics, lcp: 4_000 },
    findings: before.findings.filter((f) => f.check !== "image-delivery-insight"),
  };

  it("reports the score change, metric changes and fixed checks", () => {
    const c = compare(before, fixedImages);
    expect(c.scoreBefore).toBe(52);
    expect(c.scoreAfter).toBe(78);
    expect(c.metrics.find((m) => m.metric === "lcp")!.change).toBeLessThan(0);
    expect(c.fixed).toEqual(["image-delivery-insight"]);
    expect(c.regressed).toBe(false);
  });

  it("calls a drop beyond run-to-run noise a regression, but not a small wobble", () => {
    expect(compare(before, { ...before, score: before.score - 2 }).regressed).toBe(false);
    expect(compare(before, { ...before, score: before.score - 8 }).regressed).toBe(true);
  });
});
