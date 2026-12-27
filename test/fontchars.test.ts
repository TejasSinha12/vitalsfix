import { describe, expect, it } from "vitest";
import { CHECKS } from "../src/findings.js";
import { cmapCharacters, fontCharacters, fontCharactersFinding } from "../src/fontchars.js";

const words = (...values: number[]) => values.flatMap((v) => [(v >> 8) & 255, v & 255]);
const long = (...values: number[]) => values.flatMap((v) => [...words(v >>> 16), ...words(v & 0xffff)]);

/** A cmap with one subtable at offset 12. */
const cmap = (subtable: number[]) => Uint8Array.from([...words(0, 1, 3, 1), ...long(12), ...subtable]);

/** Format 12 for the characters start to end, in one range. */
const format12 = (start: number, end: number) => cmap([...words(12, 0), ...long(28, 0, 1, start, end, 1)]);

/** A TTF with only a cmap table, made `size` bytes long. */
function ttf(table: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  out.set([...long(0x00010000), ...words(1, 0, 0, 0), ...Buffer.from("cmap"), ...long(0, 28, table.length)]);
  out.set(table, 28);
  return out;
}

const font = (name: string, characters: number, size: number) => ({
  request: { url: `http://127.0.0.1:3000/fonts/${name}`, resourceType: "Font", transferSize: size + 300 },
  bytes: ttf(format12(0x20, 0x20 + characters - 1), size),
});

describe("cmapCharacters", () => {
  it("counts format 12 ranges", () => {
    expect(cmapCharacters(format12(0x20, 0x7e))).toBe(95);
  });

  it("counts format 4 ranges, by shift and by list, without the characters that have no glyph", () => {
    // A-C shifted to glyphs 1-3; a-d from a list where c has no glyph; then the closing 0xffff range
    const table = cmap([
      ...words(4, 0, 0, 6, 0, 0, 0),
      ...words(0x43, 0x64, 0xffff), ...words(0),
      ...words(0x41, 0x61, 0xffff),
      ...words(0x10000 - 0x40, 0, 1),
      ...words(0, 4, 0),
      ...words(4, 5, 0, 6),
    ]);
    expect(cmapCharacters(table)).toBe(6);
  });

  it("gives nothing for a broken table, or a file that isn't a font", () => {
    expect(cmapCharacters(cmap(words(4, 0, 0, 60)))).toBeUndefined();
    expect(cmapCharacters(cmap(words(6, 0, 0)))).toBeUndefined();
    expect(fontCharacters(new TextEncoder().encode("<!doctype html><title>Not found</title>"))).toBeUndefined();
  });
});

describe("fontCharactersFinding", () => {
  const text = "The quick brown fox jumps over the lazy dog";

  it("lists the big fonts with far more characters than the page uses, biggest first", () => {
    const f = fontCharactersFinding([font("slab.ttf", 880, 66_000), font("lato.ttf", 2163, 182_000)], text, "mobile")!;
    expect(f).toMatchObject({ check: "font-characters", recipe: "fonts", detail: "2 fonts, 243 KB" });
    expect(f.items.map((i) => i.note)).toEqual(["2,163 characters, this page uses 27", "880 characters, this page uses 27"]);
    expect(f.items[0]).toMatchObject({ url: "http://127.0.0.1:3000/fonts/lato.ttf", bytes: 182_300 });
    // about 0.95 s on a phone's connection while the fonts hide the text, a tenth when it is drawn without them
    const hiding = f.items.map((i) => i.url!);
    expect(fontCharactersFinding([font("lato.ttf", 2163, 182_000)], text, "mobile", hiding)!.impact).toBeGreaterThan(700);
    expect(fontCharactersFinding([font("lato.ttf", 2163, 182_000)], text, "mobile")!.impact).toBeLessThan(100);
    expect(CHECKS["font-characters"].recipe).toBe("fonts");
  });

  it("leaves small fonts, Latin fonts and Chinese, Japanese and Korean pages alone", () => {
    expect(fontCharactersFinding([font("a.ttf", 2163, 40_000)], text, "mobile")).toBeUndefined();
    expect(fontCharactersFinding([font("a.ttf", 255, 182_000)], text, "mobile")).toBeUndefined();
    expect(fontCharactersFinding([font("a.ttf", 8000, 900_000)], "快速的棕色狐狸", "mobile")).toBeUndefined();
    // a page that lists a quarter of the font's characters needs them
    const many = String.fromCodePoint(...Array.from({ length: 200 }, (_, i) => 0x400 + i));
    expect(fontCharactersFinding([font("a.ttf", 700, 182_000)], many, "mobile")).toBeUndefined();
  });
});
