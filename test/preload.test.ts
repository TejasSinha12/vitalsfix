import { describe, expect, it } from "vitest";
import { preloadLinks, unusedPreloadFinding, unusedPreloads, type PreloadLink } from "../src/preload.js";

const page = "http://127.0.0.1:1313/docs/";
const at = (path: string) => new URL(path, page).href;

describe("preloadLinks", () => {
  it("finds preload links with their as value and crossorigin, made absolute, once each", () => {
    const html = `<head>
      <link rel="preload" href="/fonts/mulish-italic.woff2" as="font" type="font/woff2" crossorigin>
      <link as=image href=hero.webp rel=preload>
      <link rel="preload" href="/fonts/mulish-italic.woff2" as="font" crossorigin>
      <link rel="modulepreload" href="/app.js">
      <link rel="prefetch" href="/next.html">
      <link rel="stylesheet" href="/main.css">
    </head>`;
    expect(preloadLinks(html, page)).toEqual([
      { url: at("/fonts/mulish-italic.woff2"), as: "font", crossorigin: true },
      { url: at("/docs/hero.webp"), as: "image", crossorigin: false },
    ]);
  });

  it("reads preload among other rel values and decodes &amp;", () => {
    expect(preloadLinks('<link rel="Preload" as="Style" href="/a.css?v=1&amp;x=2">', page)).toEqual([
      { url: at("/a.css?v=1&x=2"), as: "style", crossorigin: false },
    ]);
  });
});

describe("unusedPreloads", () => {
  const regular: PreloadLink = { url: at("/regular.woff2"), as: "font", crossorigin: true };
  const italic: PreloadLink = { url: at("/italic.woff2"), as: "font", crossorigin: true };

  it("calls a font unused when every @font-face rule with its file stayed unloaded", () => {
    const use = {
      faces: [
        { urls: [regular.url], status: "loaded" },
        { urls: [italic.url, at("/italic.woff")], status: "unloaded" },
      ],
      warnings: [],
    };
    expect(unusedPreloads([regular, italic], use)).toEqual([{ ...italic, reason: "no-text" }]);
  });

  it("keeps a font that one of its rules used, and says nothing about fonts it couldn't match", () => {
    const use = {
      faces: [
        { urls: [italic.url], status: "unloaded" },
        { urls: [italic.url], status: "loaded" },
        { urls: [regular.url], status: "unknown" },
      ],
      warnings: [],
    };
    expect(unusedPreloads([regular, italic], use)).toEqual([]);
  });

  it("reads Chrome's warnings for a missing crossorigin and for other unused preloads", () => {
    const font: PreloadLink = { url: at("/body.woff2"), as: "font", crossorigin: false };
    const css: PreloadLink = { url: at("/print.css"), as: "style", crossorigin: false };
    const use = {
      faces: [{ urls: [font.url], status: "loaded" }],
      warnings: [
        `A preload for '${font.url}' is found, but is not used because the request credentials mode does not match. Consider taking a look at crossorigin attribute.`,
        `The resource ${font.url} was preloaded using link preload but not used within a few seconds from the window's load event.`,
        `The resource ${css.url} was preloaded using link preload but not used within a few seconds from the window's load event. Please make sure it has an appropriate \`as\` value and it is preloaded intentionally.`,
        "Some other warning",
      ],
    };
    expect(unusedPreloads([font, css, regular], use)).toEqual([
      { ...font, reason: "crossorigin" },
      { ...css, reason: "not-used" },
    ]);
  });
});

describe("unusedPreloadFinding", () => {
  it("says which font it is, as Next.js names the file with letters and numbers only", () => {
    const link = { url: at("/f36d61f2f30b50ce-s.p.woff2"), as: "font", crossorigin: true };
    const unused = unusedPreloads([link], { faces: [{ urls: [link.url], status: "unloaded", name: "Lora, italic, 400 to 700" }], warnings: [] });
    expect(unusedPreloadFinding(unused, [])!.items[0].note).toBe("no text on this page uses this font: Lora, italic, 400 to 700");
  });

  it("lists the unused preloads, biggest first, with the reason and the measured size", () => {
    const finding = unusedPreloadFinding(
      [
        { url: at("/print.css"), as: "style", crossorigin: false, reason: "not-used" },
        { url: at("/italic.ttf"), as: "font", crossorigin: true, reason: "no-text" },
      ],
      [
        { url: at("/italic.ttf"), resourceType: "Font", transferSize: 123_904 },
        { url: at("/print.css"), resourceType: "Stylesheet", transferSize: 2048 },
      ],
    );
    expect(finding).toMatchObject({ check: "unused-preload", recipe: "page-weight", detail: "2 files, 123 KB" });
    expect(finding!.items).toEqual([
      { url: at("/italic.ttf"), note: "no text on this page uses this font", bytes: 123_904 },
      { url: at("/print.css"), note: "not used within 3 seconds of the page loading", bytes: 2048 },
    ]);
  });

  it("points at the fonts recipe when only fonts are unused, and is undefined when nothing is", () => {
    const finding = unusedPreloadFinding([{ url: at("/b.woff2"), as: "font", crossorigin: false, reason: "crossorigin" }], []);
    expect(finding).toMatchObject({ recipe: "fonts", detail: "1 file" });
    expect(finding!.items[0].note).toContain("downloads it a second time");
    expect(unusedPreloadFinding([], [])).toBeUndefined();
  });
});
