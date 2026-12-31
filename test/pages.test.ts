import { afterEach, describe, expect, it, vi } from "vitest";
import type { Finding, Report } from "../src/findings.js";
import { pageSlug, sharedFindings, slowestPage, uniqueSlugs } from "../src/pages.js";
import { printPagesSummary } from "../src/report.js";

const finding = (check: string, recipe: string | null, impact = 100): Finding => ({ check, recipe, problem: `${check} problem`, savings: {}, impact, items: [] });
const report = (url: string, score: number, findings: Finding[]): Report => ({
  url, measuredAt: "", device: "mobile", lighthouseVersion: "13", score, metrics: { lcp: 3200, cls: 0.05, tbt: 120, weight: 900 * 1024 }, findings,
});

afterEach(() => vi.restoreAllMocks());

describe("pageSlug", () => {
  it("names a page after its path", () => {
    expect(pageSlug("http://localhost:8080/")).toBe("home");
    expect(pageSlug("http://localhost:8080")).toBe("home");
    expect(pageSlug("http://localhost:8080/blog/first-post/")).toBe("blog-first-post");
    expect(pageSlug("http://localhost:8080/About.html")).toBe("about");
    expect(pageSlug("http://localhost:8080/docs/index.html")).toBe("docs");
    expect(pageSlug("http://localhost:8080/search?q=x")).toBe("search");
  });

  it("names a page after what follows the # when that is a page", () => {
    expect(pageSlug("http://a/#/quickstart")).toBe("quickstart");
    expect(pageSlug("http://a/docs/#/zh-cn/themes?id=dark")).toBe("docs-zh-cn-themes");
    expect(pageSlug("http://a/#!/about")).toBe("about");
    expect(pageSlug("http://a/index.html#/about")).toBe("about");
    expect(pageSlug("http://a/#/")).toBe("home");
    // a place on the page, not another page
    expect(pageSlug("http://a/blog/#comments")).toBe("blog");
  });

  it("numbers pages that would share a name", () => {
    expect(uniqueSlugs(["http://a:1/", "http://a:2/", "http://a:1/blog/", "http://a:1/index.html"])).toEqual(["home", "home-2", "blog", "home-3"]);
  });

  it("keeps the letters of an address that isn't in English", () => {
    expect(pageSlug("http://a/ब्लॉग/")).toBe("ब्लॉग");
    expect(pageSlug("http://a/über-uns")).toBe("über-uns");
    expect(pageSlug("http://a/100%")).toBe("100");
  });

  it("shortens a very long address, so the report can be saved", () => {
    expect(pageSlug("http://a/" + "word-".repeat(80)).length).toBeLessThanOrEqual(150);
    expect(Buffer.byteLength(pageSlug("http://a/" + "ब्लॉग".repeat(60)))).toBeLessThanOrEqual(150);
  });

  it("never gives a numbered name that another page already has", () => {
    expect(uniqueSlugs(["http://a/x", "http://a/x-2", "http://a/x/"])).toEqual(["x", "x-2", "x-3"]);
    expect(uniqueSlugs(["http://a/x", "http://a/x/", "http://a/x-2"])).toEqual(["x", "x-3", "x-2"]);
  });
});

describe("sharedFindings", () => {
  const reports = [
    report("http://x/", 70, [finding("render-blocking-insight", "render-blocking", 300), finding("image-delivery-insight", "images", 900)]),
    report("http://x/blog/", 85, [finding("render-blocking-insight", "render-blocking", 300), finding("font-display-insight", "fonts")]),
    report("http://x/about/", 60, [finding("render-blocking-insight", "render-blocking", 300), finding("font-display-insight", "fonts"), finding("image-delivery-insight", "images", 50)]),
  ];

  it("lists problems on two or more pages, most pages first", () => {
    const shared = sharedFindings(reports, ["home", "blog", "about"]);
    expect(shared.map((s) => s.check)).toEqual(["render-blocking-insight", "image-delivery-insight", "font-display-insight"]);
    expect(shared[0].pages).toEqual(["home", "blog", "about"]);
    expect(shared[1]).toMatchObject({ recipe: "images", pages: ["home", "about"] });
  });

  it("leaves out problems on one page only", () => {
    expect(sharedFindings([reports[0], report("http://x/a/", 99, [])], ["home", "a"])).toEqual([]);
  });

  it("finds the slowest page", () => {
    expect(slowestPage(reports)).toBe(2);
    expect(slowestPage([reports[1], reports[1]])).toBe(0);
  });

  it("prints a table, the shared problems and where to start", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const slugs = ["home", "blog", "about"];
    printPagesSummary(reports, slugs, sharedFindings(reports, slugs), slowestPage(reports));
    const text = log.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(text).toContain("3 pages");
    expect(text).toMatch(/about\s+60\s+3\.2 s\s+0\.050\s+120 ms\s+900 KB\s+3/);
    expect(text).toContain("render-blocking-insight problem (3 of 3 pages)  fix: vitalsfix recipe render-blocking");
    expect(text).toContain("Slowest page: about (http://x/about/). Start there, after the shared problems.");
  });

  it("doesn't point at a slowest page when every page is fast", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const fast = [report("http://x/", 98, []), report("http://x/b/", 95, [])];
    printPagesSummary(fast, ["home", "b"], [], 1);
    expect(log.mock.calls.join("\n")).not.toContain("Slowest page");
  });
});
