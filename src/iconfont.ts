import type { Finding, FindingItem } from "./findings.js";
import type { PageRequest } from "./prefetch.js";

/** Icon font sets, by the file names their packages ship (or the address Google Fonts serves them from). */
const ICON_SETS: [RegExp, string][] = [
  // Font Awesome 5-6 (fa-solid-900, fa-brands-400, fa-regular-400, Pro styles) and 4 (fontawesome-webfont)
  [/\/fa-(?:solid|regular|brands|light|thin|duotone|sharp-[a-z]+)-\d{3}\.[a-z0-9]+$/i, "Font Awesome"],
  [/\/fontawesome-webfont\.[a-z0-9]+$/i, "Font Awesome"],
  [/\/la-(?:solid|regular|brands)-\d{3}\.[a-z0-9]+$/i, "Line Awesome"],
  [/fonts\.gstatic\.com\/s\/material(?:icons|symbols)/i, "Material Icons"],
  [/\/material-?(?:icons|symbols)[^/]*\.[a-z0-9]+$/i, "Material Icons"],
  [/\/bootstrap-icons\.[a-z0-9]+$/i, "Bootstrap Icons"],
  [/\/glyphicons-halflings-regular\.[a-z0-9]+$/i, "Glyphicons"],
  [/\/ionicons\.[a-z0-9]+$/i, "Ionicons"],
  [/\/remixicon\.[a-z0-9]+$/i, "Remix Icon"],
  [/\/tabler-icons[^/]*\.[a-z0-9]+$/i, "Tabler Icons"],
  [/\/boxicons\.[a-z0-9]+$/i, "Boxicons"],
  [/\/(?:icomoon|fontello)\.[a-z0-9]+$/i, "custom icon font (IcoMoon or Fontello)"],
];

/**
 * The hash bundlers put in a file's name: fa-solid-900-MIABT3M5.woff2 (Angular, Vite), fa-solid-900.7a5aa5ab.woff2 (webpack,
 * Next.js) or fa-solid-900.BV3CbEM2.woff2 (Astro).
 */
const BUILD_HASH = [/[-.][\w-]{8}(?=\.[a-z0-9]+$)/i, /\.[0-9a-f]{8,32}(?=\.[a-z0-9]+$)/];

/** The icon set a font request belongs to, or undefined for a text font. */
export function iconSetOf(url: string): string | undefined {
  const path = url.split(/[?#]/)[0];
  const names = [path, ...BUILD_HASH.map((hash) => path.replace(hash, ""))];
  return ICON_SETS.find(([pattern]) => names.some((name) => pattern.test(name)))?.[1];
}

/** Below this many bytes of icon fonts, cutting them down isn't worth a build step. */
export const ICON_FONT_MIN_BYTES = 20_000;

/**
 * A finding for icon fonts that hold far more icons than a page shows. Font Awesome's solid and brands fonts are
 * 153 KB and 115 KB as WOFF2, with about 2,000 icons, for a site that shows a dozen. Lighthouse doesn't flag them:
 * they are compressed and cached like any font. But they download alongside the text fonts the LCP waits for. On
 * beautiful-jekyll, keeping only the 14 icons the site uses (274 KB -> 3 KB) took the home page from 85 to 95 and its
 * LCP from 4.4 s to 2.9 s, measured twice. Undefined when the page loads under 20 KB of icon fonts.
 */
export function iconFontFinding(requests: PageRequest[]): Finding | undefined {
  const items: FindingItem[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const request of requests) {
    if (request.url.startsWith("data:") || seen.has(request.url)) continue;
    if (request.resourceType && request.resourceType !== "Font") continue;
    const set = iconSetOf(request.url);
    if (!set) continue;
    seen.add(request.url);
    const bytes = request.transferSize ?? 0;
    total += bytes;
    items.push({ note: set, url: request.url, bytes });
  }
  if (!items.length || total < ICON_FONT_MIN_BYTES) return undefined;
  items.sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));
  return {
    check: "icon-font",
    recipe: "fonts",
    problem: "Icon fonts with thousands of icons are downloaded for the few this page shows",
    detail: `${items.length} icon font${items.length > 1 ? "s" : ""}, ${Math.round(total / 1024)} KB`,
    savings: {},
    impact: 100 + Math.min(300, Math.round(total / 1000)),
    items,
  };
}

/**
 * Icon scripts that hold every icon of their set, by file name: Font Awesome's SVG + JS files (all.js is 1.4 MB,
 * about 2,000 icons as SVG paths in JavaScript), Feather's and Lucide's browser builds. Scripts that fetch each icon
 * when it is used (Ionicons, Iconify) are left out.
 */
const ICON_SCRIPTS: [RegExp, string][] = [
  [/(?:font-?awesome|fortawesome).*\/(?:all|solid|regular|brands|light|thin|duotone|sharp-[a-z]+)(?:\.min)?\.js$/i, "Font Awesome"],
  [/\/feather(?:\.min)?\.js$/i, "Feather"],
  [/\/lucide(?:\.min)?\.js$/i, "Lucide"],
];

/** The icon set a script request holds whole, or undefined for any other script. */
export function iconScriptOf(url: string): string | undefined {
  const path = url.split(/[?#]/)[0];
  return ICON_SCRIPTS.find(([pattern]) => pattern.test(path))?.[1];
}

/**
 * Font Awesome's core and its icons bundled into one file named like the core, as Sphinx's pydata theme has it
 * (`scripts/fontawesome.js`, 1.5 MB). The core alone is about 20 KB to download, so only a big one holds a whole set.
 */
const BUNDLED_ICONS = /\/fontawesome(?:\.min)?\.js$/i;
const BUNDLED_MIN_BYTES = 100 * 1024;

/** The note on an icon script on a page that downloads the same set as fonts, where the icons show without it. */
export const ICONS_TWICE_NOTE = "and the same icons come as fonts too: leave this script out";

/** The note on an icon script that blocks the page. */
export const ICON_SCRIPT_NOTE = "every icon of the set, as a script: draw the few this page shows as SVG instead";

/** Mark blocking icon scripts. Before "from another server": a copy of 520 KB of icons on the own site still blocks. */
export function markIconScripts(items: FindingItem[]): void {
  for (const item of items) if (!item.note && item.url && iconScriptOf(item.url)) item.note = ICON_SCRIPT_NOTE;
}

/**
 * A finding for icon scripts that carry every icon of their set. Font Awesome's SVG + JS version is linked in the
 * `<head>` by Start Bootstrap's templates and by Font Awesome's own instructions: on Agency, all.js was 534 KB to
 * download and blocked the page for 3.8 s, for 10 icons. Drawing those icons as SVG at build time took the page from
 * 64 to 82, the first paint from 4.5 s to 1.5 s and LCP from 7.9 s to 4.8 s. Lighthouse shows the script as
 * render-blocking, but not that nearly all of it is icons the page never shows. Undefined under 20 KB.
 */
export function iconScriptFinding(requests: PageRequest[]): Finding | undefined {
  const items: FindingItem[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const request of requests) {
    if (seen.has(request.url)) continue;
    if (request.resourceType && request.resourceType !== "Script") continue;
    const bytes = request.transferSize ?? 0;
    const bundled = bytes >= BUNDLED_MIN_BYTES && BUNDLED_ICONS.test(request.url.split(/[?#]/)[0]) ? "Font Awesome" : undefined;
    const set = iconScriptOf(request.url) ?? bundled;
    if (!set) continue;
    seen.add(request.url);
    total += bytes;
    const twice = requests.some((r) => r.resourceType !== "Script" && iconSetOf(r.url) === set);
    items.push({ note: twice ? `${set}, ${ICONS_TWICE_NOTE}` : set, url: request.url, bytes });
  }
  if (!items.length || total < ICON_FONT_MIN_BYTES) return undefined;
  items.sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));
  return {
    check: "icon-script",
    recipe: "fonts",
    problem: "An icon script with every icon in the set is downloaded for the few this page shows",
    detail: `${items.length} icon script${items.length > 1 ? "s" : ""}, ${Math.round(total / 1024)} KB`,
    savings: {},
    impact: 100 + Math.min(300, Math.round(total / 1000)),
    items,
  };
}
