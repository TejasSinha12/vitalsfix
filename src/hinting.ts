import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import type { Finding, FindingItem } from "./findings.js";
import { iconSetOf } from "./iconfont.js";
import type { PageRequest } from "./prefetch.js";

/**
 * Hinting: instructions inside a font that line its outlines up with the pixel grid at small sizes. Windows uses
 * them; Android, iPhones and Macs don't. Google Fonts sends each browser its own file: Lato 400 is 23.6 KB with
 * hinting for Chrome on Windows and 14 KB without for Chrome on Android. A font copied to the site (Fontsource's
 * files, or one downloaded as Windows) keeps the hinting for every visitor. On Hugo's Stack theme, Lato 300/400/700
 * from Fontsource weighed 18 KB more per page than the unhinted files, and LCP on the gallery post was 1.58 s
 * instead of 1.43 s (5 runs, twice).
 */

/** The 63 table tags a WOFF2 table directory names by index (WOFF2 spec, 5.1). */
const KNOWN_TAGS = [
  "cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ",
  "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS",
  "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc",
  "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar", "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop",
  "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill",
];

/** Tables that only hold hinting: the programs and the device metrics made for hinted sizes. */
const HINT_TABLES = new Set(["fpgm", "prep", "cvt ", "hdmx", "VDMX", "LTSH"]);

export interface FontHinting {
  /** Bytes of all the font's tables, before compression. */
  total: number;
  /** Bytes of hinting among them: the hinting tables and the instructions inside each glyph. */
  hinting: number;
  /**
   * About how big the file would be without the hinting: the rest of its tables compressed again the way WOFF2
   * does (Brotli, best quality, font mode), plus its header and table directory. On Lato 400 from Fontsource (23.6 KB) it says
   * 14.1 KB; fonttools' --no-hinting gave 13.7 KB, and Google Fonts' file for Android is 14.0 KB.
   */
  withoutHinting?: number;
}

/**
 * How much of a WOFF2 font is hinting, read from its table directory and, for the instructions inside the glyphs,
 * the header of its transformed `glyf` table. Undefined for anything that isn't a single-font WOFF2 file.
 */
export function woff2Hinting(buf: Uint8Array): FontHinting | undefined {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length < 48 || view.getUint32(0) !== 0x774f4632) return undefined; // "wOF2"
  if (view.getUint32(4) === 0x74746366) return undefined; // "ttcf": a collection
  const numTables = view.getUint16(12);
  const compressedSize = view.getUint32(20);
  let pos = 48;
  const base128 = (): number => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      if (pos >= buf.length) throw new Error("short");
      const byte = buf[pos++];
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
    throw new Error("bad UIntBase128");
  };
  const tables: { tag: string; length: number; transformed: boolean }[] = [];
  try {
    for (let t = 0; t < numTables; t++) {
      const flags = buf[pos++];
      let tag = KNOWN_TAGS[flags & 0x3f];
      if ((flags & 0x3f) === 63) {
        tag = String.fromCharCode(...buf.subarray(pos, pos + 4));
        pos += 4;
      }
      const version = flags >> 6;
      const orig = base128();
      // glyf and loca are transformed unless version is 3; every other table only when version isn't 0
      const transformed = tag === "glyf" || tag === "loca" ? version !== 3 : version !== 0;
      const length = transformed ? base128() : orig;
      tables.push({ tag, length, transformed });
    }
  } catch {
    return undefined;
  }
  let total = 0;
  let hinting = 0;
  for (const t of tables) {
    total += t.length;
    if (HINT_TABLES.has(t.tag)) hinting += t.length;
  }
  let data: Buffer;
  try {
    data = brotliDecompressSync(buf.subarray(pos, pos + compressedSize));
  } catch {
    return undefined;
  }
  // the tables follow each other in directory order, with no padding
  const kept: Uint8Array[] = [];
  let offset = 0;
  for (const t of tables) {
    const bytes = data.subarray(offset, offset + t.length);
    offset += t.length;
    if (HINT_TABLES.has(t.tag)) continue;
    // a transformed glyf table: a 36-byte header of stream sizes, then the streams, instructions last but for an
    // optional bitmap of overlapping outlines
    if (t.tag === "glyf" && t.transformed && bytes.length >= 36) {
      const head = new DataView(bytes.buffer, bytes.byteOffset, 36);
      let start = 36;
      for (let i = 8; i < 32; i += 4) start += head.getUint32(i);
      const instructions = head.getUint32(32);
      hinting += instructions;
      kept.push(bytes.subarray(0, start), bytes.subarray(start + instructions));
    } else kept.push(bytes);
  }
  if (offset > data.length) return undefined;
  if (!hinting) return { total, hinting };
  const rest = brotliCompressSync(Buffer.concat(kept), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT },
  });
  return { total, hinting, withoutHinting: pos + rest.length };
}

/** Fonts whose hinting is less than this share of their data are left alone. */
const MIN_SHARE = 0.2;
/** Fonts that would lose less than this without their hinting are left alone. */
const MIN_BYTES = 4_000;

/**
 * The page's own WOFF2 fonts (same host as the page, not icon fonts) that carry hinting, with the bytes the file
 * would lose without it (see withoutHinting; the size downloaded also counts the response headers).
 */
export function fontHintingFinding(fonts: { request: PageRequest; size: number; hinting: FontHinting }[]): Finding | undefined {
  const items: FindingItem[] = [];
  let saved = 0;
  for (const { request, size, hinting } of fonts) {
    const share = hinting.total ? hinting.hinting / hinting.total : 0;
    const bytes = request.transferSize ?? size;
    const wasted = hinting.withoutHinting === undefined ? 0 : size - hinting.withoutHinting;
    if (share < MIN_SHARE || wasted < MIN_BYTES) continue;
    saved += wasted;
    items.push({ url: request.url, bytes, wastedBytes: wasted, note: `hinting is ${Math.round(share * 100)}% of the font` });
  }
  if (!items.length) return undefined;
  items.sort((a, b) => (b.wastedBytes ?? 0) - (a.wastedBytes ?? 0));
  return {
    check: "font-hinting",
    recipe: "fonts",
    problem: "Fonts on your site carry hinting that only Windows uses",
    detail: `about ${Math.round(saved / 1024)} KB`,
    savings: {},
    impact: 50 + Math.min(150, Math.round(saved / 500)),
    items,
  };
}

/** The page's own WOFF2 font requests: same host as the page, not data: addresses, not icon fonts. */
export function ownFonts(requests: PageRequest[], pageUrl: string): PageRequest[] {
  let host: string;
  try {
    host = new URL(pageUrl).host;
  } catch {
    return [];
  }
  const seen = new Set<string>();
  return requests.filter((r) => {
    if (seen.has(r.url) || (r.resourceType && r.resourceType !== "Font")) return false;
    seen.add(r.url);
    try {
      const u = new URL(r.url);
      return u.host === host && /\.woff2$/i.test(u.pathname) && !iconSetOf(r.url);
    } catch {
      return false;
    }
  });
}

/** A font file of the page's own, as downloaded. */
export interface OwnFont {
  request: PageRequest;
  bytes: Uint8Array;
}

/** Download the page's own font files (at most 8); a font that doesn't load is left out. */
export async function downloadOwnFonts(requests: PageRequest[], pageUrl: string, timeoutMs = 10_000): Promise<OwnFont[]> {
  const fonts: OwnFont[] = [];
  for (const request of ownFonts(requests, pageUrl).slice(0, 8)) {
    try {
      const res = await fetch(request.url, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) fonts.push({ request, bytes: new Uint8Array(await res.arrayBuffer()) });
    } catch {
      // a font that doesn't load is not this check's business
    }
  }
  return fonts;
}

/** Which of the downloaded fonts carry hinting (see woff2Hinting). */
export function checkFontHinting(fonts: OwnFont[]): Finding | undefined {
  const read: { request: PageRequest; size: number; hinting: FontHinting }[] = [];
  for (const { request, bytes } of fonts) {
    const hinting = woff2Hinting(bytes);
    if (hinting) read.push({ request, size: bytes.length, hinting });
  }
  return fontHintingFinding(read);
}
