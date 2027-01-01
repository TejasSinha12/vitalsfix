import type { LighthouseResult } from "./lighthouse.js";
import { markPictureServers } from "./pictureservers.js";
import { fontFormatFinding } from "./fontformat.js";
import { iconFontFinding, iconScriptFinding, markIconScripts } from "./iconfont.js";
import type { MissingFile } from "./missing.js";
import { requestsOf } from "./prefetch.js";
import type { LcpRedraw } from "./redraw.js";
import { kindChanges, weightOf, type KindChange, type WeightByKind } from "./weight.js";
import { twiceFinding } from "./twice.js";
import { hydrationError, hydrationFinding } from "./hydration.js";

/** A Lighthouse check vitalsfix knows how to fix: which recipe fixes it, and how to say the problem plainly. */
export interface Check {
  recipe: string;
  problem: string;
}

/**
 * Lighthouse 13 check ids (mostly "insights") mapped to fix recipes in /recipes. Several checks can share a recipe
 * when one fix solves them together (unused JS and unused CSS are both "unused-code").
 */
export const CHECKS: Record<string, Check> = {
  "image-delivery-insight": { recipe: "images", problem: "Images are bigger than they need to be" },
  "lcp-discovery-insight": { recipe: "lcp-image", problem: "The biggest element on screen starts loading too late" },
  "render-blocking-insight": { recipe: "render-blocking", problem: "Scripts and styles block the page from showing" },
  "unused-javascript": { recipe: "unused-code", problem: "Most of the JavaScript sent is never used" },
  "unused-css-rules": { recipe: "unused-code", problem: "Most of the CSS sent is never used" },
  "cls-culprits-insight": { recipe: "layout-shift", problem: "Content jumps around while the page loads" },
  "unsized-images": { recipe: "layout-shift", problem: "Images have no width and height, so the page can jump when they load" },
  "cache-insight": { recipe: "caching", problem: "Files are not cached, so every visit downloads them again" },
  "font-display-insight": { recipe: "fonts", problem: "Text stays invisible while web fonts load" },
  "bootup-time": { recipe: "main-thread", problem: "JavaScript takes too long to run" },
  "mainthread-work-breakdown": { recipe: "main-thread", problem: "The browser is too busy to respond quickly" },
  "forced-reflow-insight": { recipe: "main-thread", problem: "Scripts force the browser to redo the layout again and again" },
  "inp-breakdown-insight": { recipe: "main-thread", problem: "The page reacts slowly to taps and clicks (INP)" },
  "viewport-insight": { recipe: "main-thread", problem: "No mobile viewport tag, so taps wait before they register" },
  "dom-size-insight": { recipe: "dom-size", problem: "The page has too many elements" },
  "legacy-javascript-insight": { recipe: "modern-javascript", problem: "Modern browsers are sent old-browser JavaScript they don't need" },
  "duplicated-javascript-insight": { recipe: "modern-javascript", problem: "The same library is bundled more than once" },
  "unminified-javascript": { recipe: "modern-javascript", problem: "JavaScript is not minified" },
  "unminified-css": { recipe: "modern-javascript", problem: "CSS is not minified" },
  "document-latency-insight": { recipe: "server", problem: "The server is slow to send the page" },
  "modern-http-insight": { recipe: "server", problem: "Files are served over old HTTP/1.1" },
  "third-parties-insight": { recipe: "third-parties", problem: "Scripts from other companies slow the page down" },
  "network-dependency-tree-insight": { recipe: "request-chains", problem: "Files wait on other files before they start loading" },
  "non-composited-animations": { recipe: "animations", problem: "Animations make the browser redraw the page on every frame" },
  "total-byte-weight": { recipe: "page-weight", problem: "The page downloads too much in total" },
  // vitalsfix's own check, from the page's HTML and CSS (fontnames.ts): Lighthouse can't see a font that never loads
  "font-family-mismatch": { recipe: "fonts", problem: "A font name in the CSS doesn't match its @font-face, so the font never loads" },
  // vitalsfix's own check, from the page's HTML and the measured requests (prefetch.ts): Lighthouse doesn't flag them
  "early-prefetch": { recipe: "page-weight", problem: "Files for later pages are prefetched while this page is still loading" },
  // vitalsfix's own check, from the page's HTML and the measured requests (docsify.ts)
  "search-index": { recipe: "page-weight", problem: "The search box downloads the whole site before anyone searches" },
  // vitalsfix's own check, from a second load of the page in Chrome (preload.ts)
  "unused-preload": { recipe: "fonts", problem: "Files are preloaded that this page doesn't use" },
  // vitalsfix's own check, from the measured requests (fontformat.ts): Lighthouse 13 no longer checks font formats
  "old-font-format": { recipe: "fonts", problem: "Fonts are sent as TTF, OTF or WOFF instead of the smaller WOFF2" },
  // vitalsfix's own check, from the measured requests (iconfont.ts): Lighthouse sees a compressed, cached font
  "icon-font": { recipe: "fonts", problem: "Icon fonts with thousands of icons are downloaded for the few this page shows" },
  // vitalsfix's own check, from the measured requests (iconfont.ts): Font Awesome's all.js holds every icon as SVG
  "icon-script": { recipe: "fonts", problem: "An icon script with every icon in the set is downloaded for the few this page shows" },
  // vitalsfix's own check, from the page's HTML and CSS (italic.ts): empty <i> icon tags load the italic text font
  "icon-italic": { recipe: "fonts", problem: "Icon tags make the browser download the italic font" },
  // vitalsfix's own check, from the page's CSS and scripts (hiddenload.ts): Lighthouse only sees a late largest element
  "hidden-until-load": { recipe: "render-blocking", problem: "The page stays hidden until everything on it has loaded" },
  // vitalsfix's own check, from the page's CSS and the image file (background.ts): Lighthouse skips CSS backgrounds
  "lcp-background": { recipe: "images", problem: "The picture behind the first screen is a CSS background, and heavier than it needs to be" },
  // vitalsfix's own check, from a second load of the page in Chrome (offscreen.ts): Lighthouse 13 dropped its own
  "offscreen-images": { recipe: "images", problem: "Pictures below the first screen are downloaded before anyone scrolls to them" },
  // vitalsfix's own check, from the same second load (hiddenpictures.ts)
  "hidden-images": { recipe: "images", problem: "Pictures that nobody can see are downloaded" },
  // vitalsfix's own check, from a second load of the page in Chrome (offscreenvideo.ts): Lighthouse only counts the bytes
  "offscreen-videos": { recipe: "page-weight", problem: "Videos below the first screen are downloaded before anyone scrolls to them" },
  // vitalsfix's own check, from a second load of the page in Chrome (embeds.ts): Lighthouse misses what other sites' frames load
  "offscreen-embeds": { recipe: "third-parties", problem: "Embeds below the first screen load before anyone scrolls to them" },
  // vitalsfix's own check, from the font files and the page's text (fontchars.ts): Lighthouse only checks compression
  "font-characters": { recipe: "fonts", problem: "Fonts are sent with every language's characters, for a page that uses a few" },
  // vitalsfix's own check, from the errors in the console (hydration.ts): the page looks right and only its LCP is late
  "hydration-mismatch": { recipe: "client-rendering", problem: "The app throws away the HTML the server sent and draws the page again" },
  // vitalsfix's own check, from the page's HTML and the measured requests (siteicon.ts)
  "big-site-icon": { recipe: "images", problem: "The icon in the browser's tab is a big picture" },
  // vitalsfix's own check, from the page's HTML (heavyhtml.ts): Lighthouse sees one file, and no pictures in it
  "heavy-html": { recipe: "page-weight", problem: "The HTML carries pictures or data that everything after them has to wait for" },
  // vitalsfix's own check, from the measured requests (twice.ts): Lighthouse only looks inside bundles with source maps
  "loaded-twice": { recipe: "modern-javascript", problem: "The same library is loaded more than once, from different files" },
  "font-hinting": { recipe: "fonts", problem: "Fonts on your site carry hinting that only Windows uses" },
};

/** Recipes the audit points to from its own hints rather than from a Lighthouse check (see report.ts). */
export const HINT_RECIPES = ["client-rendering"];

/**
 * Checks Lighthouse marks "informative" (score 1) even when they find something, because it can't estimate the
 * savings. Each element they list is still a real problem with a known fix, so vitalsfix shows them.
 */
const SHOW_WHEN_LISTED = new Set(["non-composited-animations"]);

/**
 * Properties a transition can change by repainting only its own element, with no layout: colors and rounded corners.
 * Chrome lists each side's color and corner as its own property ("border-top-left-radius").
 */
const PAINT_ONLY = /^(color|background-color|border(-(top|right|bottom|left))?-color|border-(top|bottom)-(left|right)-radius|outline-color|text-decoration-color|fill|stroke)$/;

/**
 * Whether every listed animation is a cheap one: a `visibility` change (flips once, not every frame) or a transition
 * of a color or rounded corners (a link's text changing color on hover, a card's corners when it is filled in): it
 * repaints only that element, and only while the state changes. A transition is named after its property in Chrome,
 * so "color: Unsupported CSS Property: color" is a transition; a `@keyframes` animation of color has its own name and
 * still counts. Fuwari's GitHub card transitions its color and four corners once, when its text arrives; that was
 * ranked 5th of 8 on the post, above unused CSS.
 */
export function onlyCheapAnimations(items: FindingItem[]): boolean {
  return items.length > 0 && items.every((item) => {
    // an element with no size on screen has nothing to redraw
    if (item.noSize) return true;
    const reasons = (item.note ?? "").split("; ").filter(Boolean);
    return reasons.length > 0 && reasons.every((reason) => {
      const m = /^(?:([^:]+): )?Unsupported CSS Propert(?:y|ies): (.+)$/.exec(reason);
      if (!m) return false;
      return m[2].split(/,\s*/).every((prop) => prop === "visibility" || (PAINT_ONLY.test(prop) && m[1] === prop));
    });
  });
}

/** Core Web Vitals and other headline numbers, in milliseconds except CLS (unitless) and weight (bytes). */
export interface Metrics {
  fcp?: number;
  lcp?: number;
  tbt?: number;
  cls?: number;
  speedIndex?: number;
  /** Everything the page downloads, in bytes (transfer size). Shows real savings even when the score is already 100. */
  weight?: number;
}

export interface FindingItem {
  /** A failed point of a checklist check, e.g. "LCP resources shouldn't use loading=lazy". */
  note?: string;
  url?: string;
  element?: string;
  snippet?: string;
  wastedBytes?: number;
  wastedMs?: number;
  /** The file's own size, for checks that list the biggest files (total-byte-weight). */
  bytes?: number;
  /** Main-thread time a file or kind of work takes (bootup-time, mainthread-work-breakdown), in ms. */
  ms?: number;
  /**
   * The element takes no room on screen (0 by 0 px), so an animation on it redraws nothing. Fuwari's hidden scrollbar
   * handle (OverlayScrollbars) was listed with "Unsupported CSS Property: clear" on every page.
   */
  noSize?: boolean;
}

export interface Finding {
  /** The Lighthouse check id. */
  check: string;
  /** The recipe that fixes it (run `vitalsfix recipe <name>`), or null when vitalsfix has no recipe yet. */
  recipe: string | null;
  problem: string;
  /** Lighthouse's own one-line summary, e.g. "Est savings of 4,154 KiB". */
  detail?: string;
  /** Estimated savings per metric (ms; CLS is unitless). */
  savings: Record<string, number>;
  /** Rough impact used for ordering, in "LCP-equivalent milliseconds". */
  impact: number;
  items: FindingItem[];
}

/** One part of the time until the largest element appears, e.g. waiting for the server or drawing the element. */
export interface LcpPhase {
  phase: "server" | "waiting" | "downloading" | "drawing";
  /** Lighthouse's name for it, e.g. "Element render delay". */
  label: string;
  ms: number;
  /** Share of the whole LCP time, 0 to 100. */
  share: number;
}

/** Where the LCP time goes, so the fix can target the phase that takes longest. */
export interface LcpBreakdown {
  element?: string;
  snippet?: string;
  /** The element's size on the page, in CSS pixels. */
  box?: { width: number; height: number };
  /** The element's text, or an image's alt text, as Lighthouse labels it. */
  text?: string;
  /**
   * Whether the element is in the HTML the server sends (false: it only appears after JavaScript runs). Left out
   * when it couldn't be checked.
   */
  inHtml?: boolean;
  /** Set when the app drew the element a second time and Chrome counts that one (see redraw.ts). */
  redrawn?: LcpRedraw;
  phases: LcpPhase[];
  /** The longest phase, and the recipe that shortens it. */
  biggest: LcpPhase["phase"];
  recipe: string;
}

export interface Report {
  url: string;
  measuredAt: string;
  device: "mobile" | "desktop";
  /** Set when the connection and processor were slowed for real (--throttled) instead of the times being calculated. */
  throttled?: true;
  /** Set when the page's dark version was measured (--dark). */
  dark?: true;
  /** What was kept from loading (--block), e.g. ["googletagmanager.com"]: then this is not the page visitors get. */
  blocked?: string[];
  /** The project's framework when vitalsfix could tell, e.g. "Next.js", so recipes can show its fixes. */
  framework?: string;
  /** Its id, when `vitalsfix recipe` can't find it out in this folder: `--framework` belongs in the command. */
  frameworkFlag?: string;
  lighthouseVersion: string;
  score: number;
  /**
   * Set when Lighthouse gave no score, and `score` is 0 only to have a number: the page was still loading at its time limit. A
   * portfolio with 20 MB of 3D models did that on a connection slowed for real (--throttled), and was reported as "0/100".
   */
  noScore?: true;
  metrics: Metrics;
  /** What the page weight is made of: files and bytes per kind (left out by older versions). */
  files?: WeightByKind;
  /** Lazy pictures in the page weight that a visitor on 4G only downloads after scrolling (see offscreen.ts). */
  lazyAhead?: LazyAhead;
  /** Set when the page came from a development server (e.g. "Vite dev server"): its numbers don't count. */
  devServer?: string;
  /** The site's own files that came back with an error (see missing.ts): without them the numbers don't count. */
  missing?: MissingFile[];
  /** Where the LCP time goes (left out when Lighthouse found no LCP element). */
  lcp?: LcpBreakdown;
  /** With several runs: how many, and the lowest and highest first paint and LCP among them. */
  runs?: RunSpread;
  findings: Finding[];
}

export interface LazyAhead {
  count: number;
  bytes: number;
}

export interface RunSpread {
  count: number;
  fcp?: [min: number, max: number];
  lcp?: [min: number, max: number];
  cls?: [min: number, max: number];
  /**
   * Set when the LCP element was not the same in every run: each element, in how many runs it was the largest, and
   * the lowest and highest LCP of those runs. Earliest first.
   */
  lcpElements?: { element: string; runs: number; lcp: [min: number, max: number] }[];
  /** With lcpElements: how many runs Lighthouse named no LCP element for, so the counts there don't add up to `count`. */
  lcpUnnamed?: number;
}

/** The lowest and highest first paint and LCP over several runs of the same page (undefined for one run). */
export function runSpreadOf(results: LighthouseResult[]): RunSpread | undefined {
  if (results.length < 2) return undefined;
  const out: RunSpread = { count: results.length };
  for (const key of ["fcp", "lcp", "cls"] as const) {
    const values = results.map((r) => metricsOf(r)[key]).filter((v): v is number => v !== undefined);
    if (values.length) out[key] = [Math.min(...values), Math.max(...values)];
  }
  const elements = lcpElementsOf(results);
  if (elements) {
    out.lcpElements = elements;
    const unnamed = results.length - elements.reduce((sum, e) => sum + e.runs, 0);
    if (unnamed) out.lcpUnnamed = unnamed;
  }
  return out;
}

/**
 * The LCP element of each run, when they differ. A page with two elements of about the same size (a subheading drawn
 * at once, and a paragraph in a web font drawn when the font arrives) can name either one as the largest. On
 * beautiful-jekyll's home page, 5 runs of one build gave 2.8 s when the subheading won and 4.5 s when the paragraph
 * did, so the median depended on which one won more runs.
 */
function lcpElementsOf(results: LighthouseResult[]): RunSpread["lcpElements"] {
  const groups = new Map<string, number[]>();
  for (const r of results) {
    const element = lcpBreakdownOf(r)?.element;
    const lcp = metricsOf(r).lcp;
    if (!element || lcp === undefined) continue;
    groups.set(element, [...(groups.get(element) ?? []), lcp]);
  }
  if (groups.size < 2) return undefined;
  return [...groups]
    .map(([element, lcps]) => ({ element, runs: lcps.length, lcp: [Math.min(...lcps), Math.max(...lcps)] as [number, number] }))
    .sort((a, b) => a.lcp[0] - b.lcp[0]);
}

/**
 * The lowest and highest CLS when the runs disagreed a lot: the highest over Google's "good" 0.1, at least twice the
 * lowest and 0.05 more. A shift only counts once something is painted, so a script that moves the page can
 * run just before the first paint in one run and just after it in the next: on HTML5 UP's Dimension, 5 runs of one
 * build gave CLS 0.105 to 0.824.
 */
export function unsteadyCls(report: Report): { min: number; max: number } | undefined {
  const range = report.runs?.cls;
  if (!range || range[1] < 0.1 || range[1] < range[0] * 2 || range[1] - range[0] < 0.05) return undefined;
  return { min: range[0], max: range[1] };
}

/**
 * Metrics whose runs disagreed a lot: the slowest run at least 40% and 300 ms slower than the fastest. Lighthouse
 * simulates a slow phone from the real load on this machine, so a font that the real load happened to fetch before
 * the first paint can add half a second to some runs and not others (seen on a SvelteKit blog post: 753 ms in some of
 * 5 runs of the same build, 1.4 s in others). A median of such runs can move that much between two reports with no fix made.
 */
export function unsteadyMetrics(report: Report): { metric: "fcp" | "lcp"; min: number; max: number }[] {
  const out: { metric: "fcp" | "lcp"; min: number; max: number }[] = [];
  for (const metric of ["fcp", "lcp"] as const) {
    const range = report.runs?.[metric];
    if (range && range[1] >= range[0] * 1.4 && range[1] - range[0] >= 300) out.push({ metric, min: range[0], max: range[1] });
  }
  return out;
}

const METRIC_IDS: Record<keyof Metrics, string> = {
  fcp: "first-contentful-paint",
  lcp: "largest-contentful-paint",
  tbt: "total-blocking-time",
  cls: "cumulative-layout-shift",
  speedIndex: "speed-index",
  weight: "total-byte-weight",
};

/** Lighthouse's simulated connections, in bits per millisecond: slow 4G for a phone, a wired one for a desktop. */
export const DOWNLOAD_SPEED = { mobile: 1638.4, desktop: 10_240 };

/** How much each metric's savings count when ordering findings (LCP weighs most in the Lighthouse score). */
const WEIGHT: Record<string, number> = { LCP: 1, FCP: 0.4, TBT: 0.6, INP: 0.6, CLS: 4000 };

export function metricsOf(lhr: LighthouseResult): Metrics {
  const out: Metrics = {};
  for (const [key, id] of Object.entries(METRIC_IDS) as [keyof Metrics, string][]) {
    const value = lhr.audits[id]?.numericValue;
    if (typeof value === "number") out[key] = key === "cls" ? round(value, 3) : Math.round(value);
  }
  return out;
}

function round(n: number, digits: number) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

interface ChainNode {
  url?: string;
  isLongest?: boolean;
  navStartToEndTime?: number;
  children?: Record<string, ChainNode>;
}

/**
 * A web app manifest (manifest.webmanifest, manifest.json, site.webmanifest). Chrome fetches it after the page, but
 * nothing waits for it to draw, so a chain that ends in one is nothing to fix (Gatsby's starter only had that one).
 */
export function isManifest(url: string | undefined): boolean {
  return !!url && /(\.webmanifest|\/manifest\.json)(\?|#|$)/i.test(url);
}

/** The note on a file in a request chain that was reached through a redirect. */
export const REDIRECT_NOTE = "reached through a redirect: link this final address to skip a round trip";

/**
 * The longest chain of requests in a network-tree, as the URLs that wait on each other (the page itself left out).
 * Web app manifests are skipped: when Lighthouse marks one as the longest chain, the longest of the others is used.
 * A file that redirects (Start Bootstrap's `sb-forms-latest.js` to `sb-forms-0.4.1.js`) is one step with a note.
 */
function longestChain(chains: Record<string, ChainNode>): FindingItem[] {
  const out: FindingItem[] = [];
  let level: Record<string, ChainNode> | undefined = chains;
  let depth = 0;
  while (level) {
    const nodes: ChainNode[] = Object.values(level).filter((n) => !isManifest(n.url));
    const next: ChainNode | undefined =
      nodes.find((n) => n.isLongest) ?? [...nodes].sort((a, b) => (b.navStartToEndTime ?? 0) - (a.navStartToEndTime ?? 0))[0];
    if (!next) break;
    // a redirect shows as a file that waits on itself: Lighthouse names both steps by the final address
    if (depth > 0 && next.url && out.at(-1)?.url === next.url) out.at(-1)!.note = REDIRECT_NOTE;
    else if (depth > 0 && next.url) out.push({ url: next.url });
    level = next.children && Object.keys(next.children).length ? next.children : undefined;
    depth++;
  }
  return out;
}

/** Pictures without a size on a page where nothing moved. */
export const NOTHING_MOVED_NOTE = "nothing moved in this run: the CSS gives them a size, or they are out of sight. Fix last";
export const LONE_SCRIPT_NOTE = "only a script the page links itself, nothing waits on another file: fix last";
export const LONE_STYLESHEET_NOTE = "only a stylesheet the page links itself, nothing waits on another file: fix last";
/**
 * The note on a chain made only of a lightbox's files. Hugo Stack's posts add PhotoSwipe's stylesheet from a script
 * once the page has loaded; nothing on screen waits on it, yet it was ranked 2nd on the gallery post.
 */
export const LIGHTBOX_CHAIN_NOTE = "only a lightbox's files, used after a click: nothing on screen waits on them, fix last";

/** The note on a chain made only of Astro's own link prefetching (see isAstroPrefetch). */
export const ASTRO_PREFETCH_NOTE = "only Astro's link prefetching, which works after the page is shown: nothing on screen waits on it, fix last";

/**
 * Whether the longest chain is the two files Astro adds for its `prefetch` option: a 47-byte page.<hash>.js that
 * imports prefetch.<hash>.js (2.5 KB), which downloads linked pages ahead of a click. On AstroWind it was ranked 1st
 * or 2nd on all six pages audited; with both in one file, first paint and LCP stayed the same on the home page and a post.
 */
function isAstroPrefetch(items: FindingItem[]): boolean {
  return items.length === 2 && /\/page\.[\w-]+\.js$/.test(items[0].url ?? "") && /\/prefetch\.[\w-]+\.js$/.test(items[1].url ?? "");
}

/** The note on a chain made only of Material for MkDocs asking for the repository's numbers (see isRepoStats). */
export const REPO_STATS_NOTE = "only Material for MkDocs asking for the repository's stars and version: nothing on screen waits on it, fix last";

/**
 * Whether the longest chain is Material for MkDocs (or Zensical) filling in the stars, forks and version next to the
 * repository's name: its bundle.<hash>.min.js, then GitHub's or GitLab's API. On HTTPX's docs it was ranked 2nd on the
 * build with smaller pictures and local fonts; without the request the score and LCP were the same (two rounds of 5 runs).
 */
function isRepoStats(items: FindingItem[]): boolean {
  const [script, ...calls] = items.map((i) => i.url ?? "");
  return calls.length > 0 && /\/assets\/javascripts\/bundle\.\w+\.min\.js$/.test(script) &&
    calls.every((url) => /^https:\/\/(api\.github\.com\/repos|gitlab\.com\/api\/v4\/projects)\//.test(url));
}

/**
 * When the longest chain is one script or stylesheet that the page links itself, with no redirect, the note that says
 * so: nothing in it waits on another file, so flattening has nothing to do. Hugo's Stack theme imports a 1.6 KB
 * gallery.js from an inline module script on every post; Lighthouse gave the check no LCP savings, but scoring it from
 * the failed check alone put it first on the post page, above the Google Fonts stylesheet that held back first paint
 * by 890 ms. On Stack's home page the chain was its own stylesheet, ranked 2nd; when it blocks the first paint, the
 * render-blocking finding already has it. A lone font or image is kept: one found that early can still be preloaded.
 */
export function loneFileNote(items: FindingItem[]): string | undefined {
  if (items.length && items.every((i) => !i.note && isClickOnly(i.url))) return LIGHTBOX_CHAIN_NOTE;
  if (isAstroPrefetch(items)) return ASTRO_PREFETCH_NOTE;
  if (isRepoStats(items)) return REPO_STATS_NOTE;
  if (items.length !== 1 || items[0].note) return undefined;
  const url = items[0].url ?? "";
  if (/\.m?js(\?|#|$)/i.test(url)) return LONE_SCRIPT_NOTE;
  if (/\.css(\?|#|$)/i.test(url)) return LONE_STYLESHEET_NOTE;
  return undefined;
}

/**
 * Whether the longest chain is one script the page links itself, reached through a redirect. Linking the final address
 * saves the script a round trip, but nothing else waits for it: on Start Bootstrap's Grayscale (sb-forms-latest.js at
 * the end of the page) it changed neither first paint nor LCP in two rounds of 5 runs, and stood above the unused CSS.
 */
export function onlyRedirectedScript(items: FindingItem[]): boolean {
  return items.length === 1 && items[0].note === REDIRECT_NOTE && /\.m?js(\?|#|$)/i.test(items[0].url ?? "");
}

/** The note on icons a script fetches from Iconify's public API (what @iconify/svelte, -react and -vue do by default). */
export const ICON_API_NOTE = "icons fetched from Iconify's API after the scripts run: bundle the icons the site uses";
/** The note on data a script fetches from another server's API while the page loads. */
export const DATA_API_NOTE = "data a script fetches from another server while the page loads: fetch it when the site is built";

/** Iconify's public API servers, which its icon components ask for every icon they have no data for. */
const ICONIFY_HOSTS = new Set(["api.iconify.design", "api.simplesvg.com", "api.unisvg.com"]);

/** Whether an address looks like an API rather than a file: an api. server, an /api/ path, or a .json file. */
function isApiAddress(url: URL): boolean {
  return url.hostname.startsWith("api.") || /\/api\//i.test(url.pathname) || /\.json$/i.test(url.pathname);
}

/**
 * Mark the steps of a request chain that a script fetches from another server's API: they start only after the
 * scripts have downloaded and run, then wait on a server the site doesn't control. On Fuwari (an Astro theme) every
 * page's navbar icons came from api.iconify.design after two script files; a post's GitHub card asked
 * api.github.com for its text, and in 2 or 3 of 5 runs that card was the largest element, with LCP 3.2 to 3.9 s
 * instead of 1.5 s. Filled at build time, all 15 runs gave 1.5 s.
 */
export function markRuntimeFetches(items: FindingItem[], pageUrl: string): void {
  const page = serverOf(pageUrl);
  for (const item of items) {
    if (item.note || !item.url) continue;
    let url: URL;
    try {
      url = new URL(item.url);
    } catch {
      continue;
    }
    if (ICONIFY_HOSTS.has(url.hostname)) item.note = ICON_API_NOTE;
    else if (page && serverOf(item.url) !== page && isApiAddress(url)) item.note = DATA_API_NOTE;
  }
}

/** Lighthouse's label for a <style> tag (its CSS text, e.g. "@font-face{font-display:swap;…} …"), not an address. */
function isInlineCss(url: string): boolean {
  return url.includes("{") && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url);
}

/** The first words of an inline style sheet on one line, without its comments: a reset starts with a long one. */
function cssStart(css: string): string {
  const flat = (text: string) => text.replace(/\s+/g, " ").trim();
  return flat(css.replace(/\/\*[\s\S]*?\*\//g, "")) || flat(css);
}

interface SubItem {
  failureReason?: string;
  animation?: string;
  cause?: string;
  extra?: { type?: string; value?: string; selector?: string };
}

function causeText(sub: SubItem): string {
  const what = sub.extra?.type === "url" ? sub.extra.value : sub.extra?.type === "node" ? sub.extra.selector : undefined;
  return what ? `${sub.cause}: ${what}` : sub.cause!;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The server an address points to, with the ways of writing this machine counted as one. */
function serverOf(url: string): string | undefined {
  try {
    const host = new URL(url).hostname;
    return LOCAL_HOSTS.has(host) ? "localhost" : host;
  } catch {
    return undefined;
  }
}

/** The note on a blocking file that comes from another server than the page. */
export const OTHER_SERVER_NOTE = "from another server: a copy on your own site skips connecting to it";

/**
 * Mark blocking files that come from another server than the page (a CDN's Bootstrap, Google Fonts' CSS). Before
 * such a file can even start downloading, the browser looks up the server and opens a new secure connection to it,
 * all while the page waits blank. On beautiful-jekyll, copying Bootstrap and Font Awesome from their CDNs to the site
 * moved the first paint from 1.8 s to 1.5-1.6 s on every page.
 */
export function markOtherServers(items: FindingItem[], pageUrl: string): void {
  const page = serverOf(pageUrl);
  if (!page) return;
  for (const item of items) {
    const server = item.url ? serverOf(item.url) : undefined;
    if (server && server !== page && !item.note) item.note = OTHER_SERVER_NOTE;
  }
}

/** The notes on a file without caching that the site's own settings can't reach (see markCacheOwners). */
export const CACHED_ELSEWHERE_NOTE = "on another server, which decides this: a copy on your own site follows your settings";
export const COMPANY_CACHE_NOTE = "another company's script: only they can change this";

/**
 * Mark files whose caching is set on another server than the page's: a header added on the site does nothing for them.
 * On 12 of 28 real sites with this finding, every file shown was one of those. True when all are, so that it goes last.
 */
export function markCacheOwners(items: FindingItem[], pageUrl: string): boolean {
  const site = (url: string) => serverOf(url)?.replace(/^www\./, "");
  const page = site(pageUrl);
  if (!page) return false;
  let all = items.length > 0;
  for (const item of items) {
    const server = item.url ? site(item.url) : undefined;
    if (!server || server === page) all = false;
    else item.note ??= COMPANY_SCRIPTS.test(server) ? COMPANY_CACHE_NOTE : CACHED_ELSEWHERE_NOTE;
  }
  return all;
}

/** Image services that already send each visitor a fitting size: a copy on the site would be a step back. */
const IMAGE_SERVICES = /(^|\.)(cloudinary\.com|imgix\.net|imagekit\.io|images\.unsplash\.com|cdn\.shopify\.com|cdn\.sanity\.io|images\.ctfassets\.net|wp\.com)$/;

/**
 * Say when the picture that is the largest element comes from another server than the page. Sites that use their
 * GitHub README as the home page often link its pictures at raw.githubusercontent.com: HTTPX's docs load their logo from
 * there while the same file is on the site. A copy alone won little (LCP 8.4 to 8.3 s, 5 runs each), but only a picture
 * on the site can be made smaller, which took LCP to 2.5 s.
 */
export function markLcpServer(items: FindingItem[], snippet: string | undefined, pageUrl: string): void {
  const src = /^<img\b/i.test(snippet ?? "") ? /\ssrc="(https?:\/\/[^"/…]+\/)/i.exec(snippet!)?.[1] : undefined;
  const [page, server] = [serverOf(pageUrl), src && serverOf(src)];
  if (page && server && server !== page && !IMAGE_SERVICES.test(server)) items.push({ note: `the picture is on another server (${server}): copy it to your site, where you can make it smaller` });
}

/** Lightbox and gallery libraries: what they draw only shows after a click on a picture. */
const CLICK_ONLY = /(?:^|[^a-z])(simple-?lightbox|glightbox|lightbox2?|fancybox|photoswipe|magnific-popup|lightgallery|baguettebox|venobox|featherlight)(?:[^a-z]|$)/i;

/** The note on a blocking file from a lightbox library, which the page needs only after a click. */
export const CLICK_ONLY_NOTE = "a lightbox, only used after a click: load it without blocking the page";

/**
 * Mark blocking files from lightbox libraries (SimpleLightbox, GLightbox, Fancybox, PhotoSwipe...). Their CSS styles
 * a gallery that opens on a click, yet a plain `<link rel="stylesheet">` in the head makes the first paint wait for
 * it. This note comes before "from another server": once it no longer blocks, where it comes from doesn't matter.
 */
export function markClickOnly(items: FindingItem[]): void {
  for (const item of items) if (!item.note && isClickOnly(item.url)) item.note = CLICK_ONLY_NOTE;
}

/** Whether an address is a lightbox library's file, by its path. */
function isClickOnly(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return CLICK_ONLY.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/** Servers of analytics, tag managers, ads, chat, search boxes and captchas: scripts a site owner can load later or remove, but not make smaller. */
const COMPANY_SCRIPTS = /(?:^|\.)(?:googletagmanager\.com|google-analytics\.com|doubleclick\.net|googlesyndication\.com|connect\.facebook\.net|hotjar\.com|clarity\.ms|segment\.com|hs-scripts\.com|hs-analytics\.net|intercom\.io|intercomcdn\.com|analytics\.tiktok\.com|snap\.licdn\.com|static\.cloudflareinsights\.com|plausible\.io|analytics\.ahrefs\.com|cdn\.firstpromoter\.com|hcaptcha\.com|challenges\.cloudflare\.com|www\.google\.com|cse\.google\.com|widget\.kapa\.ai|widget\.surveymonkey\.com|platform\.twitter\.com|cdn\.carbonads\.com)$/i;

/** The note on unused code in such a script. */
export const COMPANY_SCRIPT_NOTE = "another company's script: you can't make it smaller, only load it later or leave it out";

/** Findings about how a script was built: when only other companies' scripts are listed, nobody but them can fix it. */
const BUILT_BY_OWNER = new Set(["legacy-javascript-insight", "unminified-javascript"]);

/**
 * Mark unused JavaScript that comes from another company. Removing unused code can't help there: Google's tag alone was
 * 77 KB of it on Hugo's, Docusaurus' and Beautiful Jekyll's sites. True when nothing else is listed, so that the
 * finding can point to the recipe on other companies' scripts. The same goes for old-browser code (Cloudflare's analytics
 * was the only file listed on 4 of the 14 real sites with this finding) and code that isn't minified.
 */
export function markCompanyScripts(items: FindingItem[]): boolean {
  let all = items.length > 0;
  for (const item of items) {
    const server = item.url && URL.canParse(item.url) ? new URL(item.url).hostname : "";
    if (COMPANY_SCRIPTS.test(server)) item.note ??= COMPANY_SCRIPT_NOTE;
    else all = false;
  }
  return all;
}

/** The notes on two blocking scripts of Sphinx sites that most pages never use (see markDocsScripts). */
export const SEARCH_INDEX_NOTE = "the search index of the whole site: only the search page needs it";
export const NOTEBOOK_WIDGETS_NOTE = "Jupyter widgets: only pages with interactive notebook cells need it";

/**
 * Mark the scripts that Sphinx themes and extensions put on every page for the sake of a few. The pydata theme loads the
 * search index in each page's head, also with `search_as_you_type` off, where nothing reads it: 1.7 MB of JavaScript on
 * pandas' docs, 2.8 MB on NumPy's. nbsphinx adds the Jupyter widgets to every page once a site has one notebook.
 */
export function markDocsScripts(items: FindingItem[], page: string): void {
  if (/\/search(?:\.html|\/)?(?:[?#]|$)/.test(page)) return;
  for (const item of items) {
    const file = item.url?.split(/[?#]/)[0] ?? "";
    if (/\/searchindex\.js$/.test(file)) item.note = SEARCH_INDEX_NOTE;
    else if (/@jupyter-widgets\/html-manager.*\/embed(?:-amd)?\.js$/.test(file)) item.note = NOTEBOOK_WIDGETS_NOTE;
  }
}

/** Lighthouse's cause for a layout shift made by a web font arriving (cls-culprits-insight). */
export const WEB_FONT_CAUSE = "Web font";

/**
 * Whether every layout shift Lighthouse could explain was made by a web font arriving: the text was drawn in a
 * fallback font first (font-display: swap) and moved when the real font, with other sizes, replaced it. The fix is
 * then in the fonts recipe (a fallback with matching sizes), not in reserving space for images.
 */
export function onlyFontShifts(items: FindingItem[]): boolean {
  const causes = items.flatMap((i) => (i.note ?? "").split("; ")).filter(Boolean);
  return causes.length > 0 && causes.every((c) => c === WEB_FONT_CAUSE || c.startsWith(`${WEB_FONT_CAUSE}: `));
}

function itemsOf(details: unknown): FindingItem[] {
  const d = details as { type?: string; items?: unknown[] } | undefined;
  // a checklist can be the whole details (document-latency) or one entry of a list (lcp-discovery)
  const raw = d?.type === "checklist" ? [d] : Array.isArray(d?.items) ? d!.items : [];
  // checklist and nested-table insights wrap their rows one level down
  const rows: Record<string, unknown>[] = [];
  const out: FindingItem[] = [];
  for (const entry of raw as Record<string, unknown>[]) {
    if (entry?.type === "checklist" && entry.items && typeof entry.items === "object") {
      for (const point of Object.values(entry.items as Record<string, { label?: string; value?: boolean }>)) {
        if (point?.value === false && point.label) out.push({ note: point.label });
      }
    } else if (entry?.type === "list-section") {
      const value = entry.value as { type?: string; chains?: Record<string, ChainNode> } | undefined;
      if (value?.type === "network-tree" && value.chains) out.push(...longestChain(value.chains));
    } else if (entry?.type === "node") {
      const node = entry as { selector?: string; snippet?: string };
      out.push({ element: node.selector, snippet: node.snippet });
    } else if (entry && typeof entry === "object" && Array.isArray((entry as { items?: unknown }).items)) {
      rows.push(...((entry as { items: Record<string, unknown>[] }).items));
    } else if (entry && typeof entry === "object") {
      rows.push(entry);
    }
  }
  for (const row of rows) {
    // time Lighthouse can't tie to any file: nothing to act on
    if (row.url === "Unattributable") continue;
    const node = row.node as { type?: string; selector?: string; snippet?: string; boundingRect?: { width?: number; height?: number } } | undefined;
    const item: FindingItem = {};
    if (typeof row.url === "string") {
      // unused-css-rules names a <style> tag in the HTML by its first characters instead of a file address
      if (isInlineCss(row.url)) item.note = `CSS inlined in the page's <style> tag, sent again with every page: ${cssStart(row.url)}`;
      // unminified-javascript names a <script> in the HTML the same way, over several lines: "inline: \n  window.docum…"
      else if (/^inline: ?\s/.test(row.url)) item.note = `a script inlined in the page: ${row.url.slice(8).replace(/\s+/g, " ").trim()}`;
      else item.url = row.url;
    }
    // forced-reflow rows point at the function that caused it
    const source = row.source as { type?: string; url?: string; line?: number } | undefined;
    if (!item.url && source?.type === "source-location" && source.url) {
      item.url = typeof source.line === "number" ? `${source.url}:${source.line + 1}` : source.url;
    }
    // duplicated-javascript rows name the module that appears twice, e.g. "node_modules/lodash"
    if (typeof row.source === "string") item.note = row.source;
    // INP rows: "Input delay" / "Processing duration" / "Presentation delay" with a duration
    if (typeof row.label === "string" && typeof row.duration === "number") item.note = `${row.label}: ${Math.round(row.duration)} ms`;
    // DOM-size rows: "Total elements" / "DOM depth" / "Most children" with a number
    const stat = row.value as { type?: string; value?: number } | undefined;
    if (typeof row.statistic === "string" && typeof stat?.value === "number") item.note = `${row.statistic}: ${stat.value}`;
    // bootup-time rows: how long each script keeps the main thread busy
    if (typeof row.url === "string" && typeof row.total === "number") item.ms = Math.round(row.total);
    // mainthread-work-breakdown rows: a kind of work ("Script Evaluation") instead of a file
    if (typeof row.groupLabel === "string" && typeof row.duration === "number") {
      item.note = row.groupLabel;
      item.ms = Math.round(row.duration);
    }
    if (typeof row.reflowTime === "number") item.wastedMs = Math.round(row.reflowTime);
    // third-parties rows name a company instead of a file
    if (typeof row.entity === "string") {
      const size = typeof row.transferSize === "number" ? `${Math.round(row.transferSize / 1024)} KB` : "";
      const time = typeof row.mainThreadTime === "number" ? `${Math.round(row.mainThreadTime)} ms of main-thread work` : "";
      item.note = row.entity + ([size, time].filter(Boolean).length ? ` (${[size, time].filter(Boolean).join(", ")})` : "");
    }
    // bf-cache rows: why Chrome didn't keep the page; "Not actionable" and "Pending browser support" are nothing a site can fix
    if (typeof row.reason === "string" && typeof row.failureType === "string") {
      if (row.failureType !== "Actionable") continue;
      item.note = row.reason;
    }
    // non-composited-animations rows list why each animation can't run on the compositor
    const sub = row.subItems as { items?: SubItem[] } | undefined;
    const reasons = (sub?.items ?? []).filter((r) => typeof r.failureReason === "string");
    if (reasons.length) {
      item.note = [...new Set(reasons.map((r) => (r.animation ? `${r.animation}: ` : "") + r.failureReason))].join("; ");
    }
    // cls-culprits rows list what made each element move: "Web font" (with its address), "Unsized image element"
    // (with the image) or "Injected iframe"
    const causes = (sub?.items ?? []).filter((r) => typeof r.cause === "string");
    if (causes.length) item.note = [...new Set(causes.map(causeText))].join("; ");
    if (node?.type === "node") {
      if (node.selector) item.element = node.selector;
      if (node.snippet) item.snippet = node.snippet;
      // only for animations: an element that moved and was hidden later (cls-culprits) has no size now, but had one
      if (reasons.length && node.boundingRect?.width === 0 && node.boundingRect?.height === 0) item.noSize = true;
    }
    if (typeof row.totalBytes === "number") item.bytes = Math.round(row.totalBytes);
    if (typeof row.wastedBytes === "number") item.wastedBytes = Math.round(row.wastedBytes);
    if (typeof row.wastedMs === "number") item.wastedMs = Math.round(row.wastedMs);
    if (Object.keys(item).length) out.push(item);
  }
  return byTimeLost(out).slice(0, 10);
}

/**
 * Items that each cost time (render-blocking files, forced reflows), longest first. Lighthouse lists render-blocking
 * files in the order the page asks for them, which can put a small file first and, past the first 10, drop the one
 * that costs most. A file Lighthouse gives no time (on Start Bootstrap's Agency, one of two Google Fonts stylesheets)
 * goes after the timed ones; that used to stop the sorting for the whole list. Lists where no item has a time, and
 * lists that are not files (checklist points, notes), keep Lighthouse's order.
 */
export function byTimeLost(items: FindingItem[]): FindingItem[] {
  if (items.length < 2 || !items.some((i) => typeof i.wastedMs === "number")) return items;
  if (!items.every((i) => typeof i.wastedMs === "number" || i.url)) return items;
  const timed = items.filter((i) => typeof i.wastedMs === "number").sort((a, b) => b.wastedMs! - a.wastedMs!);
  return [...timed, ...items.filter((i) => typeof i.wastedMs !== "number")];
}

const LCP_PHASES: Record<string, { phase: LcpPhase["phase"]; recipe: string }> = {
  timeToFirstByte: { phase: "server", recipe: "server" },
  resourceLoadDelay: { phase: "waiting", recipe: "lcp-image" },
  resourceLoadDuration: { phase: "downloading", recipe: "images" },
  elementRenderDelay: { phase: "drawing", recipe: "render-blocking" },
};

/**
 * Read lcp-breakdown-insight. It is not listed as a finding (Lighthouse marks it informative, or failed when the real load
 * was slow), but which phase is longest says which fix to try: a slow server, an image found late, an image too big to
 * download, or something (CSS, JavaScript, fonts) holding back drawing it. The times are as observed in the trace, so only the shares are
 * compared, not added up against the LCP metric.
 */
export function lcpBreakdownOf(lhr: LighthouseResult): LcpBreakdown | undefined {
  const list = lhr.audits["lcp-breakdown-insight"]?.details?.items as Record<string, unknown>[] | undefined;
  if (!Array.isArray(list)) return undefined;
  const table = list.find((e) => e?.type === "table") as { items?: { subpart?: string; label?: string; duration?: number }[] } | undefined;
  const node = list.find((e) => e?.type === "node") as
    | { selector?: string; snippet?: string; nodeLabel?: string; boundingRect?: { width?: number; height?: number } }
    | undefined;
  const rows = (table?.items ?? []).filter((r) => r.subpart && LCP_PHASES[r.subpart] && typeof r.duration === "number");
  const total = rows.reduce((sum, r) => sum + r.duration!, 0);
  if (!rows.length || total <= 0) return undefined;
  const phases: LcpPhase[] = rows.map((r) => ({
    phase: LCP_PHASES[r.subpart!].phase,
    label: r.label ?? r.subpart!,
    ms: Math.round(r.duration!),
    share: Math.round((r.duration! / total) * 100),
  }));
  const longest = rows.reduce((a, b) => (b.duration! > a.duration! ? b : a));
  const out: LcpBreakdown = { phases, biggest: LCP_PHASES[longest.subpart!].phase, recipe: LCP_PHASES[longest.subpart!].recipe };
  if (node?.selector) out.element = node.selector;
  if (node?.snippet) out.snippet = node.snippet;
  const { width, height } = node?.boundingRect ?? {};
  if (width && height) out.box = { width, height };
  if (node?.nodeLabel) out.text = node.nodeLabel;
  return out;
}

function impactOf(savings: Record<string, number>, score: number | null): number {
  let total = 0;
  for (const [metric, value] of Object.entries(savings)) total += (WEIGHT[metric] ?? 0.3) * value;
  // some insights fail with no estimated savings (e.g. a lazy-loaded LCP image): still worth fixing
  if (total === 0 && score !== null) total = (1 - score) * 400;
  return Math.round(total);
}

/**
 * Rank a page that jumps by how much it does. Lighthouse estimates no savings for it, so a CLS of 0.59 and one of 0.03 stood in the same place.
 * On a Docsify site stopping a jump of 0.40 took the score from 65 to 83, while the finding above it, 206 KB of Babel, was worth 2 points.
 * At Google's limit of 0.1 this gives what every page got before.
 */
function shiftImpact(check: string, savings: Record<string, number>, cls: number | undefined): number | undefined {
  return check === "cls-culprits-insight" && !savings.CLS && cls !== undefined ? Math.round(WEIGHT.CLS * cls) : undefined;
}

/**
 * Rank render-blocking files by the time the costliest one holds back first paint, when that is more than
 * Lighthouse's estimate for the whole check. The estimate can be far too low: on Start Bootstrap's Landing Page it
 * was 0 to 150 ms while the blocking files listed 895, 814 and 602 ms, and loading the two from other servers
 * without blocking took first paint from 1.5-1.6 s to 0.9 s (5 runs, twice); on Creative fixing them took it from
 * 1.8 to 1.05 s. The files load side by side, so their times are not added up.
 */
function blockingImpact(check: string, items: FindingItem[], savings: Record<string, number>, score: number | null): number | undefined {
  if (check !== "render-blocking-insight") return undefined;
  const costliest = Math.max(0, ...items.map((i) => i.wastedMs ?? 0));
  if (costliest <= (savings.FCP ?? 0)) return undefined;
  return impactOf({ ...savings, FCP: costliest }, score);
}

/** Waste below this moves a finding with no estimated savings down the list, the less the further. */
const LITTLE_WASTE = 20 * 1024;

/**
 * Rank a check that Lighthouse gives wasted bytes but no time by how many bytes they are. All of them used to count the
 * same: on Start Bootstrap's Grayscale, 6 KB of spaces in the CSS stood level with 622 KB of pictures that were too big.
 */
function wasteImpact(items: FindingItem[], savings: Record<string, number>, score: number | null, device: "mobile" | "desktop"): number | undefined {
  if (Object.keys(savings).length || !items.length || !items.every((i) => i.wastedBytes !== undefined)) return undefined;
  const wasted = items.reduce((sum, i) => sum + i.wastedBytes!, 0);
  const usual = impactOf({}, score);
  if (wasted < LITTLE_WASTE) return Math.round((usual * wasted) / LITTLE_WASTE);
  // a tenth of the time they take to download, as for low-priority pictures (offscreen.ts), and no more than a check
  // with a real estimate of one second
  return Math.max(usual, Math.min(1000, Math.round((wasted * 8) / DOWNLOAD_SPEED[device] / 10)));
}

/**
 * What the caching finding says instead of Lighthouse's savings. Those are for a visitor who comes back; a Lighthouse
 * run is always a first visit, so caching can't move the score or any metric in the report. On HTML5 UP's Forty the
 * check claimed 2.6 s of LCP and was ranked 1st; with a year of caching on every file, 5 runs gave the same 84 and
 * LCP 4.4 s as without.
 */
export const REPEAT_VISITS = "helps people who come back, doesn't change this score";

/** How much slower than this machine Lighthouse takes a phone's processor to be. */
const PHONE_SLOWDOWN = 4;

/**
 * Rank forced layouts by the time they take. Lighthouse gives the check no savings, so it always counted 400: on
 * HTTPX's docs 22 to 50 ms of it stood 1st in 5 of 16 reports, above the stylesheets that held the first paint back
 * by 0.6 s, with a blocking time of 50 ms or less.
 */
function reflowImpact(check: string, items: FindingItem[], savings: Record<string, number>, device: "mobile" | "desktop"): number | undefined {
  if (check !== "forced-reflow-insight" || Object.keys(savings).length || !items.some((i) => i.wastedMs !== undefined)) return undefined;
  const ms = items.reduce((sum, i) => sum + (i.wastedMs ?? 0), 0) * (device === "mobile" ? PHONE_SLOWDOWN : 1);
  return Math.max(10, Math.min(1000, Math.round(ms * WEIGHT.TBT)));
}

/** Whether a redirect is all that document-latency found: the server's answer itself was quick and compressed. */
function onlyRedirects(details: unknown): boolean {
  const points = (details as { items?: Record<string, { value?: boolean }> } | undefined)?.items ?? {};
  const failed = Object.keys(points).filter((key) => points[key]?.value === false);
  return failed.length === 1 && failed[0] === "noRedirects";
}

/** One round trip on the slow 4G Lighthouse simulates for a phone: what a redirect costs a visitor at the least. */
const ROUND_TRIP_MS = 150;

/**
 * A page that was reached through a redirect, on a server that is otherwise quick. "The server is slow to send the
 * page (Est savings of 0 ms)" was wrong twice: nothing about the server is slow, and the fix is to link to the final
 * address. On HTML5 UP's Forty it was ranked 5th because `npx serve` sends /landing.html on to /landing in 1 ms.
 */
function redirectFinding(items: FindingItem[], savings: Record<string, number>, pageUrl: string): Finding {
  return {
    check: "document-latency-insight",
    recipe: "server",
    problem: "The page's address redirects to another one first",
    detail: `link to ${pageUrl} directly`,
    savings,
    impact: Math.max(ROUND_TRIP_MS, Object.keys(savings).length ? impactOf(savings, null) : 0),
    items,
  };
}

/** Turn a Lighthouse result into a vitalsfix report: score, metrics and failing checks, biggest impact first. */
export function toReport(lhr: LighthouseResult, device: "mobile" | "desktop" = "mobile"): Report {
  const findings: Finding[] = [];
  const pageUrl = (lhr.finalDisplayedUrl || lhr.requestedUrl || "").replace(/#.*$/, "");
  for (const ref of lhr.categories.performance.auditRefs) {
    if (ref.group === "metrics" || ref.group === "hidden") continue;
    const audit = lhr.audits[ref.id];
    if (!audit) continue;
    const listed = SHOW_WHEN_LISTED.has(ref.id) && Array.isArray(audit.details?.items) && audit.details.items.length > 0;
    if (!listed) {
      if (audit.score === null || audit.score >= 0.9) continue;
      if (audit.scoreDisplayMode === "informative" || audit.scoreDisplayMode === "notApplicable") continue;
    }
    // it scores badly when the real load was slow, as on a live site; the report says where LCP's time goes at its top
    if (ref.id === "lcp-breakdown-insight") continue;
    const known = CHECKS[ref.id];
    let items = itemsOf(audit.details);
    // after a redirect the page itself is the chain's first step, not a file that waits on another
    if (ref.id === "network-dependency-tree-insight") items = items.filter((i) => i.url !== pageUrl);
    // the only chain was a web app manifest (see isManifest): nothing waits on anything that matters
    if (ref.id === "network-dependency-tree-insight" && !items.length) continue;
    // Chrome kept react.dev's page in one run and not in the next. Without a reason a site can fix there is nothing to do
    if (ref.id === "bf-cache") {
      if (items.length) findings.push({ check: ref.id, recipe: null, problem: "The page is loaded again when a visitor comes back to it with the Back button", detail: REPEAT_VISITS, savings: {}, impact: 10, items });
      continue;
    }
    const savings = Object.fromEntries(Object.entries(audit.metricSavings ?? {}).filter(([, v]) => v > 0));
    const cheap = ref.id === "non-composited-animations" && onlyCheapAnimations(items);
    if (ref.id === "render-blocking-insight") {
      markClickOnly(items);
      markDocsScripts(items, pageUrl);
      markIconScripts(items);
      markOtherServers(items, lhr.finalDisplayedUrl || lhr.requestedUrl || "");
    }
    if (ref.id === "image-delivery-insight") markPictureServers(items);
    const companyOnly = (ref.id === "unused-javascript" || BUILT_BY_OWNER.has(ref.id)) && markCompanyScripts(items);
    const theirs = companyOnly && BUILT_BY_OWNER.has(ref.id);
    const fontShift = ref.id === "cls-culprits-insight" && onlyFontShifts(items);
    if (ref.id === "lcp-discovery-insight") markLcpServer(items, lcpBreakdownOf(lhr)?.snippet, pageUrl);
    if (ref.id === "network-dependency-tree-insight") markRuntimeFetches(items, lhr.finalDisplayedUrl || lhr.requestedUrl || "");
    const lone = ref.id === "network-dependency-tree-insight" ? loneFileNote(items) : undefined;
    const redirected = ref.id === "network-dependency-tree-insight" && !Object.keys(savings).length && onlyRedirectedScript(items);
    if (ref.id === "cache-insight") {
      findings.push({ check: ref.id, recipe: "caching", problem: known.problem, detail: REPEAT_VISITS, savings: {}, impact: markCacheOwners(items, pageUrl) ? 5 : 120, items });
      continue;
    }
    if (ref.id === "document-latency-insight" && onlyRedirects(audit.details)) {
      findings.push(redirectFinding(items, savings, pageUrl));
      continue;
    }
    // most sites give such pictures a size in the CSS (13 of 15 real sites with this finding had a CLS of 0)
    const still = ref.id === "unsized-images" && (metricsOf(lhr).cls ?? 1) < 0.01;
    findings.push({
      check: ref.id,
      recipe: fontShift ? "fonts" : companyOnly ? "third-parties" : known?.recipe ?? null,
      problem: fontShift ? "Text jumps when the web fonts arrive, because the fallback font has other sizes" : known?.problem ?? audit.title,
      detail: cheap ? "only color, corner or visibility changes: cheap, fix last" : still ? NOTHING_MOVED_NOTE : lone ?? (audit.displayValue || undefined),
      savings,
      impact: cheap || lone || still || theirs ? 10 : redirected ? 100 : shiftImpact(ref.id, savings, metricsOf(lhr).cls) ?? blockingImpact(ref.id, items, savings, audit.score) ?? wasteImpact(items, savings, audit.score, device) ?? reflowImpact(ref.id, items, savings, device) ?? (listed && !Object.keys(savings).length ? 200 : impactOf(savings, audit.score)),
      items,
    });
  }
  const requests = requestsOf(lhr);
  for (const own of [fontFormatFinding(requests), iconFontFinding(requests), iconScriptFinding(requests), twiceFinding(requests, device), hydrationFinding(hydrationError(lhr), metricsOf(lhr))]) if (own) findings.push(own);
  findings.sort((a, b) => b.impact - a.impact || Number(b.recipe !== null) - Number(a.recipe !== null));
  return {
    url: lhr.finalDisplayedUrl || lhr.requestedUrl || "",
    measuredAt: lhr.fetchTime || new Date().toISOString(),
    device,
    lighthouseVersion: lhr.lighthouseVersion,
    score: Math.round((lhr.categories.performance.score ?? 0) * 100),
    ...(lhr.categories.performance.score === null ? { noScore: true as const } : {}),
    metrics: metricsOf(lhr),
    ...(lhr.audits["network-requests"] ? { files: weightOf(lhr) } : {}),
    ...(lcpBreakdownOf(lhr) ? { lcp: { ...lcpBreakdownOf(lhr)!, ...(lhr.lcpRedraw ? { redrawn: lhr.lcpRedraw } : {}) } } : {}),
    findings,
  };
}

export interface MetricChange {
  metric: string;
  before?: number;
  after?: number;
  /** after minus before; negative is better for every metric here */
  change?: number;
}

export interface Comparison {
  scoreBefore: number;
  scoreAfter: number;
  /** Which reports have no score (see Report.noScore): then the scores say nothing about faster or slower. */
  noScore?: ("before" | "after")[];
  metrics: MetricChange[];
  /** Which kinds of files the change in page weight came from, biggest first. Left out when none changed. */
  files?: KindChange[];
  fixed: string[];
  added: string[];
  /** true when the score went down by more than the usual run-to-run noise */
  regressed: boolean;
  /**
   * Set when the page got much quicker to show and its layout shift got much worse: the fix probably uncovered a jump
   * that was there before, so undoing it is the wrong advice (see uncoveredShift).
   */
  uncoveredShift?: { faster: "fcp" | "lcp" | "speedIndex"; before: number; after: number; clsBefore: number; clsAfter: number };
  /** Set when the page is no longer drawn by JavaScript: a lower calculated score doesn't show that it got slower. */
  nowInHtml?: true;
  /** Set when the page after the fix has more lazy pictures that only Lighthouse downloads (see Report.lazyAhead). */
  lazyAhead?: LazyAhead;
  /** Ways the two reports were measured differently, which make the comparison unfair (empty when they match). */
  mismatches: string[];
}

/**
 * Differences between how two reports were measured. A phone run against a desktop run, or two different pages,
 * shows a big "improvement" that no fix made.
 */
export function mismatchesOf(before: Report, after: Report): string[] {
  const out: string[] = [];
  if (before.device !== after.device) out.push(`measured as ${before.device} before and ${after.device} after`);
  if (!before.dark !== !after.dark) out.push(`measured in ${before.dark ? "dark" : "light"} mode before and in ${after.dark ? "dark" : "light"} mode after`);
  const [off, offNow] = [before.blocked ?? [], after.blocked ?? []].map((b) => [...b].sort().join(", "));
  if (off !== offNow) {
    const without = (b: string) => (b ? `without ${b}` : "with everything");
    out.push(`measured ${without(off)} before and ${without(offNow)} after: the difference is what those files cost`);
  }
  const way = (r: Report) => (r.throttled ? "with --throttled" : "without --throttled");
  if (!before.throttled !== !after.throttled) out.push(`measured ${way(before)} before and ${way(after)} after`);
  // prerendering an Angular portfolio: 0.6 to 0.8 s as Lighthouse calculates it, 3.1 to 0.7 s with a slowed connection
  if (nowInHtml(before, after) || nowInHtml(after, before)) {
    const [drawn, sent] = before.lcp!.inHtml ? ["after", "before"] : ["before", "after"];
    out.push(`JavaScript draws the page in the ${drawn} report and the server sends it in the ${sent} one: calculated times can leave out the wait for the scripts, so measure both with --throttled`);
  }
  const path = (url: string) => {
    try {
      const u = new URL(url);
      return u.pathname.replace(/\/index\.html?$/i, "/").replace(/\/$/, "") + u.search;
    } catch {
      return url;
    }
  };
  // the host may change (a preview port, or localhost and 127.0.0.1), the page itself shouldn't
  if (path(before.url) !== path(after.url)) out.push(`different pages: ${before.url} before, ${after.url} after`);
  // the arguments the wrong way round turn a fix into "slower than before"
  if (Date.parse(after.measuredAt) < Date.parse(before.measuredAt)) out.push("the second report is older than the first: the order is vitalsfix compare before after");
  const major = (v: string) => v?.split(".")[0];
  if (major(before.lighthouseVersion) !== major(after.lighthouseVersion)) {
    out.push(`different Lighthouse versions (${before.lighthouseVersion} and ${after.lighthouseVersion}), which score differently`);
  }
  for (const [when, r] of [["before", before], ["after", after]] as const) {
    if (r.noScore) out.push(`the ${when} report has no score: the page was still loading at Lighthouse's time limit. Compare first paint and LCP`);
    if (r.devServer) out.push(`the ${when} report was measured on a ${r.devServer}`);
    if (r.missing?.length) out.push(`the ${when} report was measured with ${r.missing.length} of the page's files missing (${r.missing[0].url} answered ${r.missing[0].status})`);
  }
  for (const [when, r] of [["before", before], ["after", after]] as const) {
    for (const u of unsteadyMetrics(r)) {
      const why = u.metric === "lcp" && r.runs!.lcpElements ? " and on which element was the largest" : "";
      out.push(`the ${when} report's ${r.runs!.count} runs disagreed on ${u.metric === "fcp" ? "first paint" : "LCP"} (${spreadText(u.min, u.max)})${why}, so a change that size can be noise`);
    }
    const cls = unsteadyCls(r);
    if (cls) out.push(`the ${when} report's ${r.runs!.count} runs disagreed on layout shift (CLS ${cls.min.toFixed(3)} to ${cls.max.toFixed(3)}), so a change that size can be noise`);
  }
  return out;
}

function spreadText(min: number, max: number) {
  const ms = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
  return `${ms(min)} to ${ms(max)}`;
}

/** Score noise between two Lighthouse runs of an unchanged page is usually within a few points. */
export const NOISE = 3;

/**
 * Whether first paint and LCP can be too good: Lighthouse calculated them, and JavaScript draws the page. Three such apps
 * (Vite with React, Angular's starter, an Angular portfolio) had a first paint of 0.6 to 0.8 s calculated and 1.7 to 3.1 s
 * with a slowed connection.
 */
export const mayLeaveOutScripts = (r: Report): boolean => r.lcp?.inHtml === false && !r.throttled;

export const LEFT_OUT_NOTE = "First paint and LCP are calculated here and can leave that wait out: measure with --throttled to see it";

/**
 * Whether a page shows much sooner but jumps much more than before. Layout shift counts only what moves on screen, so
 * showing a page earlier makes movements count that ran unseen until then. On HTML5 UP's Dimension, no longer hiding
 * the page until it had loaded took the speed index from 4.3 to 1.7 s and CLS from 0.19 to 0.77, and the score from 81
 * to 70; `compare` said to undo it, while keeping it and fixing the jump gave 97.
 */
export function uncoveredShift(before: Report, after: Report): Comparison["uncoveredShift"] {
  const [clsBefore, clsAfter] = [before.metrics.cls, after.metrics.cls];
  if (clsBefore === undefined || clsAfter === undefined || clsAfter < 0.1 || clsAfter - clsBefore < 0.05) return undefined;
  const gains = (["speedIndex", "lcp", "fcp"] as const).flatMap((faster) => {
    const [was, now] = [before.metrics[faster], after.metrics[faster]];
    return was !== undefined && now !== undefined && was - now >= 300 && now <= was * 0.8 ? [{ faster, before: was, after: now }] : [];
  });
  if (!gains.length) return undefined;
  return { ...gains.reduce((a, b) => (b.before - b.after > a.before - a.after ? b : a)), clsBefore, clsAfter };
}

/** Whether JavaScript drew the page in the first report and the server sends it in the second, with calculated times. */
const nowInHtml = (first: Report, second: Report) => mayLeaveOutScripts(first) && !second.throttled && second.lcp?.inHtml === true;

export function compare(before: Report, after: Report): Comparison {
  const metrics: MetricChange[] = (Object.keys(METRIC_IDS) as (keyof Metrics)[]).map((m) => {
    const b = before.metrics[m];
    const a = after.metrics[m];
    return { metric: m, before: b, after: a, change: a !== undefined && b !== undefined ? round(a - b, m === "cls" ? 3 : 0) : undefined };
  });
  const files = kindChanges(before.files, after.files);
  const uncovered = uncoveredShift(before, after);
  const noScore = ([["before", before], ["after", after]] as const).flatMap(([when, r]) => (r.noScore ? [when] : []));
  const was = new Set(before.findings.map((f) => f.check));
  const now = new Set(after.findings.map((f) => f.check));
  return {
    scoreBefore: before.score,
    scoreAfter: after.score,
    metrics,
    ...(files.length ? { files } : {}),
    fixed: [...was].filter((c) => !now.has(c)),
    added: [...now].filter((c) => !was.has(c)),
    ...(noScore.length ? { noScore } : {}),
    regressed: !noScore.length && after.score < before.score - NOISE,
    ...(uncovered ? { uncoveredShift: uncovered } : {}),
    ...(nowInHtml(before, after) ? { nowInHtml: true as const } : {}),
    ...(after.lazyAhead && after.lazyAhead.bytes > (before.lazyAhead?.bytes ?? 0) ? { lazyAhead: after.lazyAhead } : {}),
    mismatches: mismatchesOf(before, after),
  };
}
