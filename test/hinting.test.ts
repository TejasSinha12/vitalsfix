import { brotliCompressSync, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { CHECKS } from "../src/findings.js";
import { fontHinting, fontHintingFinding, ownFonts, sfntHinting, woff2Hinting } from "../src/hinting.js";

const TAGS = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep"];

function base128(n: number): number[] {
  const out = [n & 0x7f];
  for (n = Math.floor(n / 128); n > 0; n = Math.floor(n / 128)) out.unshift(0x80 | (n & 0x7f));
  return out;
}

/** Random-looking bytes, so Brotli can't squeeze them to nothing. */
function noise(length: number, seed: number): Uint8Array {
  const out = new Uint8Array(length);
  let x = seed;
  for (let i = 0; i < length; i++) out[i] = (x = (x * 1103515245 + 12345) >>> 0) >>> 24;
  return out;
}

/**
 * A WOFF2 file with these tables, laid out as the spec says. A glyf table given with `instructions` is written as a
 * transformed glyf: the 36-byte header of stream sizes, 200 bytes of outline streams, then the instruction stream.
 */
function woff2(tables: { tag: string; length?: number; instructions?: number }[], signature = "wOF2"): Uint8Array {
  const dir: number[] = [];
  const parts: Uint8Array[] = [];
  for (const [i, t] of tables.entries()) {
    const index = TAGS.indexOf(t.tag);
    if (t.tag === "glyf" && t.instructions !== undefined) {
      const head = new DataView(new ArrayBuffer(36));
      head.setUint32(8, 200); // the glyph stream, standing in for all six outline streams
      head.setUint32(32, t.instructions);
      const data = new Uint8Array(36 + 200 + t.instructions);
      data.set(new Uint8Array(head.buffer));
      data.set(noise(200 + t.instructions, i + 1), 36);
      dir.push(index, ...base128(data.length * 2), ...base128(data.length)); // transform version 0
      parts.push(data);
    } else if (t.tag === "loca") {
      dir.push(index, ...base128(400), ...base128(0));
    } else {
      dir.push(index, ...base128(t.length!));
      parts.push(noise(t.length!, i + 1));
    }
  }
  const body = brotliCompressSync(Buffer.concat(parts));
  const head = new DataView(new ArrayBuffer(48));
  for (let i = 0; i < 4; i++) head.setUint8(i, signature.charCodeAt(i));
  head.setUint32(4, 0x00010000);
  head.setUint16(12, tables.length);
  head.setUint32(20, body.length);
  return new Uint8Array(Buffer.concat([new Uint8Array(head.buffer), Uint8Array.from(dir), body]));
}

describe("woff2Hinting", () => {
  it("adds up the hinting tables and the instructions inside the glyphs", () => {
    const font = woff2([{ tag: "head", length: 54 }, { tag: "cvt ", length: 300 }, { tag: "fpgm", length: 2000 },
      { tag: "glyf", instructions: 6000 }, { tag: "loca" }, { tag: "prep", length: 700 }, { tag: "cmap", length: 900 }]);
    const h = woff2Hinting(font)!;
    expect(h.hinting).toBe(300 + 2000 + 6000 + 700);
    expect(h.total).toBe(54 + 300 + 2000 + (36 + 200 + 6000) + 0 + 700 + 900);
    // the rest compressed again: smaller than the file, bigger than the header and directory alone
    expect(h.withoutHinting!).toBeLessThan(font.length - 8000);
    expect(h.withoutHinting!).toBeGreaterThan(54 + 200 + 900);
  });

  it("finds no hinting in a font that has none, and doesn't compress it again", () => {
    const h = woff2Hinting(woff2([{ tag: "head", length: 54 }, { tag: "glyf", instructions: 0 }, { tag: "loca" }, { tag: "cmap", length: 900 }]))!;
    expect(h).toEqual({ total: 54 + 236 + 900, hinting: 0 });
  });

  it("reads only WOFF2: not WOFF named .woff2, not a broken file", () => {
    expect(woff2Hinting(woff2([{ tag: "head", length: 54 }], "wOFF"))).toBeUndefined();
    expect(woff2Hinting(new Uint8Array(20))).toBeUndefined();
    const cut = woff2([{ tag: "head", length: 54 }, { tag: "fpgm", length: 2000 }]);
    expect(woff2Hinting(cut.subarray(0, 60))).toBeUndefined();
  });
});

describe("font-hinting finding", () => {
  // Lato 300/400/700 from Fontsource on Hugo Stack, as woff2Hinting read them (sizes in bytes)
  const lato = (weight: number, size: number, total: number, hinting: number, withoutHinting: number) => ({
    request: { url: `http://127.0.0.1:8083/fonts/lato-latin-${weight}-normal.woff2`, resourceType: "Font", transferSize: size + 250 },
    size,
    hinting: { total, hinting, withoutHinting },
  });

  it("lists each hinted font with what it would lose, biggest first", () => {
    const f = fontHintingFinding([lato(400, 23580, 56482, 32247, 14119), lato(700, 23040, 54922, 30537, 14247)])!;
    expect(f).toMatchObject({ check: "font-hinting", recipe: "fonts", detail: "about 18 KB" });
    expect(f.items[0]).toMatchObject({ url: expect.stringContaining("400"), wastedBytes: 23580 - 14119, note: "hinting is 57% of the font" });
    expect(CHECKS["font-hinting"].recipe).toBe("fonts");
  });

  it("stays quiet when the hinting is small", () => {
    // Mulish's variable italic from the Hugo docs: a 7-byte prep table
    expect(fontHintingFinding([lato(400, 83500, 208029, 7, 83610)])).toBeUndefined();
    expect(fontHintingFinding([lato(400, 9000, 20000, 6000, 6500)])).toBeUndefined();
  });

  it("checks only the site's own WOFF2 text fonts", () => {
    const fonts = ownFonts([
      { url: "http://127.0.0.1:8083/fonts/lato-latin-400.woff2", resourceType: "Font" },
      { url: "http://127.0.0.1:8083/fonts/lato-latin-400.woff2", resourceType: "Font" },
      { url: "https://fonts.gstatic.com/s/lato/v25/S6uyw4BMUTPHjx4wXiWtFCc.woff2", resourceType: "Font" },
      { url: "http://127.0.0.1:8083/fonts/bootstrap-icons.woff2", resourceType: "Font" },
      { url: "http://127.0.0.1:8083/style.css", resourceType: "Stylesheet" },
    ], "http://127.0.0.1:8083/p/image-gallery/");
    expect(fonts.map((r) => r.url)).toEqual(["http://127.0.0.1:8083/fonts/lato-latin-400.woff2"]);
  });
});

/**
 * A TTF (or, with `woff`, a WOFF) file holding a simple glyph with `simple` instruction bytes, a composite glyph with
 * `composite` instruction bytes, an empty glyph, and fpgm/prep tables of the given lengths.
 */
function sfnt({ simple = 0, composite = 0, fpgm = 0, prep = 0, woff = false }): Uint8Array {
  const glyphs: Uint8Array[] = [];
  // simple glyph: 2 contours, header, end points, instructions, then 60 bytes standing in for flags and points
  const s = new DataView(new ArrayBuffer(10 + 4 + 2 + simple + 60));
  s.setInt16(0, 2);
  s.setUint16(14, simple);
  glyphs.push(new Uint8Array(s.buffer));
  glyphs.push(new Uint8Array(0)); // a space: no outline
  // composite glyph: two components (words as arguments, then bytes with a scale), instructions after the last
  const c = new DataView(new ArrayBuffer(10 + 8 + 8 + 2 + composite));
  c.setInt16(0, -1);
  c.setUint16(10, 0x1 | 0x20 | (composite ? 0x100 : 0)); // ARG_1_AND_2_ARE_WORDS, MORE_COMPONENTS
  c.setUint16(18, 0x8); // WE_HAVE_A_SCALE, last component
  if (composite) c.setUint16(26, composite);
  glyphs.push(new Uint8Array(composite ? c.buffer : c.buffer.slice(0, 26)));
  const offsets = [0];
  for (const g of glyphs) offsets.push(offsets[offsets.length - 1] + g.length);
  const loca = new DataView(new ArrayBuffer(offsets.length * 4));
  offsets.forEach((o, i) => loca.setUint32(i * 4, o));
  const head = new DataView(new ArrayBuffer(54));
  head.setInt16(50, 1); // long loca offsets
  const maxp = new DataView(new ArrayBuffer(6));
  maxp.setUint16(4, glyphs.length);
  const tables: [string, Uint8Array][] = [
    ["glyf", new Uint8Array(Buffer.concat(glyphs))], ["head", new Uint8Array(head.buffer)],
    ["loca", new Uint8Array(loca.buffer)], ["maxp", new Uint8Array(maxp.buffer)],
  ];
  if (fpgm) tables.push(["fpgm", noise(fpgm, 3)]);
  if (prep) tables.push(["prep", noise(prep, 4)]);
  const dirStart = woff ? 44 : 12;
  const entry = woff ? 20 : 16;
  let offset = dirStart + tables.length * entry;
  const dir = new DataView(new ArrayBuffer(dirStart + tables.length * entry));
  dir.setUint32(0, woff ? 0x774f4646 : 0x00010000);
  if (woff) dir.setUint32(4, 0x00010000);
  dir.setUint16(woff ? 12 : 4, tables.length);
  const bodies: Uint8Array[] = [];
  tables.forEach(([tag, data], i) => {
    const at = dirStart + i * entry;
    for (let k = 0; k < 4; k++) dir.setUint8(at + k, tag.charCodeAt(k));
    const z = woff ? new Uint8Array(deflateSync(data)) : data;
    const stored = woff && z.length < data.length ? z : data;
    if (woff) {
      dir.setUint32(at + 4, offset);
      dir.setUint32(at + 8, stored.length);
      dir.setUint32(at + 12, data.length);
    } else {
      dir.setUint32(at + 8, offset);
      dir.setUint32(at + 12, data.length);
    }
    const padded = new Uint8Array((stored.length + 3) & ~3);
    padded.set(stored);
    bodies.push(padded);
    offset += padded.length;
  });
  return new Uint8Array(Buffer.concat([new Uint8Array(dir.buffer), ...bodies]));
}

describe("sfntHinting (WOFF and TTF)", () => {
  it("adds up the hinting tables and the instructions in simple and composite glyphs", () => {
    for (const woff of [false, true]) {
      const font = sfnt({ simple: 3000, composite: 500, fpgm: 2000, prep: 700, woff });
      const h = fontHinting(font)!;
      expect(h.hinting).toBe(3000 + 500 + 2000 + 700);
      expect(h.withoutHinting!).toBeLessThan(font.length - 2000);
    }
    // a TTF without hinting is its tables as they are: the kept tables, header and directory
    const ttf = sfnt({ simple: 3000, composite: 500, fpgm: 2000, prep: 700 });
    expect(sfntHinting(ttf)!.withoutHinting).toBe(ttf.length - 3000 - 500 - 2000 - 700 - 2 * 16);
  });

  it("finds no hinting in a font without it, and leaves out what it can't read", () => {
    expect(sfntHinting(sfnt({}))).toMatchObject({ hinting: 0 });
    expect(sfntHinting(sfnt({ woff: true }))).toMatchObject({ hinting: 0 });
    expect(sfntHinting(woff2([{ tag: "head", length: 54 }]))).toBeUndefined();
    const otf = sfnt({ fpgm: 100 });
    otf.set([0x4f, 0x54, 0x54, 0x4f]); // "OTTO"
    expect(sfntHinting(otf)).toBeUndefined();
    expect(sfntHinting(sfnt({ simple: 3000 }).subarray(0, 40))).toBeUndefined();
  });

  it("checks the site's own WOFF and TTF fonts too", () => {
    const fonts = ownFonts([
      { url: "http://127.0.0.1:8083/fonts/lato.woff", resourceType: "Font" },
      { url: "http://127.0.0.1:8083/fonts/Mulish.ttf", resourceType: "Font" },
      { url: "http://127.0.0.1:8083/fonts/Inter.otf", resourceType: "Font" },
    ], "http://127.0.0.1:8083/");
    expect(fonts.map((r) => r.url.split("/").pop())).toEqual(["lato.woff", "Mulish.ttf"]);
  });
});

describe("font-hinting finding for a gzipped TTF", () => {
  it("counts the gzipped bytes the hinting costs, not its raw bytes", () => {
    const ttf = sfnt({ simple: 3000, composite: 500, fpgm: 2000, prep: 700 });
    const h = sfntHinting(ttf)!;
    // fpgm and prep are noise, which gzip can't shrink; the glyph instructions here are zeros, which it can
    expect(h.gzipSaved).toBeGreaterThan(2700);
    expect(h.gzipSaved).toBeLessThan(3000 + 500 + 2700);
    const url = "http://127.0.0.1:8091/fonts/lato-bold.ttf";
    // Lato 400 hinted as TTF, measured: 60,524 bytes, 30,319 sent gzipped
    const lato = { total: 60239, hinting: 32247, withoutHinting: 28224, gzipSaved: 11600 };
    const gz = fontHintingFinding([{ request: { url, transferSize: 30319 }, size: 60524, hinting: lato }])!;
    expect(gz.items[0].wastedBytes).toBe(11600);
    const plain = fontHintingFinding([{ request: { url, transferSize: 60800 }, size: 60524, hinting: lato }])!;
    expect(plain.items[0].wastedBytes).toBe(60524 - 28224);
  });
});
