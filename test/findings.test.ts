import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ASTRO_PREFETCH_NOTE, COMPANY_SCRIPT_NOTE, NOTEBOOK_WIDGETS_NOTE, SEARCH_INDEX_NOTE, markDocsScripts, CHECKS, CLICK_ONLY_NOTE, DATA_API_NOTE, ICON_API_NOTE, markRuntimeFetches, HINT_RECIPES, LONE_SCRIPT_NOTE, NOTHING_MOVED_NOTE, LONE_STYLESHEET_NOTE, LIGHTBOX_CHAIN_NOTE, OTHER_SERVER_NOTE, REDIRECT_NOTE, REPEAT_VISITS, REPO_STATS_NOTE, byTimeLost, compare, isManifest, loneFileNote, markClickOnly, markLcpServer, markOtherServers, toReport, type Report, mismatchesOf } from "../src/findings.js";
import { CACHED_ELSEWHERE_NOTE, COMPANY_CACHE_NOTE, markCacheOwners } from "../src/findings.js";
import type { LighthouseResult } from "../src/lighthouse.js";

const lhr = JSON.parse(readFileSync(new URL("./fixtures/slow-site.lhr.json", import.meta.url), "utf8")) as LighthouseResult;

describe("toReport on a real Lighthouse 13 result of the slow test site", () => {
  const report = toReport(lhr);

  it("reads the score and Core Web Vitals", () => {
    expect(report.score).toBe(52);
    expect(report.metrics.lcp).toBeGreaterThan(10_000);
    expect(report.metrics.cls).toBeCloseTo(0.225, 2);
    expect(report.device).toBe("mobile");
    // total transfer size: the 5,214 KiB Lighthouse shows
    expect(Math.round(report.metrics.weight! / 1024)).toBe(5214);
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

  it("ranks a page that jumps by how much it does", () => {
    const impact = (cls: number) => {
      const copy = structuredClone(lhr);
      copy.audits["cumulative-layout-shift"].numericValue = cls;
      return toReport(copy).findings.find((f) => f.check === "cls-culprits-insight")!.impact;
    };
    expect([impact(0.03), impact(0.1), impact(0.594)]).toEqual([120, 400, 2376]);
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

  it("lists the biggest files with their size when the page is too heavy", () => {
    const weight = report.findings.find((f) => f.check === "total-byte-weight")!;
    expect(weight.recipe).toBe("page-weight");
    expect(weight.items[0].url).toContain("hero.png");
    expect(weight.items[0].bytes).toBeGreaterThan(3_000_000);
  });

  it("says where the LCP time goes and which recipe shortens the longest part", () => {
    expect(report.lcp).toMatchObject({ element: "body > img.hero", biggest: "drawing", recipe: "render-blocking" });
    expect(report.lcp!.phases.map((p) => p.phase)).toEqual(["server", "waiting", "downloading", "drawing"]);
    const shares = report.lcp!.phases.map((p) => p.share);
    expect(shares.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(99);
    expect(shares[3]).toBeGreaterThan(80);
  });

  it("lists the longest chain of requests, without the page itself", () => {
    const chain = report.findings.find((f) => f.check === "network-dependency-tree-insight")!;
    expect(chain.recipe).toBe("request-chains");
    expect(chain.items).toEqual([{ url: "http://127.0.0.1:4173/vendor.js" }]);
  });

  it("leaves out metrics and Lighthouse's hidden checks", () => {
    const checks = report.findings.map((f) => f.check);
    expect(checks).not.toContain("largest-contentful-paint");
    expect(checks).not.toContain("interactive");
    expect(checks).not.toContain("layout-shifts");
  });
});

/** A small Lighthouse result with one failing check, for checks the slow test site doesn't trigger. */
function withAudit(id: string, details: unknown, savings: Record<string, number> = {}): LighthouseResult {
  return {
    lighthouseVersion: "13.0.0",
    requestedUrl: "http://127.0.0.1/",
    categories: { performance: { score: 0.7, auditRefs: [{ id, group: "insights" }] } },
    audits: { [id]: { id, title: id, score: 0, scoreDisplayMode: "metricSavings", metricSavings: savings, details } as LighthouseResult["audits"][string] },
  };
}

describe("checks the slow site doesn't have", () => {
  /** A network-tree like Gatsby's blog starter gave: the page, then its manifest (marked longest) and a font. */
  function chainAudit(children: Record<string, unknown>) {
    return withAudit("network-dependency-tree-insight", {
      type: "list",
      items: [{ type: "list-section", value: { type: "network-tree", longestChain: { duration: 20 }, chains: { root: { url: "http://127.0.0.1:9000/", isLongest: true, children } } } }],
    });
  }

  it("skips the web app manifest in a request chain and shows the longest real one", () => {
    const report = toReport(chainAudit({
      a: { url: "http://127.0.0.1:9000/manifest.webmanifest", navStartToEndTime: 20, isLongest: true, children: {} },
      b: { url: "http://127.0.0.1:9000/static/merriweather-latin-400.woff2", navStartToEndTime: 18, children: {} },
      c: { url: "http://127.0.0.1:9000/favicon.ico", navStartToEndTime: 12, children: {} },
    }));
    expect(report.findings[0].items).toEqual([{ url: "http://127.0.0.1:9000/static/merriweather-latin-400.woff2" }]);
  });

  // the shape of Start Bootstrap's Agency: sb-forms-latest.js answers 302 to sb-forms-0.4.1.js, and Lighthouse names
  // both steps by the final address
  it("shows a redirect in a request chain as one file with a note, not the same file twice", () => {
    const final = "https://cdn.startbootstrap.com/sb-forms-0.4.1.js";
    const report = toReport(chainAudit({
      a: { url: final, navStartToEndTime: 204, isLongest: true, children: { a: { url: final, navStartToEndTime: 204, children: {} } } },
      b: { url: "http://127.0.0.1:9000/css/styles.css", navStartToEndTime: 34, children: {} },
    }));
    expect(report.findings[0].items).toEqual([{ url: final, note: REDIRECT_NOTE }]);
    // one round trip for a script nothing waits for: measured, it moved nothing
    expect(report.findings[0].impact).toBe(100);
    // with a file that waits on it, it is a chain like any other
    const css = "https://cdn.startbootstrap.com/forms.css";
    const longer = toReport(chainAudit({ a: { url: final, isLongest: true, children: { a: { url: final, isLongest: true, children: { b: { url: css, isLongest: true, children: {} } } } } } }));
    expect(longer.findings[0]).toMatchObject({ impact: 400, items: [{ url: final }, { url: css }] });
  });

  // HTML5 UP's Forty with `npx serve`, which sends /landing.html on to /landing
  it("doesn't count the page itself as a file in the chain after a redirect", () => {
    const css = "http://127.0.0.1:9000/assets/css/main.css";
    const fonts = "https://fonts.googleapis.com/css?family=Source+Sans+Pro";
    const page = { url: "http://127.0.0.1:9000/landing", isLongest: true, navStartToEndTime: 300, children: {
      a: { url: css, isLongest: true, navStartToEndTime: 200, children: { a: { url: fonts, isLongest: true, navStartToEndTime: 300, children: {} } } },
    } };
    const result = { ...chainAudit({ a: page }), finalDisplayedUrl: "http://127.0.0.1:9000/landing#one" };
    expect(toReport(result).findings[0].items).toEqual([{ url: css }, { url: fonts }]);
  });

  // Hugo Stack 4.0.4's post page: an inline module script imports /ts/gallery.js, and Lighthouse gave no LCP savings
  it("puts a chain of one script the page links itself last", () => {
    const report = toReport(chainAudit({
      a: { url: "http://127.0.0.1:8082/ts/gallery.js", navStartToEndTime: 216, isLongest: true, children: {} },
      b: { url: "http://127.0.0.1:8082/scss/style.min.css", navStartToEndTime: 27, children: {} },
    }));
    expect(report.findings[0]).toMatchObject({ impact: 10, detail: LONE_SCRIPT_NOTE, items: [{ url: "http://127.0.0.1:8082/ts/gallery.js" }] });
  });

  // Hugo Stack 4.0.4's home page, measured on 2026-12-20: the longest chain was the page's own stylesheet, ranked 2nd
  it("puts a chain of one stylesheet the page links itself last", () => {
    const report = toReport(chainAudit({
      a: { url: "http://127.0.0.1:8092/scss/style.min.9dd7af98b07e23aa.css", navStartToEndTime: 160, isLongest: true, children: {} },
    }));
    expect(report.findings[0]).toMatchObject({ impact: 10, detail: LONE_STYLESHEET_NOTE });
    // a stylesheet that loads a font is a real chain
    const font = toReport(chainAudit({ a: { url: "http://127.0.0.1:9000/style.css", isLongest: true, children: {
      b: { url: "http://127.0.0.1:9000/lato.woff2", isLongest: true, children: {} } } } }));
    expect(font.findings[0].impact).toBe(400);
  });

  // Hugo Stack 4.0.4's gallery post, measured on 2026-12-20: an inline script adds PhotoSwipe's stylesheet after load
  it("puts a chain of only a lightbox's files last", () => {
    const report = toReport(chainAudit({
      a: { url: "https://cdn.jsdelivr.net/npm/photoswipe@5.4.4/dist/photoswipe.css", navStartToEndTime: 900, isLongest: true, children: {} },
    }));
    expect(report.findings[0]).toMatchObject({ impact: 10, detail: LIGHTBOX_CHAIN_NOTE });
    expect(loneFileNote([{ url: "https://cdn.jsdelivr.net/npm/glightbox/dist/js/glightbox.min.js" }, { url: "https://cdn.jsdelivr.net/npm/glightbox/dist/css/glightbox.min.css" }])).toBe(LIGHTBOX_CHAIN_NOTE);
    // a lightbox behind the page's own loader script is still a chain
    expect(loneFileNote([{ url: "http://127.0.0.1/js/loader.js" }, { url: "http://127.0.0.1/css/photoswipe.css" }])).toBeUndefined();
  });

  // AstroWind (Astro 7, commit 14e1a69), measured on 2026-12-25: ranked 1st on the home page
  it("puts Astro's two link-prefetching files last, but not a chain that goes on after them", () => {
    const url = (file: string) => ({ url: `http://localhost:4701/_astro/${file}` });
    const [page, prefetch] = [url("page.DUP3bs27.js"), url("prefetch.CEJ22SlF.js")];
    const report = toReport(chainAudit({ a: { ...page, isLongest: true, children: { b: { ...prefetch, isLongest: true, children: {} } } } }));
    expect(report.findings[0]).toMatchObject({ impact: 10, detail: ASTRO_PREFETCH_NOTE });
    expect(loneFileNote([page, prefetch, url("search.B1x2y3z4.js")])).toBeUndefined();
    expect(loneFileNote([page, url("Gallery.B1x2y3z4.js")])).toBeUndefined();
  });

  // HTTPX's docs (Material for MkDocs 9.6.18), measured on 2026-12-26: a build without the request had the same numbers
  it("ranks a chain that only fetches the repository's stars last", () => {
    const bundle = { url: "http://127.0.0.1:5400/assets/javascripts/bundle.92b07e13.min.js" };
    const stars = { url: "https://api.github.com/repos/encode/httpx" };
    const release = { url: "https://api.github.com/repos/encode/httpx/releases/latest" };
    const report = toReport(chainAudit({ a: { ...bundle, isLongest: true, children: { b: { ...stars, isLongest: true, children: {} } } } }));
    expect(report.findings[0]).toMatchObject({ impact: 10, detail: REPO_STATS_NOTE });
    expect(loneFileNote([bundle, release])).toBe(REPO_STATS_NOTE);
    // the same request from the site's own script can fill in something on the first screen
    expect(loneFileNote([{ url: "http://127.0.0.1:4321/_astro/card.g1fg5.js" }, stars])).toBeUndefined();
    expect(loneFileNote([bundle, { url: "https://api.example.com/posts" }])).toBeUndefined();
  });

  // Fuwari (Astro theme, commit 6d39b0d), measured on 2026-12-21: the navbar's icons come from Iconify's API after
  // two scripts on every page, and a post's GitHub card asks api.github.com for its text
  it("marks icons and data a script fetches from another server's API", () => {
    const report = toReport(chainAudit({ a: { url: "http://127.0.0.1:9000/_astro/LightDarkSwitch.C4ULN93C.js", isLongest: true, children: {
      b: { url: "http://127.0.0.1:9000/_astro/Icon.D1kTP2rD.js", isLongest: true, children: {
        c: { url: "https://api.iconify.design/material-symbols.json?icons=search", isLongest: true, children: {} } } } } } }));
    expect(report.findings[0].items.map((i) => i.note)).toEqual([undefined, undefined, ICON_API_NOTE]);
    expect(report.findings[0].impact).toBe(400);
    const items = [{ url: "http://127.0.0.1:4321/_astro/ec.g1fg5.js" }, { url: "https://api.github.com/repos/Fabrizz/MMM-OnSpotify" }];
    markRuntimeFetches(items, "http://127.0.0.1:4321/posts/markdown-extended/");
    expect(items[1]).toMatchObject({ note: DATA_API_NOTE });
    // a lone fetch of data is a real chain, not "only a script the page links itself"
    expect(loneFileNote([{ url: "https://example.org/api/posts", note: DATA_API_NOTE }])).toBeUndefined();
  });

  it("leaves files from other servers and the site's own API alone", () => {
    const items = [
      { url: "https://fonts.googleapis.com/css2?family=Lato" },
      { url: "https://cdn.jsdelivr.net/npm/katex/dist/katex.min.js" },
      { url: "http://localhost:4321/api/posts.json" },
    ];
    markRuntimeFetches(items, "http://127.0.0.1:4321/");
    expect(items.every((i) => !("note" in i))).toBe(true);
  });

  it("keeps a chain of one font, or of a script that loads another, where it was", () => {
    const font = toReport(chainAudit({ a: { url: "http://127.0.0.1:9000/static/lato.woff2", isLongest: true, children: {} } }));
    expect(font.findings[0].impact).toBe(400);
    const two = toReport(chainAudit({ a: { url: "http://127.0.0.1:9000/loader.js", isLongest: true, children: {
      b: { url: "http://127.0.0.1:9000/app.js", isLongest: true, children: {} } } } }));
    expect(two.findings[0].impact).toBe(400);
    expect(loneFileNote([{ url: "https://cdn.startbootstrap.com/sb-forms-0.4.1.js", note: REDIRECT_NOTE }])).toBeUndefined();
  });

  it("leaves out the request-chain problem when the only chain is the manifest", () => {
    const report = toReport(chainAudit({ a: { url: "http://127.0.0.1:9000/manifest.json", navStartToEndTime: 20, isLongest: true, children: {} } }));
    expect(report.findings).toEqual([]);
  });

  it("puts pictures without a size last when nothing moved", () => {
    const details = { type: "table", items: [{ url: "http://127.0.0.1:9000/logo.svg", node: { type: "node", selector: "a > img", snippet: "<img>" } }] };
    const finding = (cls: number) => {
      const lhr = withAudit("unsized-images", details);
      lhr.audits["cumulative-layout-shift"] = { ...lhr.audits["cumulative-layout-shift"], numericValue: cls };
      return toReport(lhr).findings.find((f) => f.check === "unsized-images")!;
    };
    expect(finding(0)).toMatchObject({ impact: 10, detail: NOTHING_MOVED_NOTE });
    expect(finding(0.08).detail).toBeUndefined();
    expect(finding(0.08).impact).toBeGreaterThan(10);
  });

  it("says when unused CSS is inlined in the page instead of showing it as an address", () => {
    const report = toReport(withAudit("unused-css-rules", {
      type: "table",
      items: [
        { url: "@font-face{font-display:swap;font-family:Montserrat Variable;font-style:normal; … } …", totalBytes: 24479, wastedBytes: 22342 },
        { url: "http://127.0.0.1:9000/styles.css", totalBytes: 9000, wastedBytes: 8000 },
      ],
    }));
    const [inline, file] = report.findings[0].items;
    expect(inline.url).toBeUndefined();
    expect(inline.note).toMatch(/^CSS inlined in the page's <style> tag, sent again with every page: @font-face\{/);
    const reset = "/* ----- CSS reset ----- */\n*,\n*::before {\n  box-sizing: border-box;\n} …";
    const [long] = toReport(withAudit("unused-css-rules", { type: "table", items: [{ url: reset, totalBytes: 9000, wastedBytes: 8000 }] })).findings[0].items;
    expect(long.note).toBe("CSS inlined in the page's <style> tag, sent again with every page: *, *::before { box-sizing: border-box; } …");
    expect(inline.wastedBytes).toBe(22342);
    expect(file.url).toBe("http://127.0.0.1:9000/styles.css");
  });

  it("knows web app manifests by name", () => {
    expect(isManifest("http://x/manifest.webmanifest")).toBe(true);
    expect(isManifest("http://x/site.webmanifest?v=2")).toBe(true);
    expect(isManifest("http://x/manifest.json")).toBe(true);
    expect(isManifest("http://x/asset-manifest.json")).toBe(false);
    expect(isManifest("http://x/app.js")).toBe(false);
  });

  it("says how long each script keeps the main thread busy, leaving out time tied to no file", () => {
    // rows shaped like Lighthouse 13 bootup-time rows, with the "Unattributable" row it adds
    const result = withAudit("bootup-time", {
      type: "table",
      items: [
        { url: "http://127.0.0.1:4173/assets/index-92083d0b.js", total: 2417.6, scripting: 2101.2, scriptParseCompile: 41.3 },
        { url: "Unattributable", total: 655.1, scripting: 12.4, scriptParseCompile: 0 },
        { url: "http://127.0.0.1:4173/", total: 210.9, scripting: 3.2, scriptParseCompile: 0.4 },
      ],
    });
    expect(toReport(result).findings[0].items).toEqual([
      { url: "http://127.0.0.1:4173/assets/index-92083d0b.js", ms: 2418 },
      { url: "http://127.0.0.1:4173/", ms: 211 },
    ]);
  });

  it("names the kinds of main-thread work with their time", () => {
    const result = withAudit("mainthread-work-breakdown", {
      type: "table",
      items: [{ group: "scriptEvaluation", groupLabel: "Script Evaluation", duration: 2210.4 }, { group: "other", groupLabel: "Other", duration: 640 }],
    });
    expect(toReport(result).findings[0].items).toEqual([{ note: "Script Evaluation", ms: 2210 }, { note: "Other", ms: 640 }]);
  });

  it("puts old-browser code of other companies last, as only they can change it", () => {
    const report = (check: string, ...urls: string[]) =>
      toReport(withAudit(check, { type: "table", items: urls.map((url) => ({ url, wastedBytes: 10_466 })) })).findings.find((f) => f.check === check)!;
    const beacon = "https://static.cloudflareinsights.com/beacon.min.js";
    expect(report("legacy-javascript-insight", beacon)).toMatchObject({ recipe: "third-parties", impact: 10, items: [{ note: COMPANY_SCRIPT_NOTE }] });
    expect(report("unminified-javascript", "https://widget.surveymonkey.com/collect/website/js/a.js")).toMatchObject({ recipe: "third-parties", impact: 10 });
    const both = report("legacy-javascript-insight", beacon, "https://example.com/main.js");
    expect(both.recipe).toBe("modern-javascript");
    expect(both.impact).toBeGreaterThan(10);
    expect(both.items.map((i) => i.note)).toEqual([COMPANY_SCRIPT_NOTE, undefined]);
  });

  it("doesn't tell anyone to cut unused code out of another company's script", () => {
    const report = (...urls: string[]) =>
      toReport(withAudit("unused-javascript", { type: "table", items: urls.map((url) => ({ url, wastedBytes: 79_000 })) })).findings.find((f) => f.check === "unused-javascript")!;
    const google = "https://www.googletagmanager.com/gtag/js?id=G-ABC";
    expect(report(google)).toMatchObject({ recipe: "third-parties", items: [{ note: COMPANY_SCRIPT_NOTE }] });
    // a file of the site's own is still worth cutting
    const both = report(google, "https://example.com/main.js");
    expect(both.recipe).toBe("unused-code");
    expect(both.items.map((i) => i.note)).toEqual([COMPANY_SCRIPT_NOTE, undefined]);
    // a library on a public CDN can be cut or replaced, and a look-alike name is not Google
    expect(report("https://cdn.jsdelivr.net/npm/lodash/lodash.js", "https://notgoogletagmanager.com/a.js").recipe).toBe("unused-code");
  });
  it("says which blocking scripts of a Sphinx page only a few pages need", () => {
    const items = () => [
      { url: "https://pandas.pydata.org/docs/searchindex.js", wastedMs: 4200 },
      { url: "https://cdn.jsdelivr.net/npm/@jupyter-widgets/html-manager@%5E1.0.1/dist/embed-amd.js", wastedMs: 4400 },
      { url: "https://pandas.pydata.org/docs/_static/doctools.js", wastedMs: 100 },
    ] as { url: string; wastedMs: number; note?: string }[];
    const home = items();
    markDocsScripts(home, "https://pandas.pydata.org/docs/");
    expect(home.map((i) => i.note)).toEqual([SEARCH_INDEX_NOTE, NOTEBOOK_WIDGETS_NOTE, undefined]);
    const search = items();
    markDocsScripts(search, "https://pandas.pydata.org/docs/search.html?q=merge");
    expect(search.every((i) => !i.note)).toBe(true);
  });
  it("doesn't list the LCP breakdown as a thing to fix when a live site loaded slowly", () => {
    const slow = JSON.parse(JSON.stringify(lhr)) as LighthouseResult;
    Object.assign(slow.audits["lcp-breakdown-insight"], { score: 0, scoreDisplayMode: "numeric" });
    const report = toReport(slow);
    expect(report.lcp).toBeDefined();
    expect(report.findings.map((f) => f.check)).not.toContain("lcp-breakdown-insight");
  });
  it("leaves out the LCP breakdown when there is no LCP element", () => {
    expect(toReport(withAudit("cache-insight", { type: "table", items: [] })).lcp).toBeUndefined();
  });

  it("says why an animation can't run on the compositor", () => {
    const result = withAudit("non-composited-animations", {
      type: "table",
      items: [{
        node: { type: "node", selector: "div.banner", snippet: '<div class="banner">' },
        subItems: { type: "subitems", items: [
          { failureReason: "Unsupported CSS Property: height", animation: "grow" },
          { failureReason: "Unsupported CSS Property: height", animation: "grow" },
          { failureReason: "Filter-related property may move pixels" },
        ] },
      }],
    }, { CLS: 0 });
    // Lighthouse 13 scores this check 1 and "informative" even when it lists animations
    result.audits["non-composited-animations"].score = 1;
    result.audits["non-composited-animations"].scoreDisplayMode = "informative";
    const report = toReport(result);
    expect(report.findings[0]).toMatchObject({ recipe: "animations", items: [{
      element: "div.banner",
      note: "grow: Unsupported CSS Property: height; Filter-related property may move pixels",
    }] });
  });

  it("says what made each element jump", () => {
    const cls = toReport(lhr).findings.find((f) => f.check === "cls-culprits-insight")!;
    expect(cls.recipe).toBe("layout-shift");
    expect(cls.items[0]).toMatchObject({ element: "body > img", note: "Unsized image element: body > img.hero" });
  });

  it("marks blocking files that come from another server than the page", () => {
    // beautiful-jekyll's home page served on localhost, as measured: Bootstrap from a CDN, Google Fonts' CSS, its own CSS
    const result = withAudit("render-blocking-insight", { type: "table", items: [
      { url: "https://stackpath.bootstrapcdn.com/bootstrap/4.4.1/css/bootstrap.min.css", wastedMs: 1250 },
      { url: "https://fonts.googleapis.com/css?family=Lora:400,700,400italic,700italic", wastedMs: 895 },
      { url: "http://127.0.0.1:3001/assets/css/beautifuljekyll.css", wastedMs: 302 },
    ] }, { FCP: 1250, LCP: 1250 });
    result.finalDisplayedUrl = "http://localhost:3001/";
    const items = toReport(result).findings[0].items;
    expect(items.map((i) => i.note)).toEqual([OTHER_SERVER_NOTE, OTHER_SERVER_NOTE, undefined]);
    // a page on a real domain: its own files aren't marked, a CDN's are
    const own = [{ url: "https://example.com/style.css" }, { url: "https://cdn.jsdelivr.net/npm/x.css" }];
    markOtherServers(own, "https://example.com/blog/");
    expect(own.map((i) => (i as { note?: string }).note)).toEqual([undefined, OTHER_SERVER_NOTE]);
    // other checks keep their files unmarked
    const css = withAudit("unused-css-rules", { type: "table", items: [{ url: "https://cdn.example/a.css", wastedBytes: 9000 }] }, { LCP: 100 });
    expect(toReport(css).findings[0].items[0].note).toBeUndefined();
  });

  // HTTPX's docs, as measured: the home page is the README, with its logo linked at GitHub (Lighthouse cuts the address)
  it("says when the largest picture is on another server", () => {
    const notes = (snippet: string | undefined, page: string) => {
      const items: { note?: string }[] = [];
      markLcpServer(items, snippet, page);
      return items.map((i) => i.note);
    };
    const logo = '<img width="350" height="208" src="https://raw.githubusercontent.com/encode/httpx/master/docs/img/butterfly.p…" alt="HTTPX">';
    expect(notes(logo, "http://127.0.0.1:5400/")).toEqual([expect.stringContaining("another server (raw.githubusercontent.com)")]);
    expect(notes('<img src="https://www.example.com/hero.webp">', "https://www.example.com/")).toEqual([]);
    expect(notes('<img src="https://res.cloudinary.com/demo/image/upload/w_800/hero.jpg">', "https://www.example.com/")).toEqual([]);
    expect(notes('<img src="/hero.webp">', "https://www.example.com/")).toEqual([]);
    expect(notes('<h1 class="title">', "https://www.example.com/")).toEqual([]);
    expect(notes(undefined, "https://www.example.com/")).toEqual([]);
  });

  // Start Bootstrap's Creative, as measured: SimpleLightbox's CSS blocks the page for a gallery that opens on a click
  it("marks blocking lightbox stylesheets as only needed after a click", () => {
    const result = withAudit("render-blocking-insight", { type: "table", items: [
      { url: "https://fonts.googleapis.com/css?family=Merriweather+Sans:400,700", wastedMs: 895 },
      { url: "https://cdnjs.cloudflare.com/ajax/libs/SimpleLightbox/2.1.0/simpleLightbox.min.css", wastedMs: 834 },
      { url: "http://127.0.0.1:5201/css/styles.css", wastedMs: 300 },
    ] }, { FCP: 895 });
    result.finalDisplayedUrl = "http://127.0.0.1:5201/";
    expect(toReport(result).findings[0].items.map((i) => i.note)).toEqual([OTHER_SERVER_NOTE, CLICK_ONLY_NOTE, undefined]);
    const files = [
      "https://cdn.jsdelivr.net/npm/glightbox/dist/css/glightbox.min.css",
      "http://127.0.0.1/vendor/lightbox2/css/lightbox.min.css",
      "https://cdn.jsdelivr.net/npm/@fancyapps/ui@5.0/dist/fancybox/fancybox.css",
      "http://127.0.0.1/css/photoswipe.css",
      "http://127.0.0.1/css/magnific-popup.css",
      "http://127.0.0.1/lightgallery/css/lightgallery-bundle.min.css",
      "http://127.0.0.1/js/simple-lightbox.min.js",
    ].map((url) => ({ url } as { url: string; note?: string }));
    markClickOnly(files);
    expect(files.every((f) => f.note === CLICK_ONLY_NOTE)).toBe(true);
    // names that only contain such a word stay unmarked
    const others = ["http://127.0.0.1/css/utility.css", "http://127.0.0.1/css/highlightbox.css", "http://127.0.0.1/css/styles.css"]
      .map((url) => ({ url } as { url: string; note?: string }));
    markClickOnly(others);
    expect(others.map((f) => f.note)).toEqual([undefined, undefined, undefined]);
  });

  // Start Bootstrap's Landing Page and Creative, as measured: Lighthouse estimated 0 or 150 ms for the whole check, and
  // loading the blocking files from other servers without blocking moved first paint by 0.6 to 0.75 s
  it("ranks blocking files by the costliest file's time when Lighthouse's estimate is lower", () => {
    const files = [
      { url: "https://fonts.googleapis.com/css?family=Lato:300,400,700", wastedMs: 895 },
      { url: "https://cdn.jsdelivr.net/npm/bootstrap-icons@1.5.0/font/bootstrap-icons.css", wastedMs: 814 },
      { url: "http://127.0.0.1:5302/css/styles.css", wastedMs: 602 },
    ];
    const impact = (savings: Record<string, number>, items: unknown[] = files) =>
      toReport(withAudit("render-blocking-insight", { type: "table", items }, savings)).findings[0].impact;
    expect(impact({})).toBe(358);
    expect(impact({ FCP: 150 })).toBe(358);
    // the saved FCP stays Lighthouse's own estimate
    expect(toReport(withAudit("render-blocking-insight", { type: "table", items: files }, { FCP: 150 })).findings[0].savings).toEqual({ FCP: 150 });
    // a bigger estimate, or one for LCP, still counts
    expect(impact({ FCP: 2000 })).toBe(800);
    expect(impact({ FCP: 150, LCP: 900 })).toBe(1258);
    // no times and no estimate: ranked from the check's score as before (score 0 here)
    expect(impact({}, [{ url: "http://127.0.0.1/a.css" }])).toBe(400);
  });

  it("ranks checks that only know wasted bytes by how many they are", () => {
    // Start Bootstrap's Grayscale: 6 KB of unminified CSS and 622 KB of oversized pictures, both without a time
    const impact = (id: string, wasted: number[], savings: Record<string, number> = {}, device: "mobile" | "desktop" = "mobile") =>
      toReport(withAudit(id, { type: "table", items: wasted.map((wastedBytes, i) => ({ url: `http://127.0.0.1/${i}`, wastedBytes })) }, savings), device).findings[0].impact;
    expect(impact("unminified-css", [5_947])).toBe(116);
    // between the two, the check's own score decides as before (score 0 here)
    expect(impact("image-delivery-insight", [60_000])).toBe(400);
    expect(impact("image-delivery-insight", [900_000, 216_839])).toBe(545);
    expect(impact("image-delivery-insight", [900_000, 216_839], {}, "desktop")).toBe(400);
    expect(impact("image-delivery-insight", [9_000_000])).toBe(1000);
    // Lighthouse's own estimate wins
    expect(impact("unminified-css", [5_947], { FCP: 150, LCP: 150 })).toBe(210);
  });

  it("lists blocking files by the time they cost, before keeping the first 10", () => {
    // 12 files in page order: small ones first, the costly one last, where the cut to 10 used to drop it
    const files = Array.from({ length: 12 }, (_, i) => ({ url: `http://127.0.0.1/f${i}.css`, wastedMs: 50 + i * 10 }));
    const items = toReport(withAudit("render-blocking-insight", { type: "table", items: files }, { FCP: 160 })).findings[0].items;
    expect(items).toHaveLength(10);
    expect(items[0]).toMatchObject({ url: "http://127.0.0.1/f11.css", wastedMs: 160 });
    expect(items.map((i) => i.wastedMs)).toEqual([160, 150, 140, 130, 120, 110, 100, 90, 80, 70]);
    // a list of notes where some have no time keeps Lighthouse's order
    const mixed = [{ note: "a" }, { note: "b", wastedMs: 300 }];
    expect(byTimeLost(mixed)).toBe(mixed);
    const untimed = [{ url: "http://127.0.0.1/a.css" }, { url: "http://127.0.0.1/b.css" }];
    expect(byTimeLost(untimed)).toBe(untimed);
  });

  // the shape of Start Bootstrap's Agency: a Google Fonts stylesheet with bytes but no time among the blocking files
  it("sorts blocking files by time even when one of them has no time, putting it last", () => {
    const files = [
      { url: "https://fonts.googleapis.com/css?family=Roboto+Slab", totalBytes: 849 },
      { url: "http://127.0.0.1/css/styles.css", totalBytes: 33759, wastedMs: 751 },
      ...Array.from({ length: 9 }, (_, i) => ({ url: `http://127.0.0.1/f${i}.css`, wastedMs: 10 + i })),
      { url: "https://use.fontawesome.com/releases/v6.3.0/js/all.js", totalBytes: 534076, wastedMs: 3756 },
    ];
    const items = toReport(withAudit("render-blocking-insight", { type: "table", items: files }, { FCP: 3756 })).findings[0].items;
    expect(items).toHaveLength(10);
    expect(items[0].url).toBe("https://use.fontawesome.com/releases/v6.3.0/js/all.js");
    expect(items[1].url).toBe("http://127.0.0.1/css/styles.css");
    expect(items.some((i) => i.url?.includes("Roboto"))).toBe(false);
  });

  // the shape of a real result: beautiful-jekyll with Lora self-hosted and font-display: swap (CLS 0.116, all fonts)
  it("sends layout shifts made only by web fonts to the fonts recipe", () => {
    const shifts = (causes: { cause: string; extra?: object }[][]) => toReport(withAudit("cls-culprits-insight", {
      type: "list",
      items: [{ type: "table", items: [
        { node: { type: "text", value: "Total" }, score: 0.117 },
        ...causes.map((c, i) => ({ node: { type: "node", selector: `p.n${i}` }, score: 0.05, subItems: { type: "subitems", items: c } })),
      ] }],
    }, { CLS: 0.117 })).findings[0];
    const font = (file: string) => ({ cause: "Web font", extra: { type: "url", value: `http://localhost:3000/fonts/${file}` } });
    const fonts = shifts([[font("lora-400.woff2"), font("lora-700.woff2")], [font("lora-400.woff2")]]);
    expect(fonts.recipe).toBe("fonts");
    expect(fonts.problem).toMatch(/web fonts arrive/);
    expect(fonts.items[0].note).toBe("Web font: http://localhost:3000/fonts/lora-400.woff2; Web font: http://localhost:3000/fonts/lora-700.woff2");
    // one unsized image among the causes: reserving its space is part of the fix, so layout-shift stays
    const mixed = shifts([[font("lora-400.woff2")], [{ cause: "Unsized image element", extra: { type: "node", selector: "img.thumb" } }]]);
    expect(mixed.recipe).toBe("layout-shift");
    expect(mixed.items[1].note).toBe("Unsized image element: img.thumb");
    // nothing Lighthouse could explain: the usual recipe
    expect(shifts([[]]).recipe).toBe("layout-shift");
  });

  it("ranks color transitions and visibility changes last, as cheap", () => {
    const animations = (reasons: { failureReason: string; animation?: string }[]) => {
      const result = withAudit("non-composited-animations", {
        type: "table",
        items: [{ node: { type: "node", selector: "a.VPLink > p.text" }, subItems: { type: "subitems", items: reasons } }],
      }, { CLS: 0 });
      result.audits["non-composited-animations"].score = 1;
      result.audits["non-composited-animations"].scoreDisplayMode = "informative";
      return toReport(result).findings[0];
    };
    // a VitePress sidebar link fading its text color on hover
    expect(animations([{ failureReason: "Unsupported CSS Property: color", animation: "color" }])).toMatchObject({
      impact: 10, detail: "only color, corner or visibility changes: cheap, fix last",
    });
    expect(animations([{ failureReason: "Unsupported CSS Properties: color, visibility", animation: "color" }]).impact).toBe(10);
    // Fuwari's GitHub card (2026-12-21): its color and corners change once, when the card's text arrives
    const corners = ["top-left", "top-right", "bottom-left", "bottom-right"].map((c) => ({ failureReason: `Unsupported CSS Property: border-${c}-radius`, animation: `border-${c}-radius` }));
    expect(animations([...corners, { failureReason: "Unsupported CSS Property: color", animation: "color" }]).impact).toBe(10);
    expect(animations([{ failureReason: "Unsupported CSS Property: background-color", animation: "background-color" }]).impact).toBe(10);
    // a transition of a shadow repaints its blur over a bigger area, and a named animation of corners runs on and on
    expect(animations([{ failureReason: "Unsupported CSS Property: box-shadow", animation: "box-shadow" }]).impact).toBe(200);
    expect(animations([{ failureReason: "Unsupported CSS Property: border-top-left-radius", animation: "morph" }]).impact).toBe(200);
    // a hidden element (Fuwari's scrollbar handle, 0 by 0 px) redraws nothing, whatever it animates
    const hidden = withAudit("non-composited-animations", { type: "table", items: [
      { node: { type: "node", selector: "div.os-scrollbar-handle", boundingRect: { width: 0, height: 0 } }, subItems: { type: "subitems", items: [{ failureReason: "Unsupported CSS Property: clear" }] } },
      { node: { type: "node", selector: "div#GC-forks", boundingRect: { width: 40, height: 20 } }, subItems: { type: "subitems", items: [{ failureReason: "Unsupported CSS Property: color", animation: "color" }] } },
    ] }, { CLS: 0 });
    hidden.audits["non-composited-animations"].score = 1;
    hidden.audits["non-composited-animations"].scoreDisplayMode = "informative";
    expect(toReport(hidden).findings[0]).toMatchObject({ impact: 10, items: [{ noSize: true }, {}] });
    // an element that jumped and was then hidden by a script (Dimension's #main) is not "no size on screen"
    const jumped = withAudit("cls-culprits-insight", { type: "table", items: [
      { node: { type: "node", selector: "div#main", boundingRect: { width: 0, height: 0 } }, score: 0.07 },
    ] }, { CLS: 0 });
    expect(toReport(jumped).findings.find((f) => f.check === "cls-culprits-insight")!.items).toEqual([{ element: "div#main" }]);
    expect(animations([{ failureReason: "Unsupported CSS Property: clear" }]).impact).toBe(200);
    // a @keyframes animation of color runs on and on, and height changes the layout: both still count
    expect(animations([{ failureReason: "Unsupported CSS Property: color", animation: "pulse" }]).impact).toBe(200);
    expect(animations([{ failureReason: "Unsupported CSS Property: color", animation: "color" }, { failureReason: "Unsupported CSS Property: height", animation: "grow" }]).impact).toBe(200);
  });

  it("doesn't show an informative animations check with nothing listed", () => {
    const result = withAudit("non-composited-animations", { type: "table", items: [] });
    result.audits["non-composited-animations"].score = 1;
    result.audits["non-composited-animations"].scoreDisplayMode = "informative";
    expect(toReport(result).findings).toEqual([]);
  });

  it("points a slow server at the server recipe", () => {
    const result = withAudit("cache-insight", { type: "table", items: [] });
    result.audits["lcp-breakdown-insight"] = { id: "lcp-breakdown-insight", title: "LCP breakdown", score: null, scoreDisplayMode: "informative",
      details: { type: "list", items: [{ type: "table", items: [
        { subpart: "timeToFirstByte", label: "Time to first byte", duration: 900 },
        { subpart: "elementRenderDelay", label: "Element render delay", duration: 100 },
      ] }] } };
    expect(toReport(result).lcp).toMatchObject({ biggest: "server", recipe: "server", phases: [{ share: 90 }, { share: 10 }] });
  });

  it("says which part of the page request is slow", () => {
    const report = toReport(withAudit("document-latency-insight", {
      type: "checklist",
      items: {
        noRedirects: { label: "Avoids redirects", value: true },
        serverResponseIsFast: { label: "Server responds quickly (observed 1240 ms)", value: false },
        usesCompression: { label: "Applies text compression", value: false },
      },
    }, { FCP: 1100, LCP: 1100 }));
    expect(report.findings[0].recipe).toBe("server");
    expect(report.findings[0].items.map((i) => i.note)).toEqual(["Server responds quickly (observed 1240 ms)", "Applies text compression"]);
  });

  it("calls a redirect a redirect, not a slow server, and gives the final address", () => {
    const details = (noRedirects: boolean, fast: boolean) => ({
      type: "checklist",
      items: {
        noRedirects: { label: "Had redirects (1 redirects, +1 ms)", value: noRedirects },
        serverResponseIsFast: { label: "Server responds quickly (observed 2 ms)", value: fast },
        usesCompression: { label: "Applies text compression", value: true },
      },
    });
    const [redirect] = toReport(withAudit("document-latency-insight", details(false, true))).findings;
    expect(redirect).toMatchObject({ recipe: "server", problem: "The page's address redirects to another one first", impact: 150 });
    expect(redirect.detail).toMatch(/^link to http.* directly$/);
    expect(toReport(withAudit("document-latency-insight", details(false, true), { FCP: 700, LCP: 700 })).findings[0].impact).toBeGreaterThan(900);
    // a slow server on top of it is still the bigger story
    expect(toReport(withAudit("document-latency-insight", details(false, false))).findings[0].problem).toBe(CHECKS["document-latency-insight"].problem);
  });

  it("ranks caching by what it is: nothing on a first visit, which is all Lighthouse measures", () => {
    const report = toReport(withAudit("cache-insight", { type: "table", items: [{ url: "http://127.0.0.1/banner.jpg", wastedBytes: 196_356 }] }, { LCP: 2600 }));
    expect(report.findings[0]).toMatchObject({ detail: REPEAT_VISITS, savings: {}, impact: 120 });
  });

  it("names each third party with its size and main-thread time", () => {
    const report = toReport(withAudit("third-parties-insight", {
      type: "table",
      items: [{ entity: "Google Tag Manager", transferSize: 102_400, mainThreadTime: 340.4, subItems: { type: "subitems", items: [] } }],
    }, { TBT: 300 }));
    expect(report.findings[0]).toMatchObject({ recipe: "third-parties", items: [{ note: "Google Tag Manager (100 KB, 340 ms of main-thread work)" }] });
  });
});

describe("main thread and DOM size", () => {
  it("splits slow interactions into input delay, processing and presentation", () => {
    const report = toReport(withAudit("inp-breakdown-insight", {
      type: "list",
      items: [{ type: "table", items: [
        { subpart: "inputDelay", label: "Input delay", duration: 12.2 },
        { subpart: "processingDuration", label: "Processing duration", duration: 480.6 },
      ] }],
    }, { INP: 300 }));
    expect(report.findings[0].recipe).toBe("main-thread");
    expect(report.findings[0].items.map((i) => i.note)).toEqual(["Input delay: 12 ms", "Processing duration: 481 ms"]);
  });

  it("points forced reflows at the line of code that causes them", () => {
    const report = toReport(withAudit("forced-reflow-insight", {
      type: "list",
      items: [{ type: "table", items: [{ source: { type: "source-location", url: "http://127.0.0.1/app.js", line: 41, column: 3 }, reflowTime: 87.4 }] }],
    }));
    expect(report.findings[0].items[0]).toEqual({ url: "http://127.0.0.1/app.js:42", wastedMs: 87 });
  });

  // HTTPX's docs, as measured: 32 ms of forced layouts stood above stylesheets that held the first paint back by 0.6 s
  it("ranks forced reflows by the time they take", () => {
    const impact = (times: number[], device: "mobile" | "desktop" = "mobile") => toReport(withAudit("forced-reflow-insight", {
      type: "list",
      items: [{ type: "table", items: times.map((reflowTime) => ({ source: { type: "source-location", url: "http://127.0.0.1/bundle.js", line: 13 }, reflowTime })) }],
    }), device).findings[0].impact;
    expect(impact([25.1, 3.2, 2.9, 0.6])).toBe(77);
    expect(impact([25.1, 3.2, 2.9, 0.6], "desktop")).toBe(19);
    expect(impact([300, 100])).toBe(960);
    expect(impact([0.3])).toBe(10);
  });

  it("reads DOM size statistics as plain notes", () => {
    const report = toReport(withAudit("dom-size-insight", {
      type: "table",
      items: [{ statistic: "Total elements", value: { type: "numeric", granularity: 1, value: 4210 } }],
    }, { INP: 100 }));
    expect(report.findings[0]).toMatchObject({ recipe: "dom-size", items: [{ note: "Total elements: 4210" }] });
  });
});

describe("bundle problems", () => {
  it("names the library that is bundled twice and how many bytes it wastes", () => {
    const report = toReport(withAudit("duplicated-javascript-insight", {
      type: "table",
      items: [{ source: "node_modules/lodash", wastedBytes: 71_234.6, subItems: { type: "subitems", items: [] } }],
    }, { FCP: 150, LCP: 150 }));
    expect(report.findings[0]).toMatchObject({ recipe: "modern-javascript", items: [{ note: "node_modules/lodash", wastedBytes: 71_235 }] });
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

describe("recipes", () => {
  const files = readdirSync(new URL("../recipes/", import.meta.url)).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));

  it("has a recipe file for every check that points to one", () => {
    for (const [check, { recipe }] of Object.entries(CHECKS)) expect(files, `${check} -> ${recipe}`).toContain(recipe);
  });

  it("has no recipe that no check points to", () => {
    const used = new Set([...Object.values(CHECKS).map((c) => c.recipe), ...HINT_RECIPES]);
    for (const file of files) expect(used, file).toContain(file);
  });

  it("names the checks each recipe fixes", () => {
    for (const [check, { recipe }] of Object.entries(CHECKS)) {
      const text = readFileSync(new URL(`../recipes/${recipe}.md`, import.meta.url), "utf8");
      expect(text, `${recipe}.md should mention ${check}`).toContain("`" + check + "`");
    }
  });
});

describe("mismatchesOf", () => {
  const r = (over: Partial<Report> = {}): Report => ({
    url: "http://localhost:4321/blog/", measuredAt: "", device: "mobile", lighthouseVersion: "13.6.0", score: 80, metrics: {}, findings: [], ...over,
  });

  it("accepts the same page on another port or host, or with index.html", () => {
    expect(mismatchesOf(r(), r({ url: "http://127.0.0.1:4322/blog/index.html", lighthouseVersion: "13.7.1" }))).toEqual([]);
    expect(mismatchesOf(r({ url: "http://x/blog" }), r())).toEqual([]);
    expect(mismatchesOf(r({ blocked: ["b", "a"] }), r({ blocked: ["a", "b"] }))).toEqual([]);
    expect(mismatchesOf(r(), r({ blocked: ["gtm.js"] }))).toEqual(["measured with everything before and without gtm.js after: the difference is what those files cost"]);
  });

  it("names every way the two runs differ", () => {
    const after = r({ device: "desktop", url: "http://localhost:4321/about/", lighthouseVersion: "12.8.0", devServer: "Vite dev server (npm run dev)" });
    expect(mismatchesOf(r(), after)).toEqual([
      "measured as mobile before and desktop after",
      "different pages: http://localhost:4321/blog/ before, http://localhost:4321/about/ after",
      "different Lighthouse versions (13.6.0 and 12.8.0), which score differently",
      "the after report was measured on a Vite dev server (npm run dev)",
    ]);
  });

  it("is part of every comparison", () => {
    expect(mismatchesOf(r(), r({ throttled: true }))).toEqual(["measured without --throttled before and with --throttled after"]);
    expect(mismatchesOf(r({ throttled: true }), r({ throttled: true }))).toEqual([]);
    expect(mismatchesOf(r({ dark: true }), r())).toEqual(["measured in dark mode before and in light mode after"]);
    const lcp = (inHtml: boolean) => ({ lcp: { phases: [], biggest: "drawing", recipe: "render-blocking", inHtml } }) as unknown as Partial<Report>;
    expect(mismatchesOf(r(lcp(false)), r(lcp(true)))[0]).toMatch(/^JavaScript draws the page in the before report .* measure both with --throttled$/);
    expect(mismatchesOf(r(lcp(true)), r(lcp(false)))[0]).toContain("draws the page in the after report");
    expect(mismatchesOf(r(lcp(false)), r(lcp(false)))).toEqual([]);
    expect(mismatchesOf(r({ ...lcp(false), throttled: true }), r({ ...lcp(true), throttled: true }))).toEqual([]);
    expect(compare(r(), r({ device: "desktop", score: 99 })).mismatches).toEqual(["measured as mobile before and desktop after"]);
  });
});

describe("comparing two reports the wrong way round", () => {
  it("says that the second one is older", () => {
    const at = (measuredAt: string) => ({ url: "http://x/", measuredAt, device: "mobile" as const, lighthouseVersion: "13", score: 90, metrics: {}, findings: [] });
    const [early, late] = [at("2026-12-25T10:00:00.000Z"), at("2026-12-25T11:00:00.000Z")];
    expect(mismatchesOf(late, early)).toEqual(["the second report is older than the first: the order is vitalsfix compare before after"]);
    expect(mismatchesOf(early, late)).toEqual([]);
  });
});

describe("files whose caching another server decides", () => {
  const urls = ["https://avatars.githubusercontent.com/u/1", "https://www.google-analytics.com/analytics.js"];
  it("are marked, and put the finding last when there are no others", () => {
    const items = urls.map((url) => ({ url }));
    expect(markCacheOwners(items, "https://www.a.dev/")).toBe(true);
    expect(items).toEqual([{ url: urls[0], note: CACHED_ELSEWHERE_NOTE }, { url: urls[1], note: COMPANY_CACHE_NOTE }]);
  });
  it("leave the site's own files alone, with www or without", () => {
    const items = [{ url: "https://a.dev/logo.png" }, { url: urls[0] }];
    expect(markCacheOwners(items, "https://www.a.dev/")).toBe(false);
    expect(items[0]).toEqual({ url: "https://a.dev/logo.png" });
    expect(markCacheOwners([], "https://a.dev/")).toBe(false);
    expect(markCacheOwners([{ url: "http://127.0.0.1:4711/a.js" }], "http://localhost:4711/")).toBe(false);
  });
});

describe("a page that Chrome does not keep for the Back button", () => {
  const audit = (rows: object[]) => toReport(withAudit("bf-cache", { type: "table", items: rows }, {})).findings;
  it("says the reasons a site can fix, last", () => {
    const [finding] = audit([
      { reason: "The page has an unload handler in the main frame.", failureType: "Actionable", subItems: { type: "subitems", items: [{ frameUrl: "https://a.dev/" }] } },
      { reason: "Internal error.", failureType: "Not actionable", subItems: { type: "subitems", items: [] } },
    ]);
    expect(finding.items).toEqual([{ note: "The page has an unload handler in the main frame." }]);
    expect(finding.impact).toBe(10);
  });
  it("is left out when there is nothing to fix", () => {
    expect(audit([{ reason: "Internal error.", failureType: "Not actionable" }, { reason: "x", failureType: "Pending browser support" }])).toEqual([]);
  });
});

describe("a script inlined in the page", () => {
  it("is named on one line", () => {
    // quarto.org, as measured
    const result = withAudit("unminified-javascript", { type: "table", items: [{ url: 'inline: \n  window.document.addEventListener("DO…', wastedBytes: 2355 }, { url: "inline: var a…", wastedBytes: 9 }] }, { LCP: 100 });
    expect(toReport(result).findings[0].items.map((i) => i.note)).toEqual(['a script inlined in the page: window.document.addEventListener("DO…', "a script inlined in the page: var a…"]);
  });
});
