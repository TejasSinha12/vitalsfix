import { afterEach, describe, expect, it, vi } from "vitest";
import { compare, type Report } from "../src/findings.js";
import { comparisonMarkdown } from "../src/markdown.js";
import { fileName, formatBytes, isNoise, itemLines, itemText, printComparison, printFoldersSummary, printReport, problemName, sharesMayMislead, shortUrl, shownLines } from "../src/report.js";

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
  it("warns that numbers from a dev server don't count", () => {
    expect(printed({ ...base, devServer: "Vite dev server (npm run dev)" })).toContain("This page comes from a Vite dev server (npm run dev). Dev servers are slow on purpose");
    vi.restoreAllMocks();
    expect(printed(base)).not.toContain("Dev servers");
  });

  it("doesn't send a fast page after an LCP fix", () => {
    const text = printed(base);
    expect(text).toContain("server 5%, drawing 95%");
    expect(text).toContain("LCP is already good");
    expect(text).not.toContain("vitalsfix recipe render-blocking");
  });

  it("names the recipe for the longest phase when LCP is slow", () => {
    const slowPhases = lcp.phases.map((p) => ({ ...p, ms: p.ms * 4 }));
    const text = printed({ ...base, score: 60, metrics: { lcp: 4200 }, lcp: { ...lcp, phases: slowPhases } });
    expect(text).toContain("mostly drawing (Element render delay): vitalsfix recipe render-blocking");
    expect(text).not.toContain("simulated");
  });

  it("says the shares may mislead when the simulated LCP is far slower than the real load", () => {
    const report = { ...base, score: 40, metrics: { lcp: 12_154 } };
    expect(sharesMayMislead(report)).toBe(true);
    const text = printed(report);
    expect(text).toContain("real load on this machine (LCP 800 ms)");
    expect(text).toContain("(12.2 s) is simulated on a slow phone network");
    expect(text).toContain("on this machine mostly drawing (Element render delay): vitalsfix recipe render-blocking");
    expect(sharesMayMislead({ ...base, metrics: { lcp: 2400 } })).toBe(false);
    expect(sharesMayMislead({ ...base, lcp: undefined })).toBe(false);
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

  // HTML5 UP's Dimension, measured on 2026-12-22: the page as downloaded, and no longer hidden while it loads
  const hidden = { ...base, score: 81, metrics: { fcp: 1760, lcp: 3200, speedIndex: 4300, cls: 0.193 } };
  const shown = { ...base, score: 70, metrics: { fcp: 1680, lcp: 3000, speedIndex: 1700, cls: 0.766 } };

  it("doesn't say undo when the page shows sooner and a jump came to light", () => {
    const text = printed(hidden, (b) => printComparison(compare(b, shown)));
    expect(text).toContain("Lower score than before.");
    expect(text).toContain("speed index 4.3 s to 1.7 s) but jumps more (CLS 0.193 to 0.766)");
    expect(text).not.toContain("Undo the last change");
    // still a lower score, so CI fails as before
    expect(compare(hidden, shown).regressed).toBe(true);
    vi.restoreAllMocks();
    const both = [{ page: "home", ...compare(hidden, shown) }];
    expect(printed(hidden, () => printFoldersSummary(both, [], []))).toContain("Shows sooner but jumps more: home.");
    expect(comparisonMarkdown(both[0])).toContain("⚠️ **Lower score than before.** The page shows much sooner");
  });

  it("doesn't say undo when the server now sends what JavaScript drew", () => {
    // an Angular portfolio before and after prerendering, measured on 2026-12-29: 3.1 s and 0.7 s with a slowed connection
    const lcp = (inHtml: boolean) => ({ element: "h1.home-title", phases: [{ phase: "drawing", label: "Element render delay", ms: 60, share: 100 }], biggest: "drawing", recipe: "render-blocking", inHtml }) as unknown as Report["lcp"];
    const drawn = { ...base, score: 100, metrics: { fcp: 603, lcp: 603 }, lcp: lcp(false) };
    const sent = { ...base, score: 94, metrics: { fcp: 775, lcp: 3020 }, lcp: lcp(true) };
    const text = printed(drawn, (b) => printComparison(compare(b, sent)));
    expect(text).toContain("Lower score than before.");
    expect(text).toContain("keep the change until you have measured both with --throttled");
    expect(text).not.toContain("Undo");
    expect(comparisonMarkdown(compare(drawn, sent))).toContain("⚠️ **Lower score than before.** The server now sends");
    vi.restoreAllMocks();
    expect(printed(drawn, () => printFoldersSummary([{ page: "home", ...compare(drawn, sent) }], [], []))).not.toContain("Undo");
    // measured the right way, or the other way round, a slower page is still slower
    for (const [a, b] of [[{ ...drawn, throttled: true as const }, { ...sent, throttled: true as const }], [{ ...sent, score: 100 }, { ...drawn, score: 90 }]]) {
      vi.restoreAllMocks();
      expect(printed(a, () => printComparison(compare(a, b)))).toContain("Undo the last change.");
    }
  });

  it("still says undo when only the jump is new, or the page got slower", () => {
    const jump = { ...hidden, score: 70, metrics: { ...hidden.metrics, cls: 0.766 } };
    expect(printed(hidden, (b) => printComparison(compare(b, jump)))).toContain("Slower than before. Undo the last change.");
    expect(compare(shown, hidden).uncoveredShift).toBeUndefined();
  });
});

describe("isNoise", () => {
  it("treats a few ms, a few bytes or a tiny CLS change as the same", () => {
    expect(isNoise("lcp", 1, 1100)).toBe(true);
    expect(isNoise("lcp", -19, 400)).toBe(true);
    expect(isNoise("lcp", 50, 12_000)).toBe(true);
    expect(isNoise("weight", 300)).toBe(true);
    expect(isNoise("cls", 0.0004)).toBe(true);
  });

  it("keeps real changes", () => {
    expect(isNoise("lcp", 120, 1100)).toBe(false);
    expect(isNoise("tbt", 30, 0)).toBe(false);
    expect(isNoise("weight", -120 * 1024)).toBe(false);
    expect(isNoise("cls", 0.02)).toBe(false);
  });
});

describe("itemText", () => {
  it("adds the file name when an element has one, so look-alike images can be told apart", () => {
    const item = { element: "div > div.bg-tertiary > img.w-full", url: "http://127.0.0.1:4173/assets/tripguide-892dd3b1.png", wastedBytes: 3_373_437 };
    expect(itemText(item)).toBe("div > div.bg-tertiary > img.w-full (tripguide-892dd3b1.png)");
  });

  it("keeps notes and plain addresses as they are", () => {
    expect(itemText({ element: "span.loader", note: "spin: Unsupported CSS Property: box-shadow" })).toBe("span.loader: spin: Unsupported CSS Property: box-shadow");
    expect(itemText({ note: "Script Evaluation", ms: 2210 })).toBe("Script Evaluation");
    expect(itemText({ url: "http://127.0.0.1:4173/" })).toBe("http://127.0.0.1:4173/");
    expect(itemText({ url: "https://cdn.example/a.css", note: "from another server" })).toBe("https://cdn.example/a.css (from another server)");
  });

  it("prints main-thread time next to the file", () => {
    const text = printed({ ...base, findings: [{ check: "bootup-time", recipe: "main-thread", problem: "JavaScript takes too long to run", savings: {}, impact: 1, items: [{ url: "http://127.0.0.1:4173/assets/index.js", ms: 2418 }] }] });
    expect(text).toContain("http://127.0.0.1:4173/assets/index.js 2.4 s");
  });
});

describe("shownLines", () => {
  // Fuwari's markdown-extended post, measured on 2026-12-21: the step that matters is the last one
  it("shows the first and last two files of a request chain longer than 3", () => {
    const items = [
      { url: "http://127.0.0.1:4321/_astro/ec.g1fg5.js" },
      { url: "http://127.0.0.1:4321/_astro/LightDarkSwitch.C4ULN93C.js" },
      { url: "http://127.0.0.1:4321/_astro/Icon.D1kTP2rD.js" },
      { url: "https://api.iconify.design/material-symbols.json?icons=search", note: "icons fetched" },
    ];
    expect(shownLines({ check: "network-dependency-tree-insight", items })).toEqual([
      "http://127.0.0.1:4321/_astro/ec.g1fg5.js",
      "... 1 more file in between",
      "http://127.0.0.1:4321/_astro/Icon.D1kTP2rD.js",
      "https://api.iconify.design/material-symbols.json?icons=search (icons fetched)",
    ]);
    expect(shownLines({ check: "network-dependency-tree-insight", items: items.slice(1) })).toHaveLength(3);
    // other checks list their biggest items first, so the first 3 stay
    expect(shownLines({ check: "unused-javascript", items })).toHaveLength(3);
  });
});

describe("itemText", () => {
  it("says when an animated element has no size on screen", () => {
    expect(itemText({ element: "div.os-scrollbar-handle", note: "Unsupported CSS Property: clear", noSize: true })).toBe(
      "div.os-scrollbar-handle: Unsupported CSS Property: clear (no size on screen)",
    );
  });
});

describe("itemLines", () => {
  it("shows items that read the same once, with a count", () => {
    const loader = { element: "div > span.canvas-loader", note: "mulShdSpin: Unsupported CSS Property: box-shadow" };
    const other = { element: "div.banner", note: "grow: Unsupported CSS Property: height" };
    expect(itemLines([loader, { ...loader }, other])).toEqual([
      "div > span.canvas-loader: mulShdSpin: Unsupported CSS Property: box-shadow (x2)",
      "div.banner: grow: Unsupported CSS Property: height",
    ]);
  });

  it("keeps items apart when their sizes differ, and skips items with nothing to show", () => {
    const a = { url: "http://x/a.js", wastedBytes: 2048 };
    expect(itemLines([a, { ...a, wastedBytes: 4096 }, {}])).toEqual(["http://x/a.js 2 KB wasted", "http://x/a.js 4 KB wasted"]);
  });
});

describe("compare of reports measured differently", () => {
  it("warns before showing the numbers", () => {
    const text = printed({ ...base, device: "desktop" }, (after) => printComparison(compare(base, after)));
    expect(text).toContain("Careful, the change may not come from your fix:");
    expect(text).toContain("measured as mobile before and desktop after");
  });
});

describe("fixed and new problems in compare", () => {
  it("names them in plain words, with the check id to look up", () => {
    const before = { ...base, findings: [{ check: "lcp-discovery-insight", recipe: "lcp-image", problem: "", savings: {}, impact: 1, items: [] }] };
    const after = { ...base, findings: [{ check: "some-new-check", recipe: null, problem: "", savings: {}, impact: 1, items: [] }] };
    const text = printed(after, () => printComparison(compare(before, after)));
    expect(text).toContain("Fixed:\n  - The biggest element on screen starts loading too late (lcp-discovery-insight)");
    expect(text).toContain("New problems:\n  - some-new-check");
    expect(problemName("cache-insight")).toBe("Files are not cached, so every visit downloads them again (cache-insight)");
  });
});

describe("formatBytes", () => {
  it("shows one decimal under 100 KB, so small changes don't round away", () => {
    expect(formatBytes(10.4 * 1024)).toBe("10.4 KB");
    expect(formatBytes(1.2 * 1024)).toBe("1.2 KB");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(300 * 1024 + 300)).toBe("300 KB");
  });

  it("shows bytes under 1 KB and MB with one decimal", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2.6 * 1024 * 1024)).toBe("2.6 MB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3 MB");
    expect(formatBytes(undefined)).toBe("");
  });

  it("reads small page-weight changes in compare", () => {
    const before = { ...base, metrics: { weight: 10.4 * 1024 } };
    const after = { ...base, metrics: { weight: 11.6 * 1024 } };
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    printComparison(compare(before, after));
    expect(log.mock.calls.flat().join("\n")).toMatch(/10\.4 KB ->\s+11\.6 KB\s+.*\+1\.2 KB/);
  });
});

describe("the name of a file", () => {
  it("is the picture's own when the address makes it smaller on the way", () => {
    expect(fileName("https://a.dev/_next/image?url=%2F_next%2Fstatic%2Fmedia%2Fhero.fbd2.png&w=3840&q=75")).toBe("hero.fbd2.png");
    expect(fileName("https://a.dev/docs/_next/image/?url=https%3A%2F%2Fcdn.dev%2Fa%2Fcat.jpg%3Fv%3D2&w=64")).toBe("cat.jpg");
    expect(fileName("https://a.dev/_image?href=%2F_astro%2Fhero.AbC.png&f=webp")).toBe("hero.AbC.png");
    expect(fileName("https://a.dev/.netlify/images?url=%2Fhero.png&w=200")).toBe("hero.png");
    expect(fileName("https://a.dev/_next/image")).toBe("image");
    expect(fileName("https://a.dev/img/hero.png?url=x.png")).toBe("hero.png");
  });
});

describe("shortUrl", () => {
  it("cuts what nobody reads, and nothing else", () => {
    expect(shortUrl("https://kubernetes.io/scss/main.min.87c973b8ec0f8846d06afc9d62bf804aaf9dcf2c55fb56f683f086531011a55b.css")).toBe("https://kubernetes.io/scss/main.min.87c973b8….css");
    expect(shortUrl("https://f.googleapis.com/Write/channel?gsessionid=qzx4McVA9nLZaw5JixpMriXNRp-dkBVGDAYGY__PzhYCHasN4gxNVQ&VER=8&database=projects")).toBe("https://f.googleapis.com/Write/channel?gsessionid=qzx4McVA9nLZaw5JixpMriXNRp-d…");
    for (const url of ["https://a.dev/_astro/Scripts.D9qkKYrx.js?v=48df1187", "https://a.dev/highlight-abc7f01d.js", "https://www.googletagmanager.com/gtag/js?id=G-GJE5T10EDG&cx=c&_slc=1", "https://fonts.googleapis.com/css2?family=Geist+Mono:wght@100..900&family=Geist:wght@100..900&display=swap"])
      expect(shortUrl(url)).toBe(url);
  });
  it("is what a finding shows", () => {
    const hash = "0123456789abcdef".repeat(4);
    expect(itemText({ url: `https://a.dev/a.${hash}.js` })).toBe("https://a.dev/a.01234567….js");
    expect(itemText({ url: `https://a.dev/a.${hash}.js`, note: "x" })).toBe("https://a.dev/a.01234567….js (x)");
    expect(itemText({ element: "img", url: `https://a.dev/a.${hash}.png` })).toBe("img (a.01234567….png)");
  });
});
