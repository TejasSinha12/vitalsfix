import type { Finding, FindingItem } from "./findings.js";
import { iconSetOf } from "./iconfont.js";

/** Names CSS can ask for that never need an @font-face: generic families and fonts every system has or picks. */
const BUILT_IN = new Set([
  "serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-serif", "ui-sans-serif", "ui-monospace",
  "ui-rounded", "math", "emoji", "fangsong", "-apple-system", "blinkmacsystemfont", "inherit", "initial", "unset",
  "revert", "revert-layer", "var",
]);

/** A family name as the browser compares it: no quotes, spaces squashed, case ignored. */
function clean(name: string): string {
  return name.trim().replace(/^["']|["']$/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

/** The same name with spaces, dashes and underscores removed: "Montserrat Variable" and "MontserratVariable" meet. */
function squash(name: string): string {
  return name.replace(/[\s_-]+/g, "");
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Family names declared with @font-face, as written (first spelling kept). */
export function declaredFamilies(css: string): string[] {
  const out = new Map<string, string>();
  for (const block of stripComments(css).matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
    const name = /font-family\s*:\s*([^;]+)/i.exec(block[1])?.[1];
    if (name) out.set(clean(name), name.trim().replace(/^["']|["']$/g, ""));
  }
  return [...out.values()];
}

/**
 * Family names the CSS asks for: every `font-family` and `font` value outside @font-face, and custom properties whose
 * value is a font list (`--font-sans: "Inter Variable", sans-serif`, as Tailwind and most themes write them).
 * Generic and system names are left out.
 */
export function usedFamilies(css: string): string[] {
  const text = stripComments(css).replace(/@font-face\s*\{[^}]*\}/gi, "");
  const out = new Map<string, string>();
  const add = (list: string) => {
    for (const part of list.split(",")) {
      const name = part.trim().replace(/^["']|["']$/g, "").trim();
      if (!name || BUILT_IN.has(name.toLowerCase()) || /[(){}]/.test(name)) continue;
      out.set(clean(name), name);
    }
  };
  for (const m of text.matchAll(/(?:^|[;{\s"'])font-family\s*:\s*([^;}]+)/gi)) add(m[1].replace(/!important/i, ""));
  // `font: 700 1rem/1.5 "Inter", sans-serif`: the family list starts after the size
  for (const m of text.matchAll(/(?:^|[;{\s])font\s*:\s*([^;}]+)/gi)) {
    const families = /(?:[\d.]+(?:px|r?em|%|pt|vw|vh|ch)|(?:xx?-)?(?:small|large)|medium|larger|smaller)(?:\s*\/\s*[\w.%]+)?\s+(.+)$/.exec(m[1].trim())?.[1];
    if (families) add(families);
  }
  // custom properties that hold a font list (they mention a generic family or a quoted name and a comma)
  for (const m of text.matchAll(/--[\w-]*font[\w-]*\s*:\s*([^;}]+)/gi)) {
    if (/,/.test(m[1]) || /["']/.test(m[1])) add(m[1]);
  }
  return [...out.values()];
}

export interface FontNameProblems {
  /** CSS asks for one name, the @font-face is called something almost the same: the font never loads. */
  misspelled: { asked: string; declared: string }[];
  /** @font-face rules no CSS on the page asks for: sent and parsed for nothing (unless another page uses them). */
  unused: string[];
}

/**
 * Compare the @font-face names with the names the CSS asks for. A name that only differs in spaces, dashes or case
 * ("MontserratVariable" for "Montserrat Variable") is a typo that silently drops the font: the browser keeps the
 * fallback and nothing warns. Found on Gatsby's blog starter, where the unused font's CSS was inlined in every page.
 */
export function fontNameProblems(css: string, html = ""): FontNameProblems {
  const declared = declaredFamilies(css);
  const used = usedFamilies(css + "\n" + inlineStyles(html));
  const usedClean = new Set(used.map(clean));
  const misspelled: FontNameProblems["misspelled"] = [];
  const unused: string[] = [];
  for (const name of declared) {
    if (usedClean.has(clean(name))) continue;
    const near = used.find((u) => squash(clean(u)) === squash(clean(name)));
    if (near) misspelled.push({ asked: near, declared: name });
    else unused.push(name);
  }
  return { misspelled, unused };
}

/** The style="" attributes of an HTML page, joined as CSS declarations. */
function inlineStyles(html: string): string {
  return [...html.matchAll(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => (m[1] ?? m[2]).replace(/&quot;/g, '"')).join(";\n");
}

/** The CSS in an HTML page's <style> tags. */
export function styleTags(html: string): string {
  return [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n");
}

/** Addresses of the stylesheets an HTML page links, resolved against the page address. */
export function stylesheetLinks(html: string, pageUrl: string): string[] {
  const out: string[] = [];
  for (const tag of html.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = tag[0];
    const rel = /\srel\s*=\s*["']?([^"'>]+)/i.exec(attrs)?.[1] ?? "";
    // a preload with onload="this.rel='stylesheet'" is a stylesheet too
    if (!/\bstylesheet\b/i.test(rel) && !(/\bpreload\b/i.test(rel) && /\sas\s*=\s*["']?style/i.test(attrs))) continue;
    const href = /\shref\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1];
    if (!href) continue;
    try {
      out.push(new URL(href.replace(/&amp;/g, "&"), pageUrl).href);
    } catch {
      // not an address
    }
  }
  return [...new Set(out)];
}

/**
 * Asked as Chrome, since Google Fonts sends each browser its own CSS: with no user agent it points to .ttf files, so
 * the italic Lato on Start Bootstrap's Landing Page didn't match the .woff2 file Chrome downloaded.
 */
export const CHROME_UA =
  "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36";

/** A stylesheet another one asks for with `@import`, and the address of the one that asks (the page for a <style> tag). */
export interface CssImport {
  url: string;
  from: string;
}

/** The addresses a stylesheet asks for with `@import`. Only those before its first rule count, as in the browser. */
export function cssImports(css: string, base: string): string[] {
  const out: string[] = [];
  let rest = stripComments(css).trimStart();
  // @charset and @layer may come before or between imports; an address may hold ";" (Google Fonts' wght@400;700)
  for (;;) {
    const skip = /^@(?:charset|layer)\b[^;{]*;\s*/i.exec(rest);
    if (skip) {
      rest = rest.slice(skip[0].length);
      continue;
    }
    const m = /^@import\s*(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]*))\s*\)|"([^"]*)"|'([^']*)')[^;]*(?:;\s*|$)/i.exec(rest);
    if (!m) break;
    const href = m.slice(1).find(Boolean);
    if (href) {
      try {
        out.push(new URL(href, base).href);
      } catch {
        // not an address
      }
    }
    rest = rest.slice(m[0].length);
  }
  return out;
}

/** How many stylesheets of a page are read, and how deep `@import` is followed. */
const MAX_SHEETS = 15;
const MAX_IMPORT_DEPTH = 3;

/**
 * The page's own CSS: its <style> tags and the stylesheets it links (at most 15 files, each under 2 MB), with the
 * stylesheets those ask for through `@import`. Font CSS from other sites (Google Fonts) is fetched too, since it
 * holds the @font-face rules: HTML5 UP's templates get both Google Fonts and Font Awesome with `@import` in main.css,
 * so without following it none of the font checks saw a single @font-face.
 */
export async function pageStyles(html: string, pageUrl: string, timeoutMs = 10_000): Promise<{ css: string; imports: CssImport[]; sheets: Map<string, string> }> {
  const sheets = new Map<string, string>();
  const imports: CssImport[] = [];
  const seen = new Set<string>();
  const follow = async (css: string, base: string, depth: number): Promise<string> => {
    const parts: string[] = [];
    for (const url of cssImports(css, base)) {
      if (!imports.some((i) => i.url === url)) imports.push({ url, from: base });
      if (depth < MAX_IMPORT_DEPTH) parts.push(await read(url, depth + 1));
    }
    return [...parts, css].join("\n");
  };
  const read = async (href: string, depth: number): Promise<string> => {
    if (seen.has(href) || seen.size >= MAX_SHEETS) return "";
    seen.add(href);
    try {
      const res = await fetch(href, { headers: { "user-agent": CHROME_UA }, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) return "";
      const text = await res.text();
      if (text.length < 2_000_000) sheets.set(href, text);
      return text.length < 2_000_000 ? await follow(text, href, depth) : "";
    } catch {
      return ""; // a stylesheet that does not load is not this check's business
    }
  };
  const parts = [await follow(styleTags(html), pageUrl, 0)];
  for (const href of stylesheetLinks(html, pageUrl)) parts.push(await read(href, 0));
  return { css: parts.join("\n"), imports, sheets };
}

/** The note on a request-chain step that a stylesheet asks for with `@import`. */
export const IMPORT_NOTE = "found through @import in";

/**
 * Mark the steps of a request chain that a stylesheet asks for with `@import`: the browser can't start them before
 * that stylesheet has arrived. A `<link>` for each in the HTML starts them all at once.
 */
export function markImports(items: FindingItem[], imports: CssImport[]): void {
  for (const item of items) {
    const found = !item.note && imports.find((i) => i.url === item.url);
    if (!found) continue;
    const file = new URL(found.from).pathname.split("/").pop();
    item.note = `${IMPORT_NOTE} ${file && file.endsWith(".css") ? file : "a <style> tag"}: link it in the HTML so it starts right away`;
  }
}

/** A @font-face rule that changes the sizes of the font it names: a fallback sized like a web font. */
const SIZE_OVERRIDE = /\b(size-adjust|ascent-override|descent-override|line-gap-override)\s*:/i;

/**
 * The @font-face families in the CSS, split into web fonts (downloaded with `src: url(...)`) and sized fallbacks
 * (a local font with size-adjust or ascent-override, as Capsize, next/font and Fontaine write them). Icon fonts (Font
 * Awesome, Material Icons) are left out: their glyphs are icons, no fallback can be sized like them.
 */
export function fontFaces(css: string): { web: string[]; sized: string[] } {
  const web = new Map<string, string>();
  const sized = new Map<string, string>();
  for (const block of stripComments(css).matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
    const raw = /font-family\s*:\s*([^;]+)/i.exec(block[1])?.[1];
    if (!raw) continue;
    const name = raw.trim().replace(/^["']|["']$/g, "");
    if (SIZE_OVERRIDE.test(block[1])) sized.set(clean(name), name);
    else {
      const urls = [...block[1].matchAll(/\burl\s*\(\s*["']?([^"')]+)/gi)].map((m) => m[1]);
      if (urls.length && !urls.some((u) => iconSetOf(u))) web.set(clean(name), name);
    }
  }
  for (const key of sized.keys()) web.delete(key);
  return { web: [...web.values()], sized: [...sized.values()] };
}

/**
 * What the page's CSS says about the fix for text that jumps when web fonts arrive: whether it has sized fallbacks
 * at all, which web fonts have none (matched by name: "Lora Fallback" or "fallback-lora" is Lora's), or,
 * when every web font has one, that the font-family lists or the sizes are the next thing to check. On
 * beautiful-jekyll, swap with no fallbacks gave CLS 0.099-0.116; sized fallbacks for both fonts gave 0.002-0.004.
 */
export function fallbackNote(css: string): string | undefined {
  const { web, sized } = fontFaces(css);
  if (!web.length) return undefined;
  if (!sized.length) {
    return "No @font-face in the page's CSS sets size-adjust or ascent-override, so the fallback font has other sizes than the web font: add a sized fallback for each web font (fonts recipe, step 5)";
  }
  // next/font names them "__Inter_Fallback_a1b2c3" for "__Inter_a1b2c3": the name with "fallback" taken out
  // declared but never asked for: a font-family list has to name the fallback right after its web font
  const used = new Set(usedFamilies(css).map(clean));
  if (!sized.some((n) => used.has(clean(n)))) {
    return `The page has sized fallbacks (${sized.map((n) => `"${n}"`).join(", ")}) but no font-family list names them: put each right after its web font, e.g. font-family: '${web[0]}', '${sized[0]}', serif`;
  }
  const sizedKeys = sized.map((n) => squash(clean(n)).replace("fallback", ""));
  const missing = web.filter((n) => !sizedKeys.some((k) => k.includes(squash(clean(n)))));
  if (missing.length) {
    return `No sized fallback for ${missing.map((n) => `"${n}"`).join(", ")} (the page has ${sized.map((n) => `"${n}"`).join(", ")}): add one for each (fonts recipe, step 5)`;
  }
  return `Every web font has a sized fallback (${sized.map((n) => `"${n}"`).join(", ")}), but text still moved: check each font-family list puts the fallback right after its web font, and that its sizes were made from that font`;
}

/** A finding for the font names that don't match, or undefined when they all do. */
export function fontNameFinding(problems: FontNameProblems): Finding | undefined {
  if (!problems.misspelled.length) return undefined;
  const items: FindingItem[] = problems.misspelled.map(({ asked, declared }) => ({
    note: `CSS asks for "${asked}" but the @font-face is called "${declared}", so the font never loads`,
  }));
  for (const name of problems.unused) items.push({ note: `@font-face "${name}" is not used by this page's CSS` });
  return {
    check: "font-family-mismatch",
    recipe: "fonts",
    problem: "A font name in the CSS doesn't match its @font-face, so the font never loads",
    savings: {},
    impact: 150,
    items,
  };
}
