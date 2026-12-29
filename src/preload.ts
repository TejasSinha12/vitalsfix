import type { PageOptions } from "./lighthouse.js";
import { withPage } from "./browser.js";
import type { Finding, FindingItem } from "./findings.js";
import type { PageRequest } from "./prefetch.js";

/** A `<link rel="preload">` tag in the page's HTML. */
export interface PreloadLink {
  url: string;
  /** the `as` value: font, image, style, script... */
  as?: string;
  /** whether the tag has a crossorigin attribute (fonts need one, or the preload isn't used) */
  crossorigin: boolean;
}

/** The `<link rel="preload">` tags in the HTML, with absolute addresses. modulepreload and prefetch are left out. */
export function preloadLinks(html: string, pageUrl: string): PreloadLink[] {
  const out = new Map<string, PreloadLink>();
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = /\srel\s*=\s*["']?([^"'>]+)/i.exec(tag)?.[1] ?? "";
    if (!rel.toLowerCase().split(/\s+/).includes("preload")) continue;
    const href = /\shref\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1];
    if (!href) continue;
    let url: string;
    try {
      url = new URL(href.replace(/&amp;/g, "&"), pageUrl).href;
    } catch {
      continue;
    }
    const as = /\sas\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1]?.toLowerCase();
    if (!out.has(url)) out.set(url, { url, as, crossorigin: /\scrossorigin\b/i.test(tag) });
  }
  return [...out.values()];
}

/** An @font-face rule the page has, its file addresses, and whether the page drew text with it. */
export interface FontFaceUse {
  urls: string[];
  /** FontFace.status: "unloaded" means no text on the page needed it; "unknown" when no FontFace matched the rule */
  status: string;
  /** what the font is called in the CSS, with its style and weight: "Lora, italic, 400 to 700" */
  name?: string;
}

/** What Chrome saw after loading the page: its @font-face rules and the console's warnings about preloads. */
export interface PreloadUse {
  faces: FontFaceUse[];
  warnings: string[];
}

/** One preload the page didn't use, and why. */
export interface UnusedPreload extends PreloadLink {
  reason: "no-text" | "crossorigin" | "not-used";
  /** for a font: what the CSS calls it, as builds such as Next.js name the file f36d61f2f30b50ce-s.p.woff2 */
  font?: string;
}

const NOT_USED = /^The resource (\S+) was preloaded using link preload but not used/;
const CREDENTIALS = /^A preload for '([^']+)' is found, but is not used because the request credentials mode does not match/;

/**
 * Which preloads the page didn't use. A font is unused when every @font-face rule that lists its file stayed
 * "unloaded": no text on the page is in that family, weight and style (an italic font on a page without italics).
 * Chrome doesn't warn about those, because the browser can't know the font won't be needed later. For the rest,
 * Chrome's own console warnings say it: a preload without the crossorigin attribute a font request needs is
 * downloaded a second time, and any other preload the page didn't use within 3 seconds of loading is wasted.
 */
export function unusedPreloads(links: PreloadLink[], use: PreloadUse): UnusedPreload[] {
  const warned = (pattern: RegExp) => new Set(use.warnings.map((w) => pattern.exec(w)?.[1]).filter(Boolean) as string[]);
  const notUsed = warned(NOT_USED);
  const credentials = warned(CREDENTIALS);
  const out: UnusedPreload[] = [];
  for (const link of links) {
    const faces = use.faces.filter((f) => f.urls.includes(link.url) && f.status !== "unknown");
    if (link.as === "font" && faces.length && faces.every((f) => f.status === "unloaded")) {
      const font = faces.find((f) => f.name)?.name;
      out.push({ ...link, reason: "no-text", ...(font ? { font } : {}) });
    } else if (credentials.has(link.url)) {
      out.push({ ...link, reason: "crossorigin" });
    } else if (notUsed.has(link.url)) {
      out.push({ ...link, reason: "not-used" });
    }
  }
  return out;
}

/**
 * Runs in the page: every @font-face rule in a stylesheet the page can read (same origin), with the status of the
 * FontFace it made. Stylesheets from other sites (Google Fonts) can't be read; their fonts count as unknown.
 */
function readFontFaces(): FontFaceUse[] {
  const norm = (s: string | null | undefined) => (s ?? "").replace(/["']/g, "").trim().toLowerCase();
  const weight = (s: string) => ({ normal: "400", bold: "700" } as Record<string, string>)[norm(s)] ?? (norm(s) || "400");
  const range = (s: string) => norm(s).replace(/\s+/g, "") || "u+0-10ffff";
  const key = (family: string, style: string, w: string, r: string) =>
    [norm(family), norm(style) || "normal", weight(w), range(r)].join("|");
  const statuses = new Map<string, string[]>();
  document.fonts.forEach((f) => {
    const k = key(f.family, f.style, f.weight, f.unicodeRange);
    statuses.set(k, [...(statuses.get(k) ?? []), f.status]);
  });
  const out: FontFaceUse[] = [];
  const visit = (rules: CSSRuleList, base: string) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSFontFaceRule) {
        const s = rule.style;
        const urls = [...s.getPropertyValue("src").matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].flatMap((m) => {
          try {
            return [new URL(m[1], base).href];
          } catch {
            return [];
          }
        });
        const found = statuses.get(key(s.getPropertyValue("font-family"), s.getPropertyValue("font-style"),
          s.getPropertyValue("font-weight"), s.getPropertyValue("unicode-range")));
        const status = !found ? "unknown" : found.some((x) => x !== "unloaded") ? found.find((x) => x !== "unloaded")! : "unloaded";
        const style = norm(s.getPropertyValue("font-style"));
        const w = weight(s.getPropertyValue("font-weight")).replace(/\s+/, " to ");
        const name = [s.getPropertyValue("font-family").replace(/["']/g, "").trim(), ...(style && style !== "normal" ? [style] : []), w].join(", ");
        out.push({ urls, status, name });
      } else if (rule instanceof CSSImportRule && rule.styleSheet) {
        try {
          visit(rule.styleSheet.cssRules, rule.styleSheet.href ?? base);
        } catch {}
      } else if ("cssRules" in rule) {
        visit((rule as CSSGroupingRule).cssRules, base);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      visit(sheet.cssRules, sheet.href ?? document.baseURI);
    } catch {
      // a stylesheet from another site
    }
  }
  return out;
}

/**
 * Load the page once more in headless Chrome, at the size Lighthouse used, and see which preloads it used. Chrome
 * warns about an unused preload 3 seconds after the page's load event, so this waits 3.5 seconds after it.
 */
export async function inspectPreloads(url: string, options: PageOptions = {}): Promise<PreloadUse> {
  return withPage(options, async (page) => {
    const warnings: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "warn") warnings.push(message.text());
    });
    await page.goto(url, { waitUntil: "load", timeout: 60_000 });
    await new Promise((done) => setTimeout(done, 3500));
    return { faces: await page.evaluate(readFontFaces), warnings };
  });
}

const REASONS: Record<UnusedPreload["reason"], string> = {
  "no-text": "no text on this page uses this font",
  crossorigin: "preloaded without crossorigin, so the browser downloads it a second time",
  "not-used": "not used within 3 seconds of the page loading",
};

/**
 * A finding for preloaded files the page didn't use. A preload starts at once with high priority, so it takes
 * bandwidth from the files the page needs first (the LCP image, the CSS). The Hugo docs home page preloaded its
 * italic font and showed no italic text. Undefined when every preload was used.
 */
export function unusedPreloadFinding(unused: UnusedPreload[], requests: PageRequest[]): Finding | undefined {
  if (!unused.length) return undefined;
  let total = 0;
  const items: FindingItem[] = unused.map((p) => {
    const bytes = Math.max(0, ...requests.filter((r) => r.url === p.url).map((r) => r.transferSize ?? 0));
    total += bytes;
    return { url: p.url, note: REASONS[p.reason] + (p.font ? `: ${p.font}` : ""), ...(bytes ? { bytes } : {}) };
  });
  items.sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));
  const kb = Math.round(total / 1024);
  return {
    check: "unused-preload",
    // most unused preloads are fonts; a stylesheet or script preload belongs with the page's other extra bytes
    recipe: unused.every((p) => p.as === "font") ? "fonts" : "page-weight",
    problem: "Files are preloaded that this page doesn't use",
    detail: `${items.length} file${items.length > 1 ? "s" : ""}${kb ? `, ${kb} KB` : ""}`,
    savings: {},
    impact: 100 + Math.min(200, Math.round(total / 1000)),
    items,
  };
}
