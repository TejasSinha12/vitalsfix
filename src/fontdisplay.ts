import { DOWNLOAD_SPEED, type Finding, type FindingItem, type LcpBreakdown } from "./findings.js";
import { iconSetOf } from "./iconfont.js";
import type { PageRequest } from "./prefetch.js";

/** A web font whose text stays invisible until its file has arrived (for up to 3 seconds). */
export interface HidingFont {
  family: string;
  /** What the @font-face says: "block", "auto", or undefined when it says nothing, which means auto. */
  display?: string;
  request: PageRequest;
}

const fileName = (url: string) => url.split(/[?#]/)[0].split("/").pop() ?? "";

/**
 * The fonts this page downloaded whose @font-face hides the text while it waits. Lighthouse measures that wait on the
 * real load, where a server on this machine sends a 180 KB font in a few milliseconds, so it finds nothing on a
 * local build and gives no savings. On Scrapy's docs (Sphinx, Read the Docs theme) changing `block` to `swap` alone took
 * the score from 82 to 98 and LCP from 4.7 s to 1.8 s. Icon fonts are left out: a letter in place of an icon is worse
 * than a gap. The file is matched by its name, since the CSS was put together from several addresses.
 */
export function hidingFonts(css: string, requests: PageRequest[]): HidingFont[] {
  const found = new Map<string, HidingFont>();
  for (const [, rule] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
    const family = /font-family\s*:\s*["']?([^;"']+)/i.exec(rule)?.[1].trim();
    if (!family) continue;
    const display = /font-display\s*:\s*([a-z]+)/i.exec(rule)?.[1].toLowerCase();
    for (const [, url] of rule.matchAll(/\burl\s*\(\s*["']?([^"')]+)/gi)) {
      const name = fileName(url);
      const request = !url.startsWith("data:") && !iconSetOf(url) && requests.find((r) => r.resourceType === "Font" && fileName(r.url) === name);
      if (!request) continue;
      // of two rules for the same file the later one counts, as in the browser
      if (display && display !== "block" && display !== "auto") found.delete(request.url);
      else found.set(request.url, { family, display, request });
    }
  }
  return [...found.values()];
}

/**
 * A finding for fonts that hide their text. It counts for the time the files take on the simulated connection, in full when
 * the largest element is text, which can't be drawn before its font. Undefined for none, or under 10 KB together.
 */
export function hidingFontsFinding(fonts: HidingFont[], lcp: LcpBreakdown | undefined, device: "mobile" | "desktop"): Finding | undefined {
  const total = fonts.reduce((sum, f) => sum + (f.request.transferSize ?? 0), 0);
  if (total < 10_000) return undefined;
  const items: FindingItem[] = fonts
    .map(({ family, display, request }) => ({ url: request.url, bytes: request.transferSize, note: `${family}, ${display ? `font-display: ${display}` : "no font-display"}` }))
    .sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));
  const imageFirst = /^<(img|picture|video|svg|canvas)\b/i.test(lcp?.snippet ?? "");
  return {
    check: "font-display-insight",
    recipe: "fonts",
    problem: "Text stays invisible while web fonts load",
    detail: `${items.length} font${items.length > 1 ? "s" : ""}, ${Math.round(total / 1024)} KB to wait for`,
    savings: {},
    impact: Math.round(((total * 8) / DOWNLOAD_SPEED[device]) * (imageFirst ? 0.4 : 1)),
    items,
  };
}

/** The note on a chain that ends in a font the text doesn't wait for (see rankFontChain). */
export const SWAP_FONT_NOTE = "a stylesheet, then a font its text is shown without (font-display: swap): fix last";

/**
 * Put a request chain last when it is one stylesheet the page links itself and then a font that doesn't hide its text. The
 * font is always found through the CSS, so every page with a web font has this chain; with `swap` the text is already on
 * screen. It stood 2nd on Scrapy's docs with the fonts fixed, where preloading the fonts did not make LCP sooner.
 */
export function rankFontChain(findings: Finding[], css: string, hiding: HidingFont[]): void {
  const chain = findings.find((f) => f.check === "network-dependency-tree-insight");
  if (!chain || Object.keys(chain.savings).length || chain.items.length !== 2 || chain.items.some((i) => i.note)) return;
  const [sheet, font] = chain.items.map((i) => i.url ?? "");
  if (!/\.css$/i.test(fileName(sheet)) || !/\.(woff2?|ttf|otf)$/i.test(fileName(font)) || iconSetOf(font)) return;
  if (hiding.some((h) => h.request.url === font) || !css.includes(fileName(font))) return;
  chain.impact = 10;
  chain.detail = SWAP_FONT_NOTE;
}
