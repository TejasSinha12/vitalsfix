import { describe, expect, it } from "vitest";
import { hidingFonts, hidingFontsFinding } from "../src/fontdisplay.js";

const at = (path: string, transferSize = 183_000) => ({ url: `http://127.0.0.1:3000/_static/css/fonts/${path}`, resourceType: "Font", transferSize });
// the Read the Docs theme's own rules, shortened
const face = (family: string, file: string, display = "") => `@font-face{font-family:${family};src:url(fonts/${file}.woff2?bd03) format("woff2"),url(fonts/${file}.woff?27bd) format("woff");font-weight:400${display}}`;

describe("hidingFonts", () => {
  it("finds the downloaded fonts with font-display block, auto or none, by file name", () => {
    const css = face("Lato", "lato-normal", ";font-display:block") + face('"Roboto Slab"', "slab") + face("Inter", "inter", ";font-display:swap") + face("Lato", "lato-bold", ";font-display:auto");
    const requests = [at("lato-normal.woff2?bd03"), at("slab.woff2?bd03"), at("inter.woff2?bd03")];
    expect(hidingFonts(css, requests).map((f) => [f.family, f.display])).toEqual([["Lato", "block"], ["Roboto Slab", undefined]]);
  });

  it("lets a later rule for the same file win, and leaves icon fonts and rules in comments out", () => {
    const requests = [at("lato-normal.woff2"), at("fontawesome-webfont.woff2"), at("old.woff2")];
    const css = face("Lato", "lato-normal", ";font-display:block") + face("FontAwesome", "fontawesome-webfont", ";font-display:block") + `/* ${face("Old", "old")} */`;
    expect(hidingFonts(css, requests).map((f) => f.family)).toEqual(["Lato"]);
    expect(hidingFonts(css + face("Lato", "lato-normal", ";font-display:swap"), requests)).toEqual([]);
  });
});

describe("hidingFontsFinding", () => {
  const fonts = hidingFonts(face("Lato", "lato-normal") + face("Lato", "lato-bold", ";font-display:block"), [at("lato-normal.woff2"), at("lato-bold.woff2", 185_000)]);
  const lcp = (snippet: string) => ({ snippet, phases: [], biggest: "drawing" as const, recipe: "render-blocking" });

  it("counts the time the files take on a phone, in full when the largest element is text", () => {
    const f = hidingFontsFinding(fonts, lcp("<p>"), "mobile")!;
    expect(f).toMatchObject({ check: "font-display-insight", recipe: "fonts", detail: "2 fonts, 359 KB to wait for" });
    expect(f.items.map((i) => i.note)).toEqual(["Lato, font-display: block", "Lato, no font-display"]);
    expect(f.impact).toBeGreaterThan(1500);
    expect(hidingFontsFinding(fonts, lcp('<img src="a.jpg">'), "mobile")!.impact).toBeLessThan(f.impact / 2);
  });

  it("says nothing about no fonts or a tiny one", () => {
    expect(hidingFontsFinding([], undefined, "mobile")).toBeUndefined();
    expect(hidingFontsFinding(hidingFonts(face("Digits", "digits"), [at("digits.woff2", 3_000)]), undefined, "mobile")).toBeUndefined();
  });
});
