import type { Finding, FindingItem } from "./findings.js";
import { iconSetOf } from "./iconfont.js";
import type { PageRequest } from "./prefetch.js";

/**
 * Icons written as empty `<i>` tags pull in the italic font. `<i>` is italic by default, and even with no text in
 * it the browser loads the element's own font, in italic, to lay out its line. Icon CSS such as Font Awesome's sets
 * `font-style: normal` on the icon element itself; Bootstrap Icons sets it only on the `::before` that draws the
 * glyph, so the italic file of the page's text font is downloaded for nothing. On Start Bootstrap's Creative (five
 * Bootstrap Icons, Merriweather with an italic face, no italic text) that was a 100 KB font: setting font-style:
 * normal on the icons took the score from 93 to 96 and LCP from 3.2 s to 2.7 s, measured twice.
 */

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** The CSS rules outside @font-face, as [selector list, declarations], with @media wrappers looked inside. */
function rules(css: string): [string, string][] {
  const out: [string, string][] = [];
  const text = stripComments(css).replace(/@font-face\s*\{[^}]*\}/gi, "");
  for (const m of text.matchAll(/([^{}@;]+)\{([^{}]*)\}/g)) out.push([m[1].trim(), m[2]]);
  return out;
}

const ITALIC = /font-style\s*:\s*(italic|oblique)/i;
const NORMAL = /font-style\s*:\s*normal/i;

/** The italic @font-face families of text fonts (not icon fonts), with the file each one points to. */
export function italicFaces(css: string): { family: string; urls: string[] }[] {
  const out: { family: string; urls: string[] }[] = [];
  for (const block of stripComments(css).matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
    if (!ITALIC.test(block[1])) continue;
    const family = /font-family\s*:\s*([^;]+)/i.exec(block[1])?.[1]?.trim().replace(/^["']|["']$/g, "");
    const urls = [...block[1].matchAll(/\burl\s*\(\s*["']?([^"')]+)/gi)].map((m) => m[1]);
    if (!family || !urls.length || urls.some((u) => iconSetOf(u))) continue;
    out.push({ family, urls });
  }
  return out;
}

/** The class lists of empty `<i>` tags in the HTML: icons drawn by CSS. */
export function emptyIconTags(html: string): string[][] {
  const out: string[][] = [];
  for (const m of html.matchAll(/<i\b([^>]*)>\s*<\/i>/gi)) {
    const cls = /\sclass\s*=\s*["']([^"']*)["']/i.exec(m[1])?.[1];
    if (cls?.trim()) out.push(cls.trim().split(/\s+/));
  }
  return out;
}

/**
 * Whether one selector, without pseudo-elements, matches an `<i>` with these classes. Only what icon CSS uses is
 * understood: a tag, classes and [class^=], [class*=], [class~=] in the last part. Anything else doesn't match.
 */
export function matchesIcon(selector: string, classes: string[]): boolean {
  if (/:/.test(selector)) return false;
  const last = selector.trim().split(/\s*[\s>+~]\s*(?![^[]*\])/).pop() ?? "";
  let attrs = 0;
  const rest = last.replace(/\[class\s*([\^*~]?)=\s*["']([^"']*)["']\]/g, (_, op: string, value: string) => {
    const attr = classes.join(" ");
    const ok = op === "^" ? attr.startsWith(value) : op === "*" ? attr.includes(value) : classes.includes(value);
    attrs++;
    return ok ? "" : "\u0000";
  });
  if (rest.includes("\u0000")) return false;
  const tag = /^[a-z][a-z0-9]*/i.exec(rest)?.[0];
  if (tag && tag.toLowerCase() !== "i") return false;
  const needed = [...rest.matchAll(/\.([a-z0-9_-]+)/gi)].map((m) => m[1]);
  if (!tag && !needed.length && !attrs) return false;
  if (rest.replace(/^[a-z][a-z0-9]*/i, "").replace(/\.[a-z0-9_-]+/gi, "").trim()) return false;
  return needed.every((c) => classes.includes(c));
}

const ITALIC_TAGS = /<(em|cite|var|dfn|address)\b/i;
const I_WITH_TEXT = /<i\b[^>]*>\s*[^<\s]/i;

/** Whether the page may show italic text: an italic tag with text, or a class or tag a font-style: italic rule styles. */
function mayHaveItalicText(html: string, css: string): boolean {
  if (ITALIC_TAGS.test(html) || I_WITH_TEXT.test(html)) return true;
  const classes = new Set([...html.matchAll(/\sclass\s*=\s*["']([^"']*)["']/gi)].flatMap((m) => m[1].split(/\s+/)));
  for (const [selectors, body] of rules(css)) {
    if (!ITALIC.test(body)) continue;
    for (const selector of selectors.split(",")) {
      const last = selector.trim().split(/\s*[\s>+~]\s*/).pop() ?? "";
      const cls = [...last.matchAll(/\.([a-z0-9_-]+)/gi)].map((m) => m[1]);
      const tag = /^[a-z][a-z0-9]*/i.exec(last)?.[0];
      if (cls.length) {
        if (cls.every((c) => classes.has(c))) return true;
      } else if (tag) {
        if (new RegExp(`<${tag}\\b`, "i").test(html)) return true;
      } else {
        return true; // a selector this can't check (an attribute, ::placeholder, *): assume italic may show
      }
    }
  }
  return false;
}

/** The class prefix of an icon (bi- for "bi-gem", fa- for "fa-solid fa-envelope"), for the CSS to suggest. */
function prefixOf(classes: string[]): string | undefined {
  return classes.map((c) => /^([a-z]+)-[a-z0-9-]+$/i.exec(c)?.[1]).find(Boolean);
}

export interface IconItalic {
  /** the italic text fonts the page's CSS declares, with the files their @font-face rules point to, as written */
  faces: { family: string; urls: string[] }[];
  icons: number;
  prefix?: string;
}

/**
 * Icons that make the browser download an italic text font: empty `<i>` tags whose CSS doesn't set font-style:
 * normal on the tag itself, on a page whose CSS declares an italic text font and that shows no italic text.
 */
export function iconItalicProblem(html: string, css: string): IconItalic | undefined {
  const faces = italicFaces(css);
  if (!faces.length) return undefined;
  const all = rules(css);
  const normal = all.filter(([, body]) => NORMAL.test(body)).flatMap(([sel]) => sel.split(","));
  const icons = emptyIconTags(html).filter((classes) => !normal.some((sel) => matchesIcon(sel, classes)));
  if (!icons.length || mayHaveItalicText(html, css)) return undefined;
  return {
    faces,
    icons: icons.length,
    prefix: icons.map(prefixOf).find(Boolean),
  };
}

const fileName = (url: string) => url.split(/[?#]/)[0].split("/").pop() ?? "";

/** "A", "A and B", "A, B and C" */
function listOf(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * A finding for icon tags that pull in an italic font, with the italic files the page downloaded when known. Only
 * the fonts whose italic files were downloaded are named: Start Bootstrap's New Age declares italic Newsreader,
 * Mulish and Kanit, and its icons, set in Mulish, pulled in only the italic Mulish.
 */
export function iconItalicFinding(problem: IconItalic | undefined, requests: PageRequest[]): Finding | undefined {
  if (!problem) return undefined;
  const live = requests.filter((r) => !r.url.startsWith("data:"));
  const got = (face: IconItalic["faces"][number]) => live.filter((r) => face.urls.some((u) => fileName(u) && fileName(u) === fileName(r.url)));
  const downloaded = [...new Set(problem.faces.flatMap(got))];
  const named = downloaded.length ? problem.faces.filter((f) => got(f).length) : problem.faces;
  const families = [...new Set(named.map((f) => f.family))];
  const bytes = downloaded.reduce((sum, r) => sum + (r.transferSize ?? 0), 0);
  const p = problem.prefix;
  const fix = p
    ? `add [class^="${p}-"], [class*=" ${p}-"] { font-style: normal; } to the CSS`
    : "set font-style: normal on the icon tags";
  const items: FindingItem[] = [
    { note: `${problem.icons} icon${problem.icons > 1 ? "s are" : " is"} written as <i> tags, which are italic, and no text on the page is: ${fix}` },
    ...downloaded.map((r) => ({ url: r.url, bytes: r.transferSize ?? 0 })),
  ];
  return {
    check: "icon-italic",
    recipe: "fonts",
    problem: `Icon tags make the browser download the italic ${listOf(families)} font${families.length > 1 ? "s" : ""}`,
    detail: bytes ? `${Math.round(bytes / 1024)} KB` : undefined,
    savings: {},
    impact: 100 + Math.min(200, Math.round(bytes / 1000)),
    items,
  };
}
