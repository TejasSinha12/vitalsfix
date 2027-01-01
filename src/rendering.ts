import type { PageOptions } from "./lighthouse.js";
import type { LcpBreakdown, Report } from "./findings.js";
import { fallbackNote, fontNameFinding, fontNameProblems, markImports, pageStyles } from "./fontnames.js";
import { hiddenUntilLoad, hiddenUntilLoadFinding, ownScripts } from "./hiddenload.js";
import { iconItalicFinding, iconItalicProblem } from "./italic.js";
import { addMisplaced, hydrationFinding, strippedComments } from "./hydration.js";
import { heavyHtmlFinding, markHeavySheets } from "./heavyhtml.js";
import { bigIconFinding } from "./siteicon.js";
import { searchIndexFinding } from "./docsify.js";
import { missingFiles } from "./missing.js";
import { prefetchFinding, prefetchLinks, type PageRequest } from "./prefetch.js";
import { hidingFonts, hidingFontsFinding, rankFontChain } from "./fontdisplay.js";
import { fontCharactersFinding } from "./fontchars.js";
import { checkFontHinting, downloadOwnFonts } from "./hinting.js";
import { addMislabelledFonts, mislabelledFonts } from "./fontformat.js";
import { backgroundFinding, downloadImageInfo, lcpBackground, rankBackgroundStart } from "./background.js";
import { findPictures, lazyAhead, needsPictureCheck, offscreenFinding } from "./offscreen.js";
import { hiddenPictureFinding } from "./hiddenpictures.js";
import { findEmbeds, mayHaveEmbeds, offscreenEmbedFinding } from "./embeds.js";
import { findVideos, needsVideoCheck, offscreenVideoFinding } from "./offscreenvideo.js";
import { markScrollDriven, scrollDrivenAnimations } from "./scrollanim.js";
import { addShiftCauses, findShiftCauses, needsTrace } from "./shifts.js";
import { inspectPreloads, preloadLinks, unusedPreloadFinding, unusedPreloads } from "./preload.js";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Plain text of an HTML document in lower case, for looking words up in it. */
export function textOf(html: string): string {
  return visibleText(html).toLowerCase();
}

/** Plain text of an HTML document, roughly: no tags, scripts or styles, entities decoded, whitespace squashed. */
export function visibleText(html: string): string {
  return html
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] === "#") {
        const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
      }
      return ENTITIES[name.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, " ");
}

/**
 * The path part of an image address in an LCP snippet, e.g. "/static/media/hero.4f2a.png". Lighthouse shortens long
 * addresses with "…" ("/_app/immutable/assets/jefferson-santos-fCEJGBzAkrU-u…"): then only the part before it is
 * returned, which is still found in the HTML.
 */
function imagePath(snippet: string): string | undefined {
  const src = /\ssrc="([^"]+)"/.exec(snippet)?.[1]?.split("…")[0];
  if (!src || src.startsWith("data:")) return undefined;
  try {
    return new URL(src, "http://x").pathname;
  } catch {
    return undefined;
  }
}

/**
 * Whether the LCP element is already in the HTML the server sends, or only appears after JavaScript runs (a
 * client-rendered app). An image is looked up by its file path, text by its first words. Returns undefined when the
 * element gives nothing to look for (a background image, an image with no src, very short text).
 */
/**
 * A CSS selector path like "div.col-lg-6 > div.device-wrapper > div.device": what Lighthouse gives as the element's
 * label when it has no text (Start Bootstrap's New Age, whose LCP element is an empty phone frame).
 */
const SELECTOR = /^[a-z][\w-]*(?:[.#][\w-]+)*(?:\s*>\s*[a-z][\w-]*(?:[.#:][\w()-]+)*)+$/i;

export function lcpInHtml(html: string, lcp: Pick<LcpBreakdown, "snippet" | "text">): boolean | undefined {
  const path = lcp.snippet && /^<img\b/i.test(lcp.snippet) ? imagePath(lcp.snippet) : undefined;
  if (path) {
    const file = path.split("/").pop()!;
    return html.includes(path) || (file.length > 4 && html.includes(file));
  }
  if (!lcp.text || SELECTOR.test(lcp.text.trim())) return undefined;
  // Lighthouse puts each block of the element's text on its own line, and only the visible text: on Start
  // Bootstrap's Landing Page the header reads "Generate more leads…!\nSubmit", with the form's hidden labels between
  // the two in the HTML. The first line long enough is looked up on its own.
  const lines = lcp.text.replace(/…$/, "").split("\n").map((l) => l.replace(/\s+/g, " ").trim().toLowerCase());
  const words = lines.find((l) => l.length >= 8);
  if (!words) return undefined;
  // compared without spaces: a tag turns "<strong>hydration</strong>." into "hydration ." in textOf, while
  // Lighthouse reads "hydration."; VitePress adds a zero-width space after headings
  const squash = (text: string) => text.replace(/[\s\u200b]+/g, "");
  return squash(textOf(html)).includes(squash(words).slice(0, 50));
}

/**
 * Download the page's HTML the way a browser first gets it, before any JavaScript runs. Returns undefined if the
 * server doesn't answer with HTML in time; the check is a hint, so it never fails the audit.
 */
export async function fetchHtml(url: string, timeoutMs = 10_000): Promise<string | undefined> {
  return (await fetchPage(url, timeoutMs))?.html;
}

/** The page's HTML and the server's name from its Server header (e.g. "WEBrick/1.9.2 (Ruby/4.0.10/2026-11-19)"). */
export async function fetchPage(url: string, timeoutMs = 10_000): Promise<{ html: string; server?: string } | undefined> {
  try {
    const res = await fetch(url, { headers: { accept: "text/html" }, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return undefined;
    return { html: await res.text(), server: res.headers.get("server") ?? undefined };
  } catch {
    return undefined;
  }
}

/**
 * Signs that the HTML comes from a development server: its live-reload or hot-update client, or a dev-only bundle
 * name. Dev servers skip minifying, bundling and caching on purpose, so their numbers say nothing about the real site.
 */
const DEV_SERVERS: [pattern: RegExp, name: string][] = [
  // React Router 7+ dev pages import the HMR runtime as a Vite module and have no /@vite/client tag
  [/virtual:react-router\/inject-hmr-runtime/, "React Router dev server (react-router dev)"],
  // TanStack Start's dev pages have no /@vite/client tag either, only its own entry
  [/\/@id\/virtual:tanstack-start-dev-client-entry/, "TanStack Start dev server (vite dev)"],
  // Astro, Nuxt and SvelteKit run on Vite too, but are named so the advice ("astro dev") matches the project
  [/__astro_dev_toolbar__|\/@id\/astro\/runtime\/client\/dev-toolbar\//, "Astro dev server (astro dev)"],
  [/["']\/_nuxt\/@vite\/client["']/, "Nuxt dev server (nuxt dev)"],
  // SvelteKit dev pages start the app from an inline script, with no /@vite/client tag in the HTML
  [/__sveltekit_dev\s*=|\/@sveltejs\/kit\/src\/runtime\/client\/entry\.js/, "SvelteKit dev server (vite dev)"],
  // VitePress dev pages are an empty <div id="app"> filled by its client entry (1.6 and 2.0 alpha alike)
  [/\/vitepress\/dist\/client\/app\/index\.js["']/, "VitePress dev server (vitepress dev)"],
  // ng serve runs on Vite, with the unhashed main.js of a development build at the end of the page
  [/\/@vite\/client["'][\s\S]*<script src="main\.js" type="module">/, "Angular dev server (ng serve)"],
  [/["'/]@vite\/client["']|["']\/@id\/__x00__/, "Vite dev server (npm run dev)"],
  // webpack (pages router, older Next.js) and Turbopack (next dev's default since Next.js 16)
  [/"buildId":"development"|\/_next\/static\/chunks\/(webpack\.js["']|[^"']*(next-devtools|hmr-client))/, "Next.js dev server (next dev)"],
  [/<meta name="note" content="environment=development"|\/socket\.io\/socket\.io\.js["']/, "Gatsby dev server (gatsby develop)"],
  // Docusaurus's dev pages load unhashed bundles from the root; its builds load /assets/js/runtime~main.<hash>.js
  [/["']\/runtime~main\.js["']/, "Docusaurus dev server (docusaurus start)"],
  [/\/static\/js\/bundle\.js["']/, "Create React App dev server (npm start)"],
  [/webpack-dev-server/, "webpack dev server"],
  [/\/\.11ty\/reload-client\.js/, "Eleventy dev server (--serve)"],
  // hugo server's tag: /livereload.js?mindelay=10&v=2&port=1313&path=livereload (any port)
  [/\/livereload\.js\?mindelay=\d+&(amp;)?v=\d+&(amp;)?port=\d+&(amp;)?path=livereload/, "Hugo dev server (hugo server)"],
  // zola serve's tag, before </body>: LiveReloadOptions and a plain address now, ?port=1024&mindelay=10 in 0.19 (from its source)
  [/window\.LiveReloadOptions=\{host:window\.location\.hostname,port:\d+,mindelay:10\};<\/script><script src="\/livereload\.js">|\/livereload\.js\?port=\d+&(amp;)?mindelay=10["']/, "Zola dev server (zola serve)"],
  // jekyll serve --livereload writes its tag from an inline script: (location.host || 'localhost').split(':')[0] +
  // ':35729/livereload.js?snipver=1&amp;port=35729' (any port)
  [/split\(':'\)\[0\]\s*\+\s*':\d+\/livereload\.js\?snipver=1/, "Jekyll dev server (jekyll serve --livereload)"],
  // mkdocs serve adds a script that asks /livereload/<build>/<request> whether the site was built again
  [/var livereload = function\(epoch, requestId\)/, "MkDocs dev server (mkdocs serve)"],
  // zensical serve writes its WebSocket client after </html>
  [/<\/html>\s*<script type="module">[^<]*"Waiting for connection"[^<]*new WebSocket\(/, "Zensical dev server (zensical serve)"],
  // sphinx-autobuild adds a script after the page that reloads it: new WebSocket("ws://127.0.0.1:8000/websocket-reload")
  [/new WebSocket\("ws:\/\/[^"]*\/websocket-reload"\)/, "Sphinx dev server (sphinx-autobuild)"],
  // mdbook serve adds a script whose address is put together from location.host + "/" + "__livereload"
  [/location\.host \+ "\/" \+ "__livereload"/, "mdBook dev server (mdbook serve)"],
  // quarto preview adds its reload client after the page
  [/<script[^>]*\ssrc="quarto-preview\.js"/, "Quarto dev server (quarto preview)"],
  // docsify serve (docsify-cli) puts the general live-reload script into a Docsify page
  [/docsify[\s\S]*\/livereload\.js\?snipver=1"/, "Docsify dev server (docsify serve)"],
  [/\/livereload\.js\?/, "live-reload server (livereload.js)"],
];

/**
 * Servers made for development, known by their Server header, because they add nothing to the HTML. All of them send
 * files uncompressed (checked on Jekyll 4.4, MkDocs 1.6.1 with --no-livereload, Django's runserver and `flask run`).
 */
const DEV_SERVER_HEADERS: [pattern: RegExp, name: string][] = [
  [/^WEBrick\b/i, "WEBrick server (jekyll serve)"],
  [/^WSGIServer\//i, "Python development server (Django's runserver or mkdocs serve)"],
  [/^Werkzeug\//i, "Flask development server (flask run)"],
];

/**
 * Which dev server sent this HTML, or undefined if it looks like a production build. `server` is the response's
 * Server header: plain `jekyll serve` (without --livereload) adds nothing to the HTML, but runs on Ruby's WEBrick,
 * which sends every file uncompressed and with `Cache-Control: no-store` (checked on Jekyll 4.4).
 */
export function devServerOf(html: string, server?: string): string | undefined {
  const found = DEV_SERVERS.find(([pattern]) => pattern.test(html))?.[1];
  if (found) return found;
  return DEV_SERVER_HEADERS.find(([pattern]) => server && pattern.test(server))?.[1];
}

/**
 * Fetch the page's HTML once and record what it shows: whether the LCP element is in it (see lcpInHtml), whether a
 * dev server sent it, whether a font name in its CSS misses its @font-face (see fontNameProblems), whether icon tags
 * pull in an italic font (see iconItalicProblem), whether the site's own fonts carry hinting (see woff2Hinting), have
 * far more characters than the page uses (see fontCharactersFinding), hide their text while they load (see hidingFonts) or
 * are another format named .woff2 (see mislabelledFonts), whether the picture behind the largest element is a CSS
 * background too heavy for the screen (see backgroundFinding), whether text that jumps when web fonts arrive has sized
 * fallbacks (see fallbackNote), which animations run on a scroll timeline (see markScrollDriven), and which of its
 * prefetch links were downloaded while the page loaded (see prefetchFinding; needs the measured requests).
 * The page is loaded once more in Chrome when it jumps for a reason Lighthouse can't see, to find what scripts
 * changed right before it moved (see needsTrace), and when the HTML preloads files, to see which preloads it used
 * (see unusedPreloads). A page with heavy pictures is also loaded once more to see which of them are below the first
 * screen (see offscreenFinding) or hidden (see hiddenPictureFinding), and so is one with videos (see offscreenVideoFinding).
 */
export async function checkPageHtml(report: Report, url: string, requests: PageRequest[] = [], options: PageOptions = {}): Promise<void> {
  const page = await fetchPage(url);
  if (page === undefined) return;
  const { html } = page;
  const dev = devServerOf(html, page.server);
  if (dev) report.devServer = dev;
  const missing = missingFiles(requests, url);
  if (missing.length) report.missing = missing;
  const { css, imports, sheets } = await pageStyles(html, url);
  markHeavySheets(report.findings, sheets);
  markImports(report.findings.find((f) => f.check === "network-dependency-tree-insight")?.items ?? [], imports);
  const fonts = await downloadOwnFonts(requests, url);
  const hiding = hidingFonts(css, requests);
  rankFontChain(report.findings, css, hiding);
  report.findings.sort((a, b) => b.impact - a.impact);
  const background = lcpBackground(report.lcp, css, requests);
  rankBackgroundStart(report.findings, background);
  const found = [
    fontNameFinding(fontNameProblems(css, html)),
    prefetchFinding(prefetchLinks(html, url), requests),
    searchIndexFinding(html, requests, url),
    bigIconFinding(html, url, requests, report.device),
    dev ? undefined : heavyHtmlFinding(html, url, report.device, requests.find((r) => r.url === (report.url || url).replace(/#.*$/, ""))?.transferSize),
    iconItalicFinding(iconItalicProblem(html, css), requests),
    checkFontHinting(fonts),
    fontCharactersFinding(fonts, visibleText(html), report.device, hiding.map((f) => f.request.url)),
    // Lighthouse has the same check, but on a quick server it sees no wait and stays silent
    report.findings.some((f) => f.check === "font-display-insight") ? undefined : hidingFontsFinding(hiding, report.lcp, report.device),
    report.findings.some((f) => f.check === "hydration-mismatch") ? undefined : hydrationFinding(await strippedComments(html, url), report.metrics ?? {}),
    backgroundFinding(background, background && (await downloadImageInfo(background.request.url)), report.lcp?.box, report.device),
    hiddenUntilLoadFinding(hiddenUntilLoad(html, css, await ownScripts(html, url), report.lcp)),
  ];
  // text that jumps when web fonts arrive (see onlyFontShifts): say whether the CSS has the sized fallbacks that fix it
  const fontShift = report.findings.find((f) => f.check === "cls-culprits-insight" && f.recipe === "fonts");
  const note = fontShift && fallbackNote(css);
  if (note) fontShift.items.unshift({ note });
  // a page that jumps: see whether a script hid, showed or added something right before it moved (see shifts.ts)
  if (!dev && needsTrace(report)) {
    try {
      addShiftCauses(report, await findShiftCauses(url, options));
    } catch {
      // the extra load failed: Lighthouse's own causes are still listed
    }
  }
  addMisplaced(report.findings, html);
  markScrollDriven(report, scrollDrivenAnimations(css));
  addMislabelledFonts(report.findings, mislabelledFonts(fonts));
  const preloads = preloadLinks(html, url);
  if (preloads.length && !dev) {
    try {
      found.push(unusedPreloadFinding(unusedPreloads(preloads, await inspectPreloads(url, options)), requests));
    } catch {
      // the extra load failed (Chrome didn't start, the page timed out): the audit still has everything else
    }
  }
  if (!dev && needsPictureCheck(requests, background?.request.url)) {
    try {
      const pictures = await findPictures(url, options);
      found.push(offscreenFinding(pictures, requests, report.device), hiddenPictureFinding(pictures, requests, report.device));
      const ahead = lazyAhead(pictures, requests, report.device);
      if (ahead) report.lazyAhead = ahead;
    } catch {
      // the extra load failed, as above
    }
  }
  if (!dev && mayHaveEmbeds(html)) {
    try {
      found.push(offscreenEmbedFinding(await findEmbeds(url, options), report.device));
    } catch {
      // the extra load failed, as above
    }
  }
  if (!dev && needsVideoCheck(requests)) {
    try {
      found.push(offscreenVideoFinding(await findVideos(url, options), requests, report.device));
    } catch {
      // the extra load failed, as above
    }
  }
  for (const finding of found) {
    if (!finding) continue;
    report.findings.push(finding);
    report.findings.sort((a, b) => b.impact - a.impact);
  }
  // a dev server's HTML says nothing about the build's: VitePress's dev page is an empty shell, its build is not
  if (!report.lcp || dev) return;
  const inHtml = lcpInHtml(html, report.lcp);
  if (inHtml !== undefined) report.lcp.inHtml = inHtml;
}
