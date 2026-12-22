import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Report } from "../src/findings.js";
import { cssImports, declaredFamilies, fallbackNote, fontFaces, fontNameFinding, fontNameProblems, markImports, pageStyles, stylesheetLinks, usedFamilies } from "../src/fontnames.js";
import { checkPageHtml } from "../src/rendering.js";

// the shape of Gatsby's blog starter on day 8: Fontsource names the font "Montserrat Variable", the theme asked for
// "MontserratVariable", so the browser fell back to system fonts and nothing warned
const GATSBY_CSS = `
@font-face{font-family:'Montserrat Variable';font-style:normal;font-display:swap;font-weight:100 900;src:url(/static/montserrat-latin-wght-normal.woff2) format('woff2-variations')}
@font-face{font-family:"Merriweather";font-weight:400;src:url(/static/merriweather-latin-400-normal.woff2) format("woff2")}
:root{--fontFamily-sans:"MontserratVariable",system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;--fontFamily-serif:"Merriweather","Georgia",Cambria,serif}
body{font-family:var(--fontFamily-sans)}`;

describe("declaredFamilies / usedFamilies", () => {
  it("reads @font-face names with either quote", () => {
    expect(declaredFamilies(GATSBY_CSS)).toEqual(["Montserrat Variable", "Merriweather"]);
  });

  it("reads font lists from font-family, the font shorthand and custom properties, without generic names", () => {
    const css = `h1{font:700 2rem/1.2 "Inter Display", sans-serif} p{font-family: 'Source Serif 4' , serif !important}
      :root{--font-mono: "JetBrains Mono", ui-monospace, monospace} /* font-family: "Commented Out" */`;
    expect(usedFamilies(css)).toEqual(["Source Serif 4", "Inter Display", "JetBrains Mono"]);
  });

  it("ignores names inside @font-face blocks", () => {
    expect(usedFamilies(`@font-face{font-family:"Only Declared";src:url(a.woff2)}`)).toEqual([]);
  });
});

describe("fontNameProblems", () => {
  it("finds a font asked for by a name that only differs in spaces", () => {
    const problems = fontNameProblems(GATSBY_CSS);
    expect(problems.misspelled).toEqual([{ asked: "MontserratVariable", declared: "Montserrat Variable" }]);
    expect(problems.unused).toEqual([]);
  });

  it("is happy when every name matches, ignoring case and quotes", () => {
    const css = `@font-face{font-family:"Inter Variable";src:url(i.woff2)} body{font-family:inter variable,sans-serif}`;
    expect(fontNameProblems(css)).toEqual({ misspelled: [], unused: [] });
  });

  it("counts a font used only in a style attribute in the HTML", () => {
    const css = `@font-face{font-family:"Brand Sans";src:url(b.woff2)}`;
    expect(fontNameProblems(css, `<h1 style="font-family: &quot;Brand Sans&quot;">Hi</h1>`).unused).toEqual([]);
    expect(fontNameProblems(css, `<h1 style="font-family: BrandSans">Hi</h1>`).misspelled).toHaveLength(1);
  });

  it("lists fonts nobody asks for, but only reports a problem when a name is misspelled", () => {
    const css = `@font-face{font-family:"Unused Font";src:url(u.woff2)} body{font-family:Georgia,serif}`;
    const problems = fontNameProblems(css);
    expect(problems.unused).toEqual(["Unused Font"]);
    // another page may use it, or JavaScript may set it: too unsure to call it a problem on its own
    expect(fontNameFinding(problems)).toBeUndefined();
  });
});

describe("fontNameFinding", () => {
  it("says which name is asked for and which one exists, and points to the fonts recipe", () => {
    const finding = fontNameFinding({ misspelled: [{ asked: "MontserratVariable", declared: "Montserrat Variable" }], unused: ["Old Font"] })!;
    expect(finding.check).toBe("font-family-mismatch");
    expect(finding.recipe).toBe("fonts");
    expect(finding.items.map((i) => i.note)).toEqual([
      'CSS asks for "MontserratVariable" but the @font-face is called "Montserrat Variable", so the font never loads',
      '@font-face "Old Font" is not used by this page\'s CSS',
    ]);
  });
});

describe("stylesheetLinks", () => {
  it("finds stylesheets and preloaded styles, resolved against the page", () => {
    const html = `<link rel="stylesheet" href="/css/site.css"><link rel=preload as=style href="fonts.css?a=1&amp;b=2" onload="this.rel='stylesheet'">
      <link rel="preload" as="font" href="/f.woff2"><link rel="icon" href="/favicon.ico">`;
    expect(stylesheetLinks(html, "http://127.0.0.1:4173/blog/")).toEqual([
      "http://127.0.0.1:4173/css/site.css",
      "http://127.0.0.1:4173/blog/fonts.css?a=1&b=2",
    ]);
  });
});

describe("cssImports", () => {
  it("reads every way to write @import, before the first rule only", () => {
    // the first two lines are HTML5 UP's Dimension
    const css = `/* Dimension */ @import url(font-awesome.min.css);
@import url("https://fonts.googleapis.com/css2?family=Lato:wght@400;700&display=swap");
@layer base, theme; @import 'print.css' print;
body{margin:0} @import "too-late.css";`;
    expect(cssImports(css, "http://127.0.0.1:4401/assets/css/main.css")).toEqual([
      "http://127.0.0.1:4401/assets/css/font-awesome.min.css",
      "https://fonts.googleapis.com/css2?family=Lato:wght@400;700&display=swap",
      "http://127.0.0.1:4401/assets/css/print.css",
    ]);
    expect(cssImports("body{margin:0}", "http://127.0.0.1/a.css")).toEqual([]);
  });
});

describe("markImports", () => {
  it("says which stylesheet asks for a step of a request chain", () => {
    const items = [{ url: "http://127.0.0.1/main.css" }, { url: "http://127.0.0.1/fa.css" }, { url: "http://127.0.0.1/x.css" }];
    markImports(items, [{ url: "http://127.0.0.1/fa.css", from: "http://127.0.0.1/main.css" }, { url: "http://127.0.0.1/x.css", from: "http://127.0.0.1/" }]);
    expect(items).toEqual([
      { url: "http://127.0.0.1/main.css" },
      { url: "http://127.0.0.1/fa.css", note: "found through @import in main.css: link it in the HTML so it starts right away" },
      { url: "http://127.0.0.1/x.css", note: "found through @import in a <style> tag: link it in the HTML so it starts right away" },
    ]);
  });
});

describe("checking a real page", () => {
  let server: Server;
  let base = "";
  const files: Record<string, [string, string]> = {
    "/": ["text/html", `<!doctype html><html><head><link rel="stylesheet" href="/theme.css"><style>${GATSBY_CSS.split(":root")[0]}</style></head><body><h1>Blog</h1></body></html>`],
    "/theme.css": ["text/css", ":root" + GATSBY_CSS.split(":root")[1]],
    "/fonts.css": ["text/css", ""],
    "/gf": ["text/html", `<!doctype html><link href="/fonts.css" rel="stylesheet"><h1>Fonts</h1>`],
    "/imports": ["text/html", `<!doctype html><link rel="stylesheet" href="/main.css"><h1>Imports</h1>`],
    // main.css imports fonts.css, and loop.css which imports main.css again
    "/main.css": ["text/css", `@import url(fonts.css);@import "loop.css";body{font-family:Lato}`],
    "/loop.css": ["text/css", `@import "main.css";p{margin:0}`],
    "/fine": ["text/html", `<!doctype html><style>@font-face{font-family:Lora;src:url(l.woff2)} body{font-family:Lora,serif}</style><h1>Fine</h1>`],
  };

  beforeAll(async () => {
    server = createServer((req, res) => {
      const file = files[req.url ?? ""];
      if (!file) return res.writeHead(404).end();
      // like Google Fonts: .woff2 files for Chrome, .ttf files for a client it doesn't know
      if (req.url === "/fonts.css") {
        const woff2 = /Chrome\//.test(req.headers["user-agent"] ?? "");
        return res.writeHead(200, { "content-type": "text/css" }).end(woff2
          ? "@font-face{font-family:'Lato';font-style:italic;src:url(https://fonts.gstatic.com/s/lato/v25/S6u_w4BMUTPHjxsI9w2_FQft1dw.woff2) format('woff2')}"
          : "@font-face{font-family:'Lato';font-style:italic;src:url(https://fonts.gstatic.com/s/lato/v25/S6u_w4BMUTPHjxsI9w2_Gwfo.ttf) format('truetype')}");
      }
      res.writeHead(200, { "content-type": file[0] }).end(file[1]);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(() => server.close());

  it("joins the <style> tags and linked stylesheets", async () => {
    const { css } = await pageStyles(files["/"][1], base + "/");
    expect(declaredFamilies(css)).toContain("Montserrat Variable");
    expect(usedFamilies(css)).toContain("MontserratVariable");
  });

  it("asks for stylesheets as Chrome, so font files have the names Chrome downloaded", async () => {
    const { css } = await pageStyles(files["/gf"][1], base + "/gf");
    expect(css).toContain("S6u_w4BMUTPHjxsI9w2_FQft1dw.woff2");
    expect(css).not.toContain(".ttf");
  });

  it("follows @import, each stylesheet once, and remembers who asked for it", async () => {
    const { css, imports } = await pageStyles(files["/imports"][1], base + "/imports");
    expect(declaredFamilies(css)).toEqual(["Lato"]);
    expect(css.match(/margin:0/g)).toHaveLength(1);
    expect(imports).toEqual([
      { url: base + "/fonts.css", from: base + "/main.css" },
      { url: base + "/loop.css", from: base + "/main.css" },
      { url: base + "/main.css", from: base + "/loop.css" },
    ]);
  });

  const blank = (): Report => ({ url: base, measuredAt: "", device: "mobile", lighthouseVersion: "13.6.0", score: 90, metrics: {}, findings: [] });

  it("adds the finding to the audit when a name doesn't match", async () => {
    const report = blank();
    await checkPageHtml(report, base + "/");
    expect(report.findings.map((f) => f.check)).toEqual(["font-family-mismatch"]);
  });

  it("adds nothing when the names match", async () => {
    const report = blank();
    await checkPageHtml(report, base + "/fine");
    expect(report.findings).toEqual([]);
  });

  it("says on a font layout shift that the page has no sized fallback", async () => {
    const report = blank();
    report.findings.push({ check: "cls-culprits-insight", recipe: "fonts", problem: "", savings: {}, impact: 100,
      items: [{ element: "h1", note: "Web font: " + base + "/l.woff2" }] });
    await checkPageHtml(report, base + "/fine");
    expect(report.findings[0].items[0].note).toMatch(/^No @font-face in the page's CSS sets size-adjust/);
    expect(report.findings[0].items[1].element).toBe("h1");
    // a layout shift that isn't only fonts gets no note
    const images = blank();
    images.findings.push({ check: "cls-culprits-insight", recipe: "layout-shift", problem: "", savings: {}, impact: 100, items: [] });
    await checkPageHtml(images, base + "/fine");
    expect(images.findings[0].items).toEqual([]);
  });
});

describe("fallbackNote", () => {
  // shaped like the fallback Capsize prints (fonts recipe, step 5) and the self-hosted Lora used on beautiful-jekyll
  const lora = `@font-face{font-family:'Lora';font-display:swap;src:url(/assets/fonts/lora-400.woff2) format('woff2')}`;
  const loraFallback = `@font-face { font-family: "Lora Fallback"; src: local('Times New Roman'); ascent-override: 87.2%; descent-override: 23.7%; line-gap-override: 0%; size-adjust: 115.4%; }`;
  const openSans = `@font-face{font-family:"Open Sans";src:url(/assets/fonts/open-sans-400.woff2) format("woff2")}`;

  const uses = "body{font-family:'Lora','Lora Fallback',serif} h1{font-family:'Open Sans','Open Sans Fallback',sans-serif}";
  // Font Awesome 6.5.2's all.min.css declares these, as beautiful-jekyll serves it
  const fontAwesome = `@font-face{font-family:"Font Awesome 6 Brands";font-display:block;src:url(../webfonts/fa-brands-400.woff2) format("woff2"),url(../webfonts/fa-brands-400.ttf) format("truetype")}`;

  it("splits web fonts from sized fallbacks, leaving icon fonts out", () => {
    expect(fontFaces(lora + loraFallback + openSans + fontAwesome)).toEqual({ web: ["Lora", "Open Sans"], sized: ["Lora Fallback"] });
  });

  it("says when no fallback has the web font's sizes", () => {
    expect(fallbackNote(lora + openSans)).toMatch(/^No @font-face in the page's CSS sets size-adjust or ascent-override/);
  });

  it("names the web fonts that have no sized fallback", () => {
    expect(fallbackNote(lora + loraFallback + openSans + fontAwesome + uses)).toBe(
      'No sized fallback for "Open Sans" (the page has "Lora Fallback"): add one for each (fonts recipe, step 5)');
  });

  it("points at the font-family lists when every web font has one", () => {
    const sansFallback = `@font-face{font-family:"fallback-open-sans";src:local(Arial);size-adjust:105.1%}`;
    expect(fallbackNote(lora + loraFallback + openSans + sansFallback + fontAwesome + uses)).toMatch(/^Every web font has a sized fallback/);
  });

  // beautiful-jekyll with the fallbacks declared but taken out of --body-font and --header-font: CLS 0.117
  it("says when the sized fallbacks are declared but no font-family list names them", () => {
    const css = lora + loraFallback + openSans + fontAwesome + ":root{--body-font:'Lora','Times New Roman',serif}";
    expect(fallbackNote(css)).toBe(`The page has sized fallbacks ("Lora Fallback") but no font-family list names them: put each right after its web font, e.g. font-family: 'Lora', 'Lora Fallback', serif`);
  });

  it("matches next/font's names", () => {
    const css = `@font-face{font-family:'__Inter_d65c78';src:url(/_next/static/media/a.woff2)}
      @font-face{font-family:'__Inter_Fallback_d65c78';src:local("Arial");ascent-override:90.2%;size-adjust:107.1%}
      body{font-family:'__Inter_d65c78','__Inter_Fallback_d65c78'}`;
    expect(fallbackNote(css)).toMatch(/^Every web font has a sized fallback/);
  });

  it("says nothing when the CSS loads no web font", () => {
    expect(fallbackNote("body{font-family:system-ui}")).toBeUndefined();
  });
});
