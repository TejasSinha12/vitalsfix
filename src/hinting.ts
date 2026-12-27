import { brotliCompressSync, brotliDecompressSync, constants, deflateSync, gzipSync, inflateSync } from "node:zlib";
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
  /**
   * For a TTF file, which servers usually gzip: about how many fewer bytes it would send gzipped without the hinting.
   * Hinted Lato 400 as TTF: 29.8 KB gzipped, 17.7 KB without hinting (12.1 KB fewer); this says 11.6 KB.
   */
  gzipSaved?: number;
}

/** The tables of a WOFF2 file, decompressed, in the order of its directory. `start` is where the compressed data begins. */
export function woff2Tables(buf: Uint8Array): { tables: { tag: string; data: Uint8Array; transformed: boolean }[]; start: number } | undefined {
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
  const directory: { tag: string; length: number; transformed: boolean }[] = [];
  let data: Buffer;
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
      directory.push({ tag, length: transformed ? base128() : orig, transformed });
    }
    data = brotliDecompressSync(buf.subarray(pos, pos + compressedSize));
  } catch {
    return undefined;
  }
  // the tables follow each other in directory order, with no padding
  let offset = 0;
  const tables = directory.map(({ tag, length, transformed }) => ({ tag, transformed, data: data.subarray(offset, (offset += length)) }));
  return offset > data.length ? undefined : { tables, start: pos };
}

/**
 * How much of a WOFF2 font is hinting, read from its table directory and, for the instructions inside the glyphs,
 * the header of its transformed `glyf` table. Undefined for anything that isn't a single-font WOFF2 file.
 */
export function woff2Hinting(buf: Uint8Array): FontHinting | undefined {
  const font = woff2Tables(buf);
  if (!font) return undefined;
  let total = 0;
  let hinting = 0;
  const kept: Uint8Array[] = [];
  for (const { tag, data: bytes, transformed } of font.tables) {
    total += bytes.length;
    if (HINT_TABLES.has(tag)) {
      hinting += bytes.length;
      continue;
    }
    // a transformed glyf table: a 36-byte header of stream sizes, then the streams, instructions last but for an
    // optional bitmap of overlapping outlines
    if (tag === "glyf" && transformed && bytes.length >= 36) {
      const head = new DataView(bytes.buffer, bytes.byteOffset, 36);
      let start = 36;
      for (let i = 8; i < 32; i += 4) start += head.getUint32(i);
      const instructions = head.getUint32(32);
      hinting += instructions;
      kept.push(bytes.subarray(0, start), bytes.subarray(start + instructions));
    } else kept.push(bytes);
  }
  if (!hinting) return { total, hinting };
  const rest = brotliCompressSync(Buffer.concat(kept), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT },
  });
  return { total, hinting, withoutHinting: font.start + rest.length };
}

/** The tables of a WOFF file (each zlib-compressed on its own) or a TTF file, as they are uncompressed. */
export function sfntTables(buf: Uint8Array): { format: "woff" | "ttf"; tables: { tag: string; data: Uint8Array }[] } | undefined {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length < 12) return undefined;
  const sig = view.getUint32(0);
  const woff = sig === 0x774f4646; // "wOFF"
  if (!woff && sig !== 0x00010000 && sig !== 0x74727565) return undefined; // TrueType outlines only, no "OTTO"
  if (woff && view.getUint32(4) === 0x4f54544f) return undefined; // a WOFF with CFF outlines
  const numTables = view.getUint16(woff ? 12 : 4);
  const dirStart = woff ? 44 : 12;
  const entry = woff ? 20 : 16;
  if (buf.length < dirStart + numTables * entry) return undefined;
  const tables: { tag: string; data: Uint8Array }[] = [];
  try {
    for (let t = 0; t < numTables; t++) {
      const at = dirStart + t * entry;
      const tag = String.fromCharCode(...buf.subarray(at, at + 4));
      if (woff) {
        const offset = view.getUint32(at + 4);
        const compLength = view.getUint32(at + 8);
        const origLength = view.getUint32(at + 12);
        if (offset + compLength > buf.length) return undefined;
        const raw = buf.subarray(offset, offset + compLength);
        const data = compLength < origLength ? new Uint8Array(inflateSync(raw)) : raw;
        if (data.length !== origLength) return undefined;
        tables.push({ tag, data });
      } else {
        const offset = view.getUint32(at + 8);
        const length = view.getUint32(at + 12);
        if (offset + length > buf.length) return undefined;
        tables.push({ tag, data: buf.subarray(offset, offset + length) });
      }
    }
  } catch {
    return undefined;
  }
  return { format: woff ? "woff" : "ttf", tables };
}

/**
 * A `glyf` table without the instructions inside its glyphs, found through `loca`: a simple glyph keeps its
 * instructions after the contour end points, a composite one after its last component when a component's flags say
 * so. Gives the bytes left and the instruction bytes taken out; undefined when the tables don't add up.
 */
function glyfWithoutInstructions(glyf: Uint8Array, loca: Uint8Array, longOffsets: boolean, numGlyphs: number): { kept: Uint8Array; instructions: number } | undefined {
  const lv = new DataView(loca.buffer, loca.byteOffset, loca.byteLength);
  const gv = new DataView(glyf.buffer, glyf.byteOffset, glyf.byteLength);
  if (loca.length < (numGlyphs + 1) * (longOffsets ? 4 : 2)) return undefined;
  const at = (i: number) => (longOffsets ? lv.getUint32(i * 4) : lv.getUint16(i * 2) * 2);
  const parts: Uint8Array[] = [];
  let instructions = 0;
  try {
    for (let g = 0; g < numGlyphs; g++) {
      const start = at(g);
      const end = at(g + 1);
      if (end <= start) continue;
      if (end > glyf.length) return undefined;
      const contours = gv.getInt16(start);
      let instrAt: number;
      if (contours >= 0) {
        instrAt = start + 10 + contours * 2;
      } else {
        let pos = start + 10;
        let flags: number;
        let hasInstructions = false;
        do {
          flags = gv.getUint16(pos);
          pos += 4 + (flags & 0x1 ? 4 : 2);
          if (flags & 0x8) pos += 2;
          else if (flags & 0x40) pos += 4;
          else if (flags & 0x80) pos += 8;
          if (flags & 0x100) hasInstructions = true;
        } while (flags & 0x20);
        if (!hasInstructions) {
          parts.push(glyf.subarray(start, end));
          continue;
        }
        instrAt = pos;
      }
      const length = gv.getUint16(instrAt);
      if (instrAt + 2 + length > end) return undefined;
      instructions += length;
      parts.push(glyf.subarray(start, instrAt + 2), glyf.subarray(instrAt + 2 + length, end));
    }
  } catch {
    return undefined;
  }
  return { kept: Buffer.concat(parts), instructions };
}

const pad4 = (n: number) => (n + 3) & ~3;

/**
 * How much of a WOFF (version 1) or TTF font is hinting, like woff2Hinting. Here every table is stored on its own, so
 * the size without hinting is the kept tables written again the same way: each zlib-compressed (level 6, as
 * fonttools writes WOFF) for WOFF, as they are for TTF, plus the header and table directory. On Fontsource's hinted
 * Lato 400 converted by fonttools, it says 18.7 KB for the 29.8 KB WOFF (fonttools' --no-hinting gave 17.7 KB) and
 * 28.2 KB for the 60.5 KB TTF (27.6 KB): a little high, since fonttools also packs the outlines tighter. Undefined
 * for CFF (OTF) fonts, whose hinting is inside the outlines.
 */
export function sfntHinting(buf: Uint8Array): FontHinting | undefined {
  const font = sfntTables(buf);
  if (!font) return undefined;
  const byTag = new Map(font.tables.map((t) => [t.tag, t.data]));
  const head = byTag.get("head");
  const maxp = byTag.get("maxp");
  const glyf = byTag.get("glyf");
  const loca = byTag.get("loca");
  if (!head || head.length < 54 || !maxp || maxp.length < 6 || !glyf || !loca) return undefined;
  const longOffsets = new DataView(head.buffer, head.byteOffset).getInt16(50) === 1;
  const numGlyphs = new DataView(maxp.buffer, maxp.byteOffset).getUint16(4);
  const stripped = glyfWithoutInstructions(glyf, loca, longOffsets, numGlyphs);
  if (!stripped) return undefined;
  let total = 0;
  let hinting = stripped.instructions;
  const kept: Uint8Array[] = [];
  for (const { tag, data } of font.tables) {
    total += data.length;
    if (HINT_TABLES.has(tag)) hinting += data.length;
    else kept.push(tag === "glyf" ? stripped.kept : data);
  }
  if (!hinting) return { total, hinting };
  let size = font.format === "woff" ? 44 + kept.length * 20 : 12 + kept.length * 16;
  for (const data of kept) {
    const stored = font.format === "woff" ? Math.min(data.length, deflateSync(data, { level: 6 }).length) : data.length;
    size += pad4(stored);
  }
  if (font.format === "woff") return { total, hinting, withoutHinting: size };
  const gzipSaved = gzipSync(buf).length - gzipSync(Buffer.concat(kept)).length - (kept.length - font.tables.length) * 16;
  return { total, hinting, withoutHinting: size, gzipSaved };
}

/** How much of a font file is hinting: WOFF2 (see woff2Hinting), WOFF or TTF (see sfntHinting). */
export function fontHinting(buf: Uint8Array): FontHinting | undefined {
  return woff2Hinting(buf) ?? sfntHinting(buf);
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
    // a TTF the server gzipped saves what gzip would have sent of the hinting, not its raw bytes
    const gzipped = hinting.gzipSaved !== undefined && request.transferSize !== undefined && request.transferSize < size * 0.9;
    const wasted = hinting.withoutHinting === undefined ? 0 : gzipped ? hinting.gzipSaved! : size - hinting.withoutHinting;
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

/** The page's own font requests (WOFF2, WOFF and TTF): same host as the page, not data: addresses, not icon fonts. */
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
      return u.host === host && /\.(woff2?|ttf)$/i.test(u.pathname) && !iconSetOf(r.url);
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

/** Which of the downloaded fonts carry hinting (see fontHinting). */
export function checkFontHinting(fonts: OwnFont[]): Finding | undefined {
  const read: { request: PageRequest; size: number; hinting: FontHinting }[] = [];
  for (const { request, bytes } of fonts) {
    const hinting = fontHinting(bytes);
    if (hinting) read.push({ request, size: bytes.length, hinting });
  }
  return fontHintingFinding(read);
}
