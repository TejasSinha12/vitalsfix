import { describe, expect, it } from "vitest";
import { prefetchFinding, prefetchLinks, requestsOf } from "../src/prefetch.js";
import type { LighthouseResult } from "../src/lighthouse.js";

const page = "http://127.0.0.1:4173/guide/";

describe("prefetchLinks", () => {
  it("finds prefetch links, made absolute, and skips dns-prefetch, preload and preconnect", () => {
    const html = `<head>
      <link rel="prefetch" href="/icon_light.svg">
      <link href="next.html" rel="prefetch">
      <link rel="dns-prefetch" href="https://fonts.googleapis.com">
      <link rel="preload" href="/font.woff2" as="font">
      <link rel="preconnect" href="https://cdn.example.com">
      <link rel=prefetch href=/banner.svg>
      <link rel="prefetch" href="/icon_light.svg">
    </head>`;
    expect(prefetchLinks(html, page)).toEqual([
      "http://127.0.0.1:4173/icon_light.svg",
      "http://127.0.0.1:4173/guide/next.html",
      "http://127.0.0.1:4173/banner.svg",
    ]);
  });

  it("reads prefetch among other rel values and decodes &amp; in addresses", () => {
    expect(prefetchLinks('<link rel="Prefetch Next" href="/a?x=1&amp;y=2">', page)).toEqual(["http://127.0.0.1:4173/a?x=1&y=2"]);
  });
});

describe("prefetchFinding", () => {
  const links = ["http://127.0.0.1:4173/icon_light.svg", "http://127.0.0.1:4173/banner_light.svg", "http://127.0.0.1:4173/never.svg"];

  it("lists prefetched files downloaded during the page load, the ones the page also uses first", () => {
    const finding = prefetchFinding(links, [
      { url: "http://127.0.0.1:4173/banner_light.svg", resourceType: "Other", transferSize: 4437 },
      { url: "http://127.0.0.1:4173/icon_light.svg", resourceType: "Other", transferSize: 1420 },
      { url: "http://127.0.0.1:4173/icon_light.svg", resourceType: "Image", transferSize: 1420 },
    ]);
    expect(finding).toMatchObject({ check: "early-prefetch", recipe: "page-weight", detail: "2 files" });
    expect(finding!.items).toEqual([
      { note: "http://127.0.0.1:4173/icon_light.svg is also used by this page, so it is downloaded twice", bytes: 1420 },
      { url: "http://127.0.0.1:4173/banner_light.svg", bytes: 4437 },
    ]);
  });

  it("finds nothing when no prefetched file was downloaded while measuring", () => {
    expect(prefetchFinding(links, [{ url: "http://127.0.0.1:4173/app.js", resourceType: "Script", transferSize: 900 }])).toBeUndefined();
    expect(prefetchFinding([], [])).toBeUndefined();
  });
});

describe("requestsOf", () => {
  it("reads the network-requests audit, and copes with it missing", () => {
    const lhr = { audits: { "network-requests": { id: "network-requests", title: "", score: null, details: { items: [{ url: "http://x/a.js", resourceType: "Script" }, {}] } } } } as unknown as LighthouseResult;
    expect(requestsOf(lhr)).toEqual([{ url: "http://x/a.js", resourceType: "Script" }]);
    expect(requestsOf({ audits: {} } as unknown as LighthouseResult)).toEqual([]);
  });
});
