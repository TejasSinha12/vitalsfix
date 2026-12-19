import { brotliCompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { CHECKS } from "../src/findings.js";
import { fontHintingFinding, ownFonts, woff2Hinting } from "../src/hinting.js";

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
      { url: "http://127.0.0.1:8083/fonts/old.woff", resourceType: "Font" },
      { url: "http://127.0.0.1:8083/style.css", resourceType: "Stylesheet" },
    ], "http://127.0.0.1:8083/p/image-gallery/");
    expect(fonts.map((r) => r.url)).toEqual(["http://127.0.0.1:8083/fonts/lato-latin-400.woff2"]);
  });
});
