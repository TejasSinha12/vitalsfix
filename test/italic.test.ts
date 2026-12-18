import { describe, expect, it } from "vitest";
import { CHECKS } from "../src/findings.js";
import { emptyIconTags, iconItalicFinding, iconItalicProblem, italicFaces, matchesIcon } from "../src/italic.js";

// the shape of Start Bootstrap's Creative with its fonts on the site: Merriweather has an italic face, the five
// Bootstrap Icons are empty <i> tags, and Bootstrap Icons 1.5.0 sets font-style: normal only on ::before
const CREATIVE_HTML = `<header class="masthead"><h1 class="text-white font-weight-bold">Your Favorite Place</h1>
<p class="text-white-75 mb-5">Start Bootstrap can help you</p></header>
<div class="mt-5"><div class="mb-2"><i class="bi-gem fs-1 text-primary"></i></div><h3 class="h4 mb-2">Sturdy Themes</h3></div>
<div class="mt-5"><div class="mb-2"><i class="bi-laptop fs-1 text-primary"></i></div></div>
<div class="text-center"><i class="bi-phone fs-2 mb-3 text-muted"></i><div>+1 (555) 123-4567</div></div>`;
const CREATIVE_CSS = `@font-face{font-family:"Merriweather Sans";font-style:normal;font-weight:300 800;font-display:swap;src:url(../assets/fonts/merriweather-sans.woff2) format("woff2")}
@font-face{font-family:"Merriweather";font-style:normal;font-weight:300 900;font-display:swap;src:url(../assets/fonts/merriweather.woff2) format("woff2")}
@font-face{font-family:"Merriweather";font-style:italic;font-weight:300 900;font-display:swap;src:url(../assets/fonts/merriweather-italic.woff2) format("woff2")}
@font-face {
  font-family: "bootstrap-icons";
  src: url("./fonts/bootstrap-icons.woff2?856008caa5eb66df68595e734e59580d") format("woff2");
}
[class^="bi-"]::before,
[class*=" bi-"]::before {
  display: inline-block;
  font-family: bootstrap-icons !important;
  font-style: normal;
}
.bi-gem::before { content: "\\f3e6"; }
.fst-italic { font-style: italic !important; }
@media (min-width: 992px) { header.masthead { height: 100vh; } }
body { font-family: "Merriweather", serif; }`;

describe("icon tags that pull in the italic font", () => {
  it("finds Creative's icons, with the italic file it downloaded and the CSS that fixes it", () => {
    const problem = iconItalicProblem(CREATIVE_HTML, CREATIVE_CSS);
    expect(problem).toEqual({ faces: [{ family: "Merriweather", urls: ["../assets/fonts/merriweather-italic.woff2"] }], icons: 3, prefix: "bi" });
    const finding = iconItalicFinding(problem, [
      { url: "http://127.0.0.1:5213/assets/fonts/merriweather.woff2", transferSize: 97_900 },
      { url: "http://127.0.0.1:5213/assets/fonts/merriweather-italic.woff2", transferSize: 100_900 },
    ])!;
    expect(finding).toMatchObject({ check: "icon-italic", recipe: "fonts", detail: "99 KB" });
    expect(finding.problem).toBe("Icon tags make the browser download the italic Merriweather font");
    expect(finding.items[0].note).toContain(`[class^="bi-"], [class*=" bi-"] { font-style: normal; }`);
    expect(finding.items[1]).toEqual({ url: "http://127.0.0.1:5213/assets/fonts/merriweather-italic.woff2", bytes: 100_900 });
    // Google Fonts' CSS gives Node other file names than Chrome: the finding stays, without a size
    expect(iconItalicFinding(problem, [])!.detail).toBeUndefined();
  });

  // Start Bootstrap's New Age, as measured: three italic fonts declared by Google Fonts, only Mulish's downloaded
  it("names only the fonts whose italic files were downloaded", () => {
    const faces = [
      { family: "Newsreader", urls: ["https://fonts.gstatic.com/s/newsreader/v20/cY9kfjOCX1hbuyalUrK439vogqC9yFZCYg7oRZaLP4obnf7fTXglsMwoT-ZFHDWwgECi.woff2"] },
      { family: "Mulish", urls: ["https://fonts.gstatic.com/s/mulish/v18/1Pttg83HX_SGhgqk2jovaqRFB_ie.woff2"] },
      { family: "Kanit", urls: ["https://fonts.gstatic.com/s/kanit/v15/nKKV-Go6G5tXcraQI2GwZoREDFs.woff2"] },
    ];
    const problem = { faces, icons: 6, prefix: "bi" };
    const finding = iconItalicFinding(problem, [{ url: faces[1].urls[0], transferSize: 32_500 }])!;
    expect(finding.problem).toBe("Icon tags make the browser download the italic Mulish font");
    expect(finding.detail).toBe("32 KB");
    // nothing measured to go by: all of them, as a list
    expect(iconItalicFinding(problem, [])!.problem).toBe("Icon tags make the browser download the italic Newsreader, Mulish and Kanit fonts");
  });

  it("is a known check, so `vitalsfix recipe icon-italic` and compare find it", () => {
    expect(CHECKS["icon-italic"]).toMatchObject({ recipe: "fonts" });
  });

  it("is quiet once the icon tags are set to font-style: normal", () => {
    expect(iconItalicProblem(CREATIVE_HTML, CREATIVE_CSS + `\n[class^="bi-"], [class*=" bi-"] { font-style: normal; }`)).toBeUndefined();
    expect(iconItalicProblem(CREATIVE_HTML, CREATIVE_CSS + `\ni { font-style: normal }`)).toBeUndefined();
  });

  it("is quiet for Font Awesome, whose CSS sets font-style: normal on the icon tag itself", () => {
    // Font Awesome 6.5.2's all.min.css, shortened
    const fa = `.fa,.fa-brands,.fa-classic,.fa-regular,.fa-sharp,.fa-solid,.fab,.far,.fas{-moz-osx-font-smoothing:grayscale;-webkit-font-smoothing:antialiased;display:var(--fa-display,inline-block);font-style:normal;font-variant:normal;line-height:1;text-rendering:auto}.fa-envelope:before{content:"\\f0e0"}`;
    const html = `<a href="mailto:x"><i class="fas fa-envelope"></i></a><i class="fa-brands fa-github"></i>`;
    expect(iconItalicProblem(html, CREATIVE_CSS + fa)).toBeUndefined();
  });

  it("is quiet when the page shows italic text, or has no italic font", () => {
    expect(iconItalicProblem(CREATIVE_HTML + "<p>It is <em>fast</em></p>", CREATIVE_CSS)).toBeUndefined();
    expect(iconItalicProblem(CREATIVE_HTML + "<p><i>Note</i></p>", CREATIVE_CSS)).toBeUndefined();
    expect(iconItalicProblem(CREATIVE_HTML + `<p class="fst-italic">Quote</p>`, CREATIVE_CSS)).toBeUndefined();
    expect(iconItalicProblem(CREATIVE_HTML + "<blockquote>Quote</blockquote>", CREATIVE_CSS + "blockquote{font-style:italic}")).toBeUndefined();
    // a rule this can't check against the HTML: assume italic text may show
    expect(iconItalicProblem(CREATIVE_HTML, CREATIVE_CSS + "[data-note]{font-style:italic}")).toBeUndefined();
    const noItalic = CREATIVE_CSS.replace(/@font-face\{[^}]*font-style:italic[^}]*\}/, "");
    expect(iconItalicProblem(CREATIVE_HTML, noItalic)).toBeUndefined();
    expect(iconItalicProblem("<p>No icons</p>", CREATIVE_CSS)).toBeUndefined();
  });

  it("reads italic text faces, leaving out icon fonts", () => {
    expect(italicFaces(`@font-face{font-family:'Lora';font-style:italic;src:url(/f/lora-italic.woff2)}
      @font-face{font-family:'Lora';font-style:normal;src:url(/f/lora.woff2)}
      @font-face{font-family:'FA';font-style:italic;src:url(/webfonts/fa-solid-900.woff2)}`)).toEqual([{ family: "Lora", urls: ["/f/lora-italic.woff2"] }]);
  });

  it("reads empty <i> tags with classes only", () => {
    expect(emptyIconTags(`<i class="bi bi-gem"></i><i>text</i><i class=" fa fa-rss "> </i><i></i>`)).toEqual([["bi", "bi-gem"], ["fa", "fa-rss"]]);
  });

  it("matches the selectors icon CSS uses", () => {
    const gem = ["bi-gem", "fs-1"];
    expect(matchesIcon(`[class^="bi-"]`, gem)).toBe(true);
    expect(matchesIcon(`[class*=" bi-"]`, ["fs-1", "bi-gem"])).toBe(true);
    expect(matchesIcon(`i[class*="bi-"]`, gem)).toBe(true);
    expect(matchesIcon(`.bi`, ["bi", "bi-gem"])).toBe(true);
    expect(matchesIcon(`.nav .bi-gem`, gem)).toBe(true);
    expect(matchesIcon(`[class^="bi-"]::before`, gem)).toBe(false);
    expect(matchesIcon(`span.bi-gem`, gem)).toBe(false);
    expect(matchesIcon(`.fa`, gem)).toBe(false);
    expect(matchesIcon(`[class^="fa-"]`, gem)).toBe(false);
  });
});
