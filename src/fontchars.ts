import { DOWNLOAD_SPEED, type Finding, type FindingItem } from "./findings.js";
import { sfntTables, woff2Tables, type OwnFont } from "./hinting.js";

/**
 * Fonts with far more characters than the page needs. Google Fonts cuts every font into pieces (Latin, Cyrillic,
 * Greek...) and a browser downloads only the pieces it needs; a font copied to the site whole is sent whole. The Read
 * the Docs theme for Sphinx, used by thousands of docs, has Lato with 2,163 characters: 180 to 191 KB for each of its
 * four files, 32 to 34 KB with the Latin characters only. Lighthouse sees a compressed WOFF2 file and says nothing.
 */

/** Fonts smaller than this are left alone: a font with only the Latin characters is usually 15 to 50 KB. */
const MIN_FONT_BYTES = 50 * 1024;
/** Fonts with fewer characters than this are not worth cutting: Google's own Latin piece has about 230. */
const MIN_CHARACTERS = 400;
/** What a Latin-only font keeps, about. */
const LATIN = 230;

/** Chinese, Japanese and Korean text: their fonts have thousands of characters for a reason, and need another fix. */
const CJK = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]/;

/** How many characters a `cmap` table gives a glyph for (formats 4 and 12, which every web font uses), or undefined. */
export function cmapCharacters(cmap: Uint8Array): number | undefined {
  const view = new DataView(cmap.buffer, cmap.byteOffset, cmap.byteLength);
  let most: number | undefined;
  try {
    const seen = new Set<number>();
    for (let i = 0; i < view.getUint16(2); i++) {
      const at = view.getUint32(4 + i * 8 + 4);
      if (seen.has(at)) continue;
      seen.add(at);
      const format = view.getUint16(at);
      const count = format === 4 ? countFormat4(view, at) : format === 12 ? countFormat12(view, at) : undefined;
      if (count !== undefined) most = Math.max(most ?? 0, count);
    }
  } catch {
    return undefined; // an offset outside the table
  }
  return most;
}

/** Format 4: ranges of characters up to U+FFFF, each with a shift or a list of glyph numbers (0 means no glyph). */
function countFormat4(view: DataView, at: number): number {
  const twice = view.getUint16(at + 6);
  const ends = at + 14;
  const starts = ends + twice + 2;
  const deltas = starts + twice;
  const offsets = deltas + twice;
  let count = 0;
  for (let s = 0; s < twice; s += 2) {
    const [start, end, delta, offset] = [view.getUint16(starts + s), view.getUint16(ends + s), view.getUint16(deltas + s), view.getUint16(offsets + s)];
    for (let c = start; c <= end && c < 0xffff; c++) {
      const listed = offset ? view.getUint16(offsets + s + offset + (c - start) * 2) : c;
      if (listed && (listed + delta) & 0xffff) count++;
    }
  }
  return count;
}

/** Format 12: ranges of any characters, each with its first glyph number. */
function countFormat12(view: DataView, at: number): number {
  let count = 0;
  for (let g = 0; g < view.getUint32(at + 12); g++) count += view.getUint32(at + 16 + g * 12 + 4) - view.getUint32(at + 16 + g * 12) + 1;
  return count;
}

/** How many characters a WOFF2, WOFF or TTF font has a glyph for. */
export function fontCharacters(buf: Uint8Array): number | undefined {
  const tables = woff2Tables(buf)?.tables ?? sfntTables(buf)?.tables;
  const cmap = tables?.find((t) => t.tag === "cmap")?.data;
  return cmap && cmapCharacters(cmap);
}

/**
 * A finding for the site's own fonts of 50 KB or more with at least 400 characters, four times what the page's text
 * uses. `text` is the page's visible text, `hiding` the addresses of the fonts that hide their text while they load (see
 * fontdisplay.ts). Only those hold the page back: on Scrapy's docs with `font-display: swap`, cutting the fonts took 341 KB
 * off the home page and left LCP at 1.84 s, so the others count a tenth. Undefined when no font is that big, or the text is
 * Chinese, Japanese or Korean.
 */
export function fontCharactersFinding(fonts: OwnFont[], text: string, device: "mobile" | "desktop", hiding: string[] = []): Finding | undefined {
  if (CJK.test(text)) return undefined;
  const used = new Set(text.replace(/\s/g, "")).size;
  const items: FindingItem[] = [];
  let extra = 0;
  for (const { request, bytes } of fonts) {
    if (bytes.length < MIN_FONT_BYTES) continue;
    const characters = fontCharacters(bytes);
    if (!characters || characters < Math.max(MIN_CHARACTERS, used * 4)) continue;
    const size = request.transferSize ?? bytes.length;
    items.push({ url: request.url, bytes: size, note: `${characters.toLocaleString("en-US")} characters, this page uses ${used}` });
    // only for the order of the list: characters differ in size, and a font keeps some data whatever is cut
    extra += size * Math.max(0, 1 - (1.5 * Math.max(LATIN, used)) / characters) * (hiding.includes(request.url) ? 1 : 0.1);
  }
  if (!items.length) return undefined;
  items.sort((a, b) => b.bytes! - a.bytes!);
  const total = items.reduce((sum, i) => sum + i.bytes!, 0);
  return {
    check: "font-characters",
    recipe: "fonts",
    problem: "Fonts are sent with every language's characters, for a page that uses a few",
    detail: `${items.length} font${items.length > 1 ? "s" : ""}, ${Math.round(total / 1024)} KB`,
    savings: {},
    impact: Math.round((extra * 8) / DOWNLOAD_SPEED[device]),
    items,
  };
}
