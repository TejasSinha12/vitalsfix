import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BACKGROUND_PRELOAD, backgroundFinding, cssBackgrounds, imageInfo, lcpBackground, rankBackgroundStart } from "../src/background.js";
import type { Finding, LcpBreakdown, Report } from "../src/findings.js";
import { checkPageHtml } from "../src/rendering.js";

/** A JPEG's first bytes: an EXIF segment of `exif` bytes, then the frame header with the size. */
function jpeg(width: number, height: number, exif = 20, size = 200): Uint8Array {
  const out = new Uint8Array(Math.max(size, exif + 40));
  const view = new DataView(out.buffer);
  view.setUint16(0, 0xffd8);
  view.setUint16(2, 0xffe1);
  view.setUint16(4, exif);
  const at = 4 + exif;
  view.setUint16(at, 0xffc2);
  view.setUint16(at + 2, 17);
  view.setUint16(at + 5, height);
  view.setUint16(at + 7, width);
  return out;
}

function webp(kind: string, fill: (view: DataView) => void): Uint8Array {
  const out = new Uint8Array(40);
  out.set(new TextEncoder().encode("RIFF"), 0);
  out.set(new TextEncoder().encode("WEBP" + kind), 8);
  fill(new DataView(out.buffer));
  return out;
}

describe("imageInfo", () => {
  it("reads the size of a JPEG after its EXIF block, and of a real PNG", () => {
    expect(imageInfo(jpeg(1440, 900, 5000))).toEqual({ format: "JPEG", width: 1440, height: 900 });
    expect(imageInfo(readFileSync(new URL("./fixtures/slow-site/gallery.png", import.meta.url)))).toMatchObject({ format: "PNG", width: expect.any(Number) });
  });

  it("reads the three kinds of WebP", () => {
    expect(imageInfo(webp("VP8 ", (v) => (v.setUint16(26, 800, true), v.setUint16(28, 600, true))))).toEqual({ format: "WebP", width: 800, height: 600 });
    expect(imageInfo(webp("VP8L", (v) => v.setUint32(21, 799 | (599 << 14), true)))).toEqual({ format: "WebP", width: 800, height: 600 });
    expect(imageInfo(webp("VP8X", (v) => (v.setUint16(24, 799, true), v.setUint16(27, 599, true))))).toEqual({ format: "WebP", width: 800, height: 600 });
  });

  it("says nothing about a file that is no image, and stops at a broken JPEG", () => {
    expect(imageInfo(new TextEncoder().encode("<!doctype html><title>Not found</title>"))).toBeUndefined();
    expect(imageInfo(new Uint8Array(5))).toBeUndefined();
    expect(imageInfo(new Uint8Array([0xff, 0xd8, ...new Array(60).fill(0)]))).toEqual({ format: "JPEG" });
  });
});

// from HTML5 UP's Forty: main.css, shortened
const FORTY_CSS = `
  #header { background-color: #2a2f4a; }
  #banner { background-image: url("../../images/banner.jpg"); background-size: cover; }
  #banner:after { background: url(images/pattern.png); }
  .tiles article { background: #000 url('images/tile.jpg') no-repeat; }
  #menu .close { background-image: url("data:image/svg+xml;charset=utf8,%3Csvg /%3E"); }
  @media screen and (max-width: 736px) { #wrapper > #banner { background-image: url(images/banner-phone.webp); } }`;
const ELEMENT = "body > div#wrapper > section#banner";
const image = (path: string, transferSize = 196_356) => ({ url: `http://127.0.0.1:4410/${path}`, resourceType: "Image", transferSize });
const lcp = (snippet = '<section id="banner" class="major">'): LcpBreakdown => ({
  element: ELEMENT, snippet, box: { width: 412, height: 444 }, phases: [], biggest: "waiting", recipe: "lcp-image",
});

describe("cssBackgrounds", () => {
  it("lists the backgrounds of the element itself, in media queries too", () => {
    expect(cssBackgrounds(FORTY_CSS, ELEMENT)).toEqual(["../../images/banner.jpg", "images/banner-phone.webp"]);
    expect(cssBackgrounds(FORTY_CSS, "div#main > section.tiles > article")).toEqual(["images/tile.jpg"]);
    // the header is inside the banner: the banner's picture is not its own
    expect(cssBackgrounds(FORTY_CSS, ELEMENT + " > header")).toEqual([]);
  });
});

describe("lcpBackground", () => {
  it("picks the background that was downloaded", () => {
    expect(lcpBackground(lcp(), FORTY_CSS, [image("images/banner.jpg")])?.request.url).toContain("/images/banner.jpg");
    expect(lcpBackground(lcp(), FORTY_CSS, [image("images/banner-phone.webp")])?.request.url).toContain("banner-phone.webp");
    expect(lcpBackground(lcp(), FORTY_CSS, [image("images/other-banner.jpg")])).toBeUndefined();
  });

  it("sees a picture a script put there, and the one from the CSS that was downloaded for nothing", () => {
    const requests = [image("images/banner.jpg"), image("images/pic07.jpg", 126_000)];
    const found = lcpBackground(lcp('<section id="banner" style="background-image: url(&quot;images/pic07.jpg&quot;);">'), FORTY_CSS, requests);
    expect(found?.request.url).toContain("pic07.jpg");
    expect(found?.replaced?.url).toContain("banner.jpg");
  });

  it("leaves <img> to Lighthouse", () => {
    expect(lcpBackground(lcp('<img src="images/banner.jpg">'), FORTY_CSS, [image("images/banner.jpg")])).toBeUndefined();
  });
});

describe("backgroundFinding", () => {
  const box = { width: 412, height: 444 };
  it("compares the picture with the box it fills, in screen pixels", () => {
    const finding = backgroundFinding({ request: image("images/banner.jpg") }, { format: "JPEG", width: 1440, height: 900 }, box, "mobile")!;
    expect(finding).toMatchObject({ check: "lcp-background", recipe: "images" });
    expect(finding.items[0].note).toBe("1440x900 JPEG in a box of 721x777 screen pixels, 2.3 times what it can show; WebP or AVIF is smaller");
    expect(finding.impact).toBeGreaterThan(700);
  });

  it("says nothing about a WebP of the right size, or a small file", () => {
    expect(backgroundFinding({ request: image("a.webp") }, { format: "WebP", width: 800, height: 800 }, box, "mobile")).toBeUndefined();
    expect(backgroundFinding({ request: image("a.jpg", 9_000) }, { format: "JPEG", width: 1440, height: 900 }, box, "mobile")).toBeUndefined();
    expect(backgroundFinding(undefined, undefined, box, "mobile")).toBeUndefined();
  });

  it("lists a picture that was downloaded and replaced even when the new one is fine", () => {
    const finding = backgroundFinding({ request: image("a.webp", 5_000), replaced: image("b.jpg") }, { format: "WebP", width: 800, height: 800 }, box, "mobile")!;
    expect(finding.items).toHaveLength(1);
    expect(finding.items[0].note).toContain("never shown");
  });
});

describe("rankBackgroundStart", () => {
  const finding = (check: string, impact: number, savings = {}): Finding => ({ check, recipe: null, problem: "", savings, impact, items: [] });
  it("puts a missing preload for a CSS background after the fixes that win more", () => {
    const findings = [finding("lcp-discovery-insight", 400), finding("render-blocking-insight", 181)];
    rankBackgroundStart(findings, { request: image("a.webp") });
    expect(findings.map((f) => f.check)).toEqual(["render-blocking-insight", "lcp-discovery-insight"]);
    expect(findings[1].detail).toBe(BACKGROUND_PRELOAD);
  });

  it("leaves an <img>, and a check with an estimate, where they are", () => {
    const img = [finding("lcp-discovery-insight", 400)];
    rankBackgroundStart(img, undefined);
    expect(img[0].impact).toBe(400);
    const estimated = [finding("lcp-discovery-insight", 900, { LCP: 900 })];
    rankBackgroundStart(estimated, { request: image("a.webp") });
    expect(estimated[0].impact).toBe(900);
  });
});

describe("checkPageHtml", () => {
  it("reads the picture from the server and adds the finding", async () => {
    const server = createServer((req, res) => {
      if (req.url === "/images/banner.jpg") res.writeHead(200, { "content-type": "image/jpeg" }).end(jpeg(1440, 900));
      else res.writeHead(200, { "content-type": "text/html" }).end(`<style>#banner { background: url(images/banner.jpg) center / cover }</style><section id="banner">Hi</section>`);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
      const report: Report = { url, measuredAt: "", device: "mobile", lighthouseVersion: "13.6.0", score: 84, metrics: {}, lcp: lcp(), findings: [] };
      await checkPageHtml(report, url, [{ url: url + "images/banner.jpg", resourceType: "Image", transferSize: 196_356 }]);
      expect(report.findings.map((f) => f.check)).toEqual(["lcp-background"]);
    } finally {
      await new Promise<void>((done) => server.close(() => done()));
    }
  });
});
