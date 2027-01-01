import { gzipSync } from "node:zlib";
import { DOWNLOAD_SPEED, type Finding, type FindingItem } from "./findings.js";

/**
 * HTML that carries files inside it: pictures as data: addresses, SVG drawings, the data a framework hands to its scripts. The browser has
 * to download them before whatever comes after in the page, in full, on every page and every visit, and loading="lazy" does nothing for
 * them. On a test page with one 290 KB picture below the first screen, first paint was 0.6 s with the picture as a file and 2.1 s with it
 * in the HTML, and Lighthouse listed nothing: to it this is a page with no pictures. 180 KB of data for scripts made it 1.5 s.
 */

/** The parts of a page's HTML that are files of their own by another name. */
const PARTS: [what: string, find: RegExp][] = [
  ["pictures written into the HTML (data: addresses)", /data:image\/[^"')\s>]+/gi],
  ["fonts written into the HTML (data: addresses)", /data:(?:font\/|application\/(?:x-)?font)[^"')\s>]+/gi],
  ["data for the page's scripts", /<script\b[^>]*\btype\s*=\s*["']?application\/(?:ld\+)?json\b[^>]*>[\s\S]*?<\/script>|<script\b[^>]*>\s*(?:self\.__next_f\.push|window\.__[A-Z_]+__\s*=|window\.__remixContext|window\.__NUXT__)[\s\S]*?<\/script>/gi],
  ["SVG drawings", /<svg\b[\s\S]*?<\/svg>/gi],
];

/** Compressed size from which a part is worth a line, and all of them together worth a finding. */
const PART = 15 * 1024;
const WORTH_IT = 50 * 1024;

const sent = (text: string) => (text ? gzipSync(text).length : 0);

/**
 * A finding for HTML with more than 50 KB (compressed, as servers send it) of pictures, fonts, drawings or data inside. `transferred` is what the page
 * took in the measured load: Brotli makes HTML a good deal smaller than gzip does, and a server that compresses nothing sends all of it.
 */
export function heavyHtmlFinding(html: string, url: string, device: "mobile" | "desktop", transferred?: number): Finding | undefined {
  // most pages end here, without compressing anything
  if (html.length < WORTH_IT) return undefined;
  const whole = sent(html);
  const scale = transferred ? transferred / whole : 1;
  let rest = html;
  const items: FindingItem[] = [];
  for (const [what, find] of PARTS) {
    const found = rest.match(find) ?? [];
    // a picture inside a drawing is counted once
    rest = rest.replace(find, "");
    const bytes = Math.round(sent(found.join("\n")) * scale);
    if (bytes >= PART) items.push({ note: `${what}: ${found.length}`, bytes });
  }
  const total = items.reduce((sum, i) => sum + i.bytes!, 0);
  if (total < WORTH_IT) return undefined;
  return {
    check: "heavy-html",
    recipe: "page-weight",
    problem: "The HTML carries pictures or data that everything after them has to wait for",
    detail: `${Math.round(total / 1024)} KB of the HTML's ${Math.round((whole * scale) / 1024)} KB`,
    savings: {},
    impact: Math.round((total * 8) / DOWNLOAD_SPEED[device]),
    items: [{ url }, ...items.sort((a, b) => b.bytes! - a.bytes!)],
  };
}

/**
 * Say which stylesheets that hold the first paint back are heavy because of pictures or fonts written into them. With a 290 KB picture
 * for a box far down the page inside its stylesheet, a test page's first paint went from 0.8 to 2.3 s; as a file it waits for nobody.
 */
export function markHeavySheets(findings: Finding[], sheets: Map<string, string>): void {
  for (const item of findings.find((f) => f.check === "render-blocking-insight")?.items ?? []) {
    const css = item.url && !item.note ? sheets.get(item.url) : undefined;
    if (!css || css.length < PART) continue;
    const inside = (css.match(/data:(?:image\/|font\/|application\/(?:x-)?font)[^"')\s]+/gi) ?? []).join("\n");
    const bytes = sent(inside);
    if (bytes >= PART) item.note = `${Math.round(bytes / 1024)} KB of it are pictures or fonts written into it (data: addresses): link them as files`;
  }
}
