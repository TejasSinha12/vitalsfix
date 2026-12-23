import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Report } from "../src/findings.js";
import { classesRemovedOnLoad, hiddenUntilLoad, hiddenUntilLoadFinding, pathMatches } from "../src/hiddenload.js";
import { checkPageHtml } from "../src/rendering.js";

// from HTML5 UP's Dimension: main.js and main.css, shortened
const DIMENSION_JS = `$(function() {
  // Disable animations/transitions until the page has loaded.
    $body.addClass('is-loading');
    $window.on('load', function() {
      window.setTimeout(function() {
        $body.removeClass('is-loading');
      }, 100);
    });
});`;
const DIMENSION_CSS = `
  body.is-loading *, body.is-loading *:before { animation: none !important; transition: none !important; }
  body.is-loading #bg:before { background-color: #000; opacity: 0; }
  body.is-loading #header { filter: blur(0.125rem); }
  body.is-loading #header > * { opacity: 0; }
  body.is-loading #header .content .inner { max-height: 0; padding-top: 0; opacity: 0; }
  body.is-loading #footer { opacity: 0; }
  body.is-article-visible #header { opacity: 0; }`;
const LCP = { element: "header#header > div.content > div.inner > p" };

describe("classesRemovedOnLoad", () => {
  it("finds the class taken off in a load handler, in jQuery and plain JavaScript", () => {
    expect(classesRemovedOnLoad(DIMENSION_JS)).toEqual(["is-loading"]);
    expect(classesRemovedOnLoad(`window.addEventListener("load", () => document.body.classList.remove("is-preload"))`)).toEqual(["is-preload"]);
    expect(classesRemovedOnLoad(`window.onload = function(){document.body.classList.remove("loading")}`)).toEqual(["loading"]);
  });

  it("ignores classes removed on other events", () => {
    expect(classesRemovedOnLoad(`$button.on('click', function() { $body.removeClass('is-menu-visible'); })`)).toEqual([]);
    expect(classesRemovedOnLoad(`document.addEventListener("DOMContentLoaded", () => document.body.classList.remove("no-js"))`)).toEqual([]);
  });
});

describe("hiddenUntilLoad", () => {
  it("lists what the class hides, and says the largest element is in it", () => {
    expect(hiddenUntilLoad("<body>", DIMENSION_CSS, [DIMENSION_JS], LCP)).toEqual({
      className: "is-loading", selectors: ["#header > *", "#header .content .inner", "#footer"], holdsLcp: true,
    });
  });

  it("finds a class the HTML has from the start, as in newer HTML5 UP templates", () => {
    const js = `$window.on('load', function() { window.setTimeout(function() { $body.removeClass('is-preload'); }, 100); });`;
    const css = "body.is-preload #banner .inner { opacity: 0 }";
    expect(hiddenUntilLoad('<body class="landing is-preload">', css, [js], { element: "main#main > p" })).toEqual({
      className: "is-preload", selectors: ["#banner .inner"], holdsLcp: false,
    });
    // neither in the HTML nor added by a script: it never hides anything
    expect(hiddenUntilLoad("<body>", css, [js], LCP)).toBeUndefined();
  });

  it("finds a layer the class makes solid over the first screen", () => {
    const js = `$window.on('load', function() { $body.removeClass('is-preload'); });`;
    // from HTML5 UP's Forty: the layer is 85% solid once the page has loaded
    const layer = "#banner:after { background-color: #242943; content: ''; opacity: 0.85 }";
    const solid = "body.is-preload #banner::after { opacity: 1.0 }";
    const found = hiddenUntilLoad('<body class="is-preload">', layer + solid, [js], { element: "section#banner" });
    expect(found).toEqual({ className: "is-preload", selectors: [], covered: [{ element: "#banner", layer: "#banner::after" }], holdsLcp: false });
    expect(hiddenUntilLoadFinding(found)!.items[0].note).toContain("#banner is under a solid layer (#banner::after) until then");
    // solid with or without the class, or a layer with no color: nothing is uncovered later
    expect(hiddenUntilLoad('<body class="is-preload">', layer.replace("0.85", "1") + solid, [js])).toBeUndefined();
    expect(hiddenUntilLoad('<body class="is-preload">', "#banner:after { opacity: 0.85 }" + solid, [js])).toBeUndefined();
  });

  it("says nothing when the class only stops animations", () => {
    expect(hiddenUntilLoad("<body>", "body.is-loading * { animation: none } body.is-loading p { opacity: 0.5 }", [DIMENSION_JS], LCP)).toBeUndefined();
  });

  it("ranks it high only when the largest element is hidden", () => {
    expect(hiddenUntilLoadFinding({ className: "is-loading", selectors: ["#header > *"], holdsLcp: true })).toMatchObject({
      impact: 400, detail: "the largest element is hidden too",
      items: [{ note: '#header > * is hidden while the page has the class "is-loading", which a script removes after the load event' }],
    });
    expect(hiddenUntilLoadFinding({ className: "is-loading", selectors: ["#footer"], holdsLcp: false })!.impact).toBe(150);
    expect(hiddenUntilLoadFinding(undefined)).toBeUndefined();
  });
});

describe("pathMatches", () => {
  it("follows a selector along Lighthouse's path to the element", () => {
    expect(pathMatches("#header > *", LCP.element)).toBe(true);
    expect(pathMatches("#header .content .inner", LCP.element)).toBe(true);
    expect(pathMatches("header.main .content", "header.main > div.content")).toBe(true);
    expect(pathMatches("#footer", LCP.element)).toBe(false);
    expect(pathMatches(".inner .content", LCP.element)).toBe(false);
  });
});

describe("checking a real page", () => {
  let server: Server;
  let base = "";
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === "/main.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(DIMENSION_JS);
      if (req.url === "/main.css") return res.writeHead(200, { "content-type": "text/css" }).end(DIMENSION_CSS);
      res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><link rel="stylesheet" href="main.css"><h1>Dimension</h1><script src="main.js"></script>`);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  });
  afterAll(() => server.close());

  it("reads the page's own scripts and stylesheets", async () => {
    const report: Report = { url: base, measuredAt: "", device: "mobile", lighthouseVersion: "13.6.0", score: 81, metrics: {}, findings: [] };
    await checkPageHtml(report, base);
    expect(report.findings.map((f) => f.check)).toEqual(["hidden-until-load"]);
    expect(report.findings[0].items).toHaveLength(3);
  });
});
