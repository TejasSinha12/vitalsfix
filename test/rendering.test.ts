import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { toReport, type Report } from "../src/findings.js";
import type { LighthouseResult } from "../src/lighthouse.js";
import { checkPageHtml, devServerOf, lcpInHtml, textOf } from "../src/rendering.js";
// @ts-expect-error plain JS test helper
import { serve } from "./fixtures/serve.mjs";
import { reportMarkdown } from "../src/markdown.js";
import { printReport } from "../src/report.js";

const SPA = `<!doctype html><html><head><title>App</title><script defer src="/static/js/main.82be21ed.js"></script></head>
<body><noscript>You need to enable JavaScript to run this app.</noscript><div id="root"></div></body></html>`;

describe("lcpInHtml", () => {
  it("finds an image by its file path", () => {
    const lcp = { snippet: '<img class="hero" src="/hero.png" alt="Hero" loading="lazy">', text: "Hero" };
    expect(lcpInHtml('<body><img class="hero" src="/hero.png"></body>', lcp)).toBe(true);
    expect(lcpInHtml(SPA, lcp)).toBe(false);
  });

  it("matches an absolute image address against a relative one in the HTML", () => {
    const lcp = { snippet: '<img src="http://127.0.0.1:4173/static/media/home-main.541f8179.svg" class="img-fluid">' };
    expect(lcpInHtml('<img src="./static/media/home-main.541f8179.svg">', lcp)).toBe(true);
  });

  it("finds text by its first words, ignoring tags, entities and spacing", () => {
    const lcp = { snippet: "<h1 class=\"title\">", text: "Fast sites & happy users, every single day" };
    expect(lcpInHtml("<h1 class=title>Fast <em>sites</em> &amp; happy\n  users, every single day</h1>", lcp)).toBe(true);
    expect(lcpInHtml(SPA, lcp)).toBe(false);
  });

  it("finds text next to a tag, as Lighthouse reads it (a real SvelteKit README home page)", () => {
    const lcp = { snippet: "<li>", text: "⚡️ Super fast static site generation with hydration. Every route is compiled dow…" };
    const html = "<ul><li>⚡️ <strong>Super fast static site generation with hydration</strong>. Every route is compiled down to static HTML</li></ul>";
    expect(lcpInHtml(html, lcp)).toBe(true);
    expect(lcpInHtml(SPA, lcp)).toBe(false);
  });

  it("finds an image whose address Lighthouse shortened with an ellipsis", () => {
    const lcp = { snippet: '<img src="http://127.0.0.1:4301/_app/immutable/assets/jefferson-santos-fCEJGBzAkrU-u…" alt="" fetchpriority="high">' };
    const html = '<picture><source srcset="/_app/immutable/assets/jefferson-santos-fCEJGBzAkrU-unsplash.Bx.avif 672w"><img src="/_app/immutable/assets/jefferson-santos-fCEJGBzAkrU-unsplash.D4cBBBos.jpg" alt=""></picture>';
    expect(lcpInHtml(html, lcp)).toBe(true);
    expect(lcpInHtml(SPA, lcp)).toBe(false);
  });

  it("ignores text that only appears inside a script, like a JSON blob for hydration", () => {
    const lcp = { snippet: "<h1>", text: "Welcome to my portfolio site" };
    expect(lcpInHtml(`${SPA}<script>window.__DATA__={"title":"Welcome to my portfolio site"}</script>`, lcp)).toBe(false);
  });

  // Start Bootstrap's Landing Page, as measured: the header's visible text skips the form's hidden labels
  it("looks up the first line of a block's text on its own", () => {
    const lcp = { snippet: '<header class="masthead">', text: "Generate more leads with a professional landing page!\nSubmit" };
    const html = '<header class="masthead"><h1 class="mb-5">Generate more leads with a professional landing page!</h1>' +
      '<form><input placeholder="Email Address"><div class="invalid-feedback">An email is required.</div>' +
      '<button class="btn" type="submit">Submit</button></form></header>';
    expect(lcpInHtml(html, lcp)).toBe(true);
    expect(lcpInHtml(SPA, lcp)).toBe(false);
    // a short first line is skipped for the next long one
    expect(lcpInHtml("<p>Hi</p><p>Welcome to the shop</p>", { text: "Hi\nWelcome to the shop" })).toBe(true);
  });

  // Start Bootstrap's New Age, as measured: an empty phone frame, labelled with its selector
  it("says nothing when the element's label is its selector", () => {
    const text = "div.col-lg-6 > div.masthead-device-mockup > div.device-wrapper > div.device";
    expect(lcpInHtml('<div class="device" data-device="iPhoneX"></div>', { snippet: '<div class="device">', text })).toBeUndefined();
    expect(lcpInHtml(SPA, { text: "body#page-top > header.masthead" })).toBeUndefined();
  });

  it("says nothing when there is nothing to look for", () => {
    expect(lcpInHtml(SPA, { snippet: '<div class="hero-bg">' })).toBeUndefined();
    expect(lcpInHtml(SPA, { snippet: "<p>", text: "Hi" })).toBeUndefined();
    expect(lcpInHtml(SPA, { snippet: '<img src="data:image/png;base64,AAAA">', text: "" })).toBeUndefined();
  });

  it("decodes numeric entities", () => {
    expect(textOf("caf&#233; &#x2014; menu")).toBe("café — menu");
  });
});

describe("the audit output", () => {
  afterEach(() => vi.restoreAllMocks());
  const lhr = JSON.parse(readFileSync(new URL("./fixtures/slow-site.lhr.json", import.meta.url), "utf8")) as LighthouseResult;

  it("keeps the LCP element's label from Lighthouse", () => {
    expect(toReport(lhr).lcp?.text).toBe("Hero");
  });

  it("points a slow client-rendered page at the client-rendering recipe", () => {
    const report: Report = toReport(lhr);
    report.lcp!.inHtml = false;
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    printReport(report);
    const text = log.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(text).toContain("not in the HTML the server sends");
    expect(text).toContain("vitalsfix recipe client-rendering");
    expect(text).toContain("measure with --throttled to see it");
    expect(reportMarkdown(report)).toContain("JavaScript draws this page. First paint and LCP are calculated here");
    expect(reportMarkdown({ ...report, throttled: true })).not.toContain("calculated here");
    // the slow site's LCP time is mostly "drawing": for a client-rendered element that is the app's JavaScript
    expect(text).toContain("mostly drawing (Element render delay): vitalsfix recipe client-rendering");
    expect(text.match(/recipe client-rendering/g)).toHaveLength(1);
  });

  it("keeps the CSS hint for drawing delays when the element is in the HTML", () => {
    const report: Report = toReport(lhr);
    report.lcp!.inHtml = true;
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    printReport(report);
    const text = log.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(text).not.toContain("client-rendering");
    expect(text).not.toContain("--throttled");
    expect(text).toContain("vitalsfix recipe render-blocking");
  });
});

// the slow site preloads fonts, so checkPageHtml also loads it in Chrome to see which are used: well past 5 s on CI
// the slow site preloads fonts, so the first test opens Chrome: over 30 s on a busy CI runner
describe("checkPageHtml against a real server", { timeout: 120_000 }, () => {
  let server: Server;
  let base: string;
  beforeAll(async () => {
    server = await serve(0);
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(() => new Promise<void>((done) => server.close(() => done())));

  const reportWith = (lcp: Partial<NonNullable<Report["lcp"]>>) =>
    ({ findings: [], lcp: { phases: [], biggest: "drawing", recipe: "render-blocking", ...lcp } }) as unknown as Report;

  it("finds the slow site's hero image in its HTML", async () => {
    const report = reportWith({ snippet: '<img class="hero" src="/hero.png" alt="Hero" loading="lazy">', text: "Hero" });
    await checkPageHtml(report, base + "/");
    expect(report.lcp!.inHtml).toBe(true);
  });

  it("sees that a headline drawn by a script is not in the HTML", async () => {
    const report = reportWith({ snippet: "<h1>", text: "This headline is drawn by JavaScript after the page loads" });
    await checkPageHtml(report, base + "/app.html");
    expect(report.lcp!.inHtml).toBe(false);
  });

  it("doesn't judge the LCP element by a dev server's HTML, which the build doesn't share", async () => {
    // a real VitePress dev page: an empty <div id="app">, while `vitepress build` puts the heading in the HTML
    const devPage = readFileSync(new URL("./fixtures/dev-servers/vitepress-dev.html", import.meta.url), "utf8");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(devPage, { headers: { "content-type": "text/html" } }));
    const report = reportWith({ snippet: '<h1 id="getting-started" tabindex="-1">', text: "Getting started with the demo site" });
    await checkPageHtml(report, "http://localhost:5173/guide");
    expect(report.devServer).toMatch(/^VitePress/);
    expect(report.lcp!.inHtml).toBeUndefined();
    vi.restoreAllMocks();
  });

  it("doesn't call the slow test site a dev server", async () => {
    const report = reportWith({});
    await checkPageHtml(report, base + "/");
    expect(report.devServer).toBeUndefined();
  });

  it("leaves the report alone when the page can't be fetched", async () => {
    const report = reportWith({ snippet: "<h1>", text: "This headline is drawn by JavaScript after the page loads" });
    await checkPageHtml(report, "http://127.0.0.1:9/");
    expect(report.lcp!.inHtml).toBeUndefined();
  });
});

describe("devServerOf", () => {
  it("knows the dev servers people measure by mistake", () => {
    expect(devServerOf('<script type="module" src="/@vite/client"></script>')).toMatch(/^Vite/);
    expect(devServerOf('<script type="module" src="/_nuxt/@vite/client"></script>')).toMatch(/^Nuxt/);
    expect(devServerOf('<script id="__NEXT_DATA__" type="application/json">{"props":{},"page":"/","buildId":"development"}</script>')).toMatch(/^Next\.js/);
    expect(devServerOf('<script src="/_next/static/chunks/webpack.js" defer=""></script>')).toMatch(/^Next\.js/);
    expect(devServerOf('<script defer src="/static/js/bundle.js"></script>')).toMatch(/^Create React App/);
    expect(devServerOf('<script src="/.11ty/reload-client.js" type="module"></script>')).toMatch(/^Eleventy/);
    expect(devServerOf('<script src="/livereload.js?mindelay=10&amp;v=2&amp;port=1313&amp;path=livereload"></script>')).toMatch(/^Hugo dev server/);
    expect(devServerOf('<script src="http://localhost:35729/livereload.js?snipver=1"></script>')).toMatch(/^live-reload server/);
  });

  // real pages saved from each framework's starter: next dev / next start (Next.js 16.5, Turbopack),
  // react-router dev / react-router-serve (React Router 8.5, Vite 8), gatsby develop / gatsby build (Gatsby 5.14),
  // astro dev / astro preview (Astro 7.4), nuxt dev / nuxt build (Nuxt 4.7), vite dev / vite preview (SvelteKit 3.2),
  // docusaurus start / docusaurus build (Docusaurus 3.10)
  const page = (name: string) => readFileSync(new URL(`./fixtures/dev-servers/${name}.html`, import.meta.url), "utf8");

  it("knows real dev server pages from Next.js, React Router and Gatsby", () => {
    expect(devServerOf(page("next-dev"))).toMatch(/^Next\.js/);
    expect(devServerOf(page("react-router-dev"))).toMatch(/^React Router/);
    expect(devServerOf(page("gatsby-dev"))).toMatch(/^Gatsby/);
  });

  it("knows real dev server pages from Astro 7, Nuxt 4 and SvelteKit 3 (all on Vite) by name", () => {
    expect(devServerOf(page("astro-dev"))).toMatch(/^Astro/);
    expect(devServerOf(page("nuxt-dev"))).toMatch(/^Nuxt/);
    // no /@vite/client tag at all: this one slipped past the warning before
    expect(devServerOf(page("sveltekit-dev"))).toMatch(/^SvelteKit/);
  });

  it("knows zola serve, in its newer and older form", () => {
    expect(devServerOf('<script>window.LiveReloadOptions={host:window.location.hostname,port:1024,mindelay:10};</script><script src="/livereload.js"></script></body>')).toBe("Zola dev server (zola serve)");
    expect(devServerOf('<script src="/livereload.js?port=1024&amp;mindelay=10"></script></body>')).toBe("Zola dev server (zola serve)");
  });

  it("knows a real jekyll serve --livereload page by name, on any port, and not its build", () => {
    // jekyll new, then jekyll serve --livereload --livereload-port 35800 and JEKYLL_ENV=production jekyll build (Jekyll 4.4.1, minima 2.5.2)
    expect(devServerOf(page("jekyll-dev"))).toBe("Jekyll dev server (jekyll serve --livereload)");
    expect(devServerOf(page("jekyll-production"))).toBeUndefined();
  });

  it("knows plain jekyll serve by its WEBrick Server header, which leaves no mark in the HTML", () => {
    // jekyll serve without --livereload sends the built page unchanged, from WEBrick
    expect(devServerOf(page("jekyll-production"), "WEBrick/1.9.2 (Ruby/4.0.10/2026-11-19)")).toBe("WEBrick server (jekyll serve)");
    expect(devServerOf(page("jekyll-dev"), "WEBrick/1.9.2 (Ruby/4.0.10/2026-11-19)")).toMatch(/^Jekyll dev server/);
    expect(devServerOf(page("jekyll-production"), "nginx/1.27.0")).toBeUndefined();
  });

  it("knows Django's and Flask's development servers by their Server header", () => {
    // headers of manage.py runserver, mkdocs serve --no-livereload and flask run
    expect(devServerOf("<h1>Hi</h1>", "WSGIServer/0.2 CPython/3.13.9")).toMatch(/^Python development server/);
    expect(devServerOf("<h1>Hi</h1>", "Werkzeug/3.1.9 Python/3.13.9")).toMatch(/^Flask/);
    // the page's own live-reload script names the tool, so it wins
    expect(devServerOf(page("mkdocs-dev"), "WSGIServer/0.2 CPython/3.13.9")).toMatch(/^MkDocs/);
    expect(devServerOf("<h1>Hi</h1>", "gunicorn")).toBeUndefined();
  });

  it("knows a real hugo server page by name, on any port, and not its minified build", () => {
    // hugo server --port 1314 and hugo --gc --minify of the same site (Hugo 0.171, `hugo new theme` layouts)
    expect(devServerOf(page("hugo-dev"))).toBe("Hugo dev server (hugo server)");
    expect(devServerOf(page("hugo-production"))).toBeUndefined();
  });

  it("knows ng serve, with and without server rendering", () => {
    // from `ng new` and `ng new --ssr` (Angular 22.3), shortened
    const head = '<head>\n  <script type="module" src="/@vite/client"></script>\n\n  <base href="/"><link rel="stylesheet" href="styles.css"></head>';
    for (const app of ["<app-root></app-root>", '<app-root ng-version="22.3.4" ng-server-context="ssg"><h1>Hello</h1></app-root>']) {
      expect(devServerOf(`<html>${head}\n<body>\n  ${app}\n<script src="main.js" type="module"></script></body></html>`)).toBe("Angular dev server (ng serve)");
      expect(devServerOf(`<html><head></head><body>${app}<script src="main-XIJRH37K.js" type="module"></script></body></html>`)).toBeUndefined();
    }
  });

  it("knows TanStack Start's dev server, whose pages have no Vite client tag", () => {
    // from `tanstack create` (1.170), shortened
    const page = (entry: string) => `<html lang="en"><head><link rel="modulepreload" href="${entry}" fetchPriority="low"/></head><body><script>self.$_TSR={}</script></body></html>`;
    expect(devServerOf(page("/@id/virtual:tanstack-start-dev-client-entry"))).toBe("TanStack Start dev server (vite dev)");
    expect(devServerOf(page("/assets/index-CfYo5bP_.js"))).toBeUndefined();
  });

  it("knows docsify serve by its live-reload script", () => {
    // from docsify-cli 5.0
    const page = '<script src="//cdn.jsdelivr.net/npm/docsify@5/dist/docsify.min.js"></script>';
    expect(devServerOf(`${page}<script src="//localhost:35729/livereload.js?snipver=1" async="" defer=""></script></body>`)).toBe("Docsify dev server (docsify serve)");
    expect(devServerOf(`${page}</body>`)).toBeUndefined();
  });

  it("knows quarto preview by the reload client it adds", () => {
    const script = '<script type="text/javascript" src="quarto-preview.js"></script>';
    expect(devServerOf(`<html><body>Hi</body></html>\n${script}`)).toBe("Quarto dev server (quarto preview)");
    expect(devServerOf('<html><head><meta name="generator" content="quarto-1.11.10"></head></html>')).toBeUndefined();
  });

  it("knows mdbook serve by the script its template adds", () => {
    // from mdBook's own index.hbs, with the address src/cmd/serve.rs puts in
    const script = `<script>\n const wsProtocol = location.protocol === 'https:' ? 'wss:' : 'ws:';\n const wsAddress = wsProtocol + "//" + location.host + "/" + "__livereload";\n const socket = new WebSocket(wsAddress);\n</script>`;
    expect(devServerOf(`<html><body>Hi${script}</body></html>`)).toBe("mdBook dev server (mdbook serve)");
    expect(devServerOf("<html><body><!-- Book generated using mdBook -->Hi</body></html>")).toBeUndefined();
  });

  it("knows a real sphinx-autobuild page, and not the same page built", () => {
    // sphinx-quickstart (Sphinx 9.2.0), served by sphinx-autobuild 2025.08.25 and built
    expect(devServerOf(page("sphinx-dev"), "uvicorn")).toBe("Sphinx dev server (sphinx-autobuild)");
    expect(devServerOf(page("sphinx-production"))).toBeUndefined();
  });

  it("knows real mkdocs serve and zensical serve pages by name, and not their builds", () => {
    // mkdocs new (MkDocs 1.6.1) and zensical new (Zensical 0.1.3), served and built
    expect(devServerOf(page("mkdocs-dev"))).toBe("MkDocs dev server (mkdocs serve)");
    expect(devServerOf(page("zensical-dev"))).toBe("Zensical dev server (zensical serve)");
    expect(devServerOf(page("mkdocs-production"))).toBeUndefined();
    expect(devServerOf(page("zensical-production"))).toBeUndefined();
  });

  it("knows a real Docusaurus dev server page, which has no live-reload tag in its HTML", () => {
    expect(devServerOf(page("docusaurus-dev"))).toMatch(/^Docusaurus/);
  });

  it("knows real VitePress 1.6 and 2.0 alpha dev server pages by name", () => {
    expect(devServerOf(page("vitepress-dev"))).toBe("VitePress dev server (vitepress dev)");
    expect(devServerOf(page("vitepress2-dev"))).toBe("VitePress dev server (vitepress dev)");
  });

  it("leaves the same starters' production builds alone", () => {
    for (const name of ["vitepress-production", "next-production", "react-router-production", "gatsby-production", "astro-production", "nuxt-production", "sveltekit-production", "docusaurus-production"]) expect(devServerOf(page(name)), name).toBeUndefined();
  });

  it("leaves production builds alone", () => {
    expect(devServerOf('<script type="module" src="/assets/index-4f2a9c.js"></script>')).toBeUndefined();
    expect(devServerOf('<script src="/_next/static/chunks/webpack-59c5c889f52620d6.js" defer=""></script>{"buildId":"kP3x"}')).toBeUndefined();
    expect(devServerOf('<script defer src="/static/js/main.8e2b1c.js"></script>')).toBeUndefined();
    expect(devServerOf("<p>Our blog post about @vite/client and webpack.js</p>")).toBeUndefined();
  });
});
