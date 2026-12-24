import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { findPictures, needsPictureCheck, offscreenFinding, type Picture } from "../src/offscreen.js";
import type { PageRequest } from "../src/prefetch.js";

const at = (file: string) => `http://127.0.0.1:5300/assets/img/${file}`;
const picture = (file: string, top: number, more: Partial<Picture> = {}): Picture => ({ url: at(file), kind: "img", top, late: false, element: "img.img-fluid", ...more });
const request = (file: string, transferSize: number, priority = "Medium"): PageRequest => ({ url: at(file), resourceType: "Image", transferSize, priority });

// Start Bootstrap's Grayscale on a phone
const PICTURES = [
  picture("bg-masthead.jpg", 0, { kind: "background", element: "header.masthead" }),
  picture("ipad.png", 1111),
  picture("bg-masthead.jpg", 1374),
  picture("demo-image-01.jpg", 1860),
  picture("demo-image-02.jpg", 2363),
  picture("bg-signup.jpg", 2999, { kind: "background", element: "section#signup" }),
];
const REQUESTS = [
  request("ipad.png", 236_210), request("bg-masthead.jpg", 218_359), request("demo-image-01.jpg", 16_821),
  request("demo-image-02.jpg", 105_398), request("bg-signup.jpg", 535_498, "Low"),
];

describe("offscreenFinding", () => {
  it("lists what is below the first screen, and not the hero's file used again further down", () => {
    const finding = offscreenFinding(PICTURES, REQUESTS, "mobile")!;
    expect(finding).toMatchObject({ check: "offscreen-images", recipe: "images", detail: "4 pictures, 873 KB" });
    expect(finding.items.map((i) => i.url)).toEqual(["bg-signup.jpg", "ipad.png", "demo-image-02.jpg", "demo-image-01.jpg"].map(at));
    expect(finding.items[0].note).toBe('2176 px below the first screen, a CSS background of section#signup: loading="lazy" needs an <img>');
    expect(finding.items[1].note).toBe('288 px below the first screen: add loading="lazy"');
  });

  it("counts a picture that shares the connection for more than one that waits its turn", () => {
    const one = (priority: string) => offscreenFinding([picture("a.jpg", 2000)], [request("a.jpg", 200_000, priority)], "mobile")!.impact;
    expect(one("Medium")).toBe(488);
    expect(one("Low")).toBe(98);
  });

  it("leaves out pictures that already load late, small ones, and files that weren't downloaded", () => {
    expect(offscreenFinding(PICTURES.map((p) => ({ ...p, late: true })), REQUESTS, "mobile")).toBeUndefined();
    expect(offscreenFinding(PICTURES, REQUESTS.map((r) => ({ ...r, transferSize: 9_000 })), "mobile")).toBeUndefined();
    expect(offscreenFinding(PICTURES, [], "mobile")).toBeUndefined();
  });

  it("uses the taller first screen of a desktop", () => {
    expect(offscreenFinding([picture("a.jpg", 900)], [request("a.jpg", 200_000)], "desktop")).toBeUndefined();
  });
});

describe("needsPictureCheck", () => {
  it("skips the extra load when the largest element's picture is all there is", () => {
    expect(needsPictureCheck(REQUESTS, at("bg-masthead.jpg"))).toBe(true);
    expect(needsPictureCheck([request("bg-masthead.jpg", 218_359)], at("bg-masthead.jpg"))).toBe(false);
  });
});

describe("findPictures", () => {
  it("finds images and backgrounds with their place on the page, and which load late", async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>';
    const page = `<!doctype html><meta name="viewport" content="width=device-width">
      <style>body{margin:0} img{display:block} #hero{height:1000px;background:url(/hero.svg)} #end::before{content:"";display:block;height:50px;background:url(/end.svg)} .gone{display:none}</style>
      <div id="hero"></div><img src="/a.svg" width="100" height="100"><img src="/b.svg" loading="lazy" width="100" height="100">
      <img class="lazyload" src="/c.svg" data-src="/c.svg" width="100" height="100"><div id="end"></div><img class="gone" src="/d.svg">`;
    const server = createServer((req, res) => {
      const image = req.url?.endsWith(".svg");
      res.writeHead(200, { "content-type": image ? "image/svg+xml" : "text/html" }).end(image ? svg : page);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
      const found = await findPictures(url);
      expect(found.map((p) => [p.url.slice(url.length), p.kind, p.top, p.late])).toEqual([
        ["hero.svg", "background", 0, false],
        ["a.svg", "img", 1000, false],
        ["b.svg", "img", 1100, true],
        ["c.svg", "img", 1200, true],
        ["end.svg", "background", 1300, false],
      ]);
    } finally {
      await new Promise<void>((done) => server.close(() => done()));
    }
  }, 60_000);
});
