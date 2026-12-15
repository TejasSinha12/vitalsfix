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

/** The icon set a font request belongs to, or undefined for a text font. */
export function iconSetOf(url: string): string | undefined {
  const path = url.split(/[?#]/)[0];
  return ICON_SETS.find(([pattern]) => pattern.test(path))?.[1];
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
    items.push({ note: `${set}: ${request.url}`, url: request.url, bytes });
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
