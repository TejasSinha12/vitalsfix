import { describe, expect, it } from "vitest";
import { addMislabelledFonts, fontFormat, fontFormatFinding, mislabelledFonts, sniffFontFormat } from "../src/fontformat.js";
import { toReport, type Finding } from "../src/findings.js";
import type { LighthouseResult } from "../src/lighthouse.js";
import { itemText } from "../src/report.js";

// the two font requests measured on the Hugo docs site (hugo --gc --minify, served by `serve`, which gzips them)
const hugoDocsFonts = [
  { url: "http://localhost:3000/fonts/Mulish-VariableFont_wght.ttf", mimeType: "font/ttf", transferSize: 97526, resourceType: "Font" },
  { url: "http://localhost:3000/fonts/Mulish-Italic-VariableFont_wght.ttf", mimeType: "font/ttf", transferSize: 105084, resourceType: "Font" },
];

describe("fontFormat", () => {
  it("reads the format from the MIME type, or the file name when the server sends a generic type", () => {
    expect(fontFormat({ url: "/a", mimeType: "font/woff2" })).toBe("woff2");
    expect(fontFormat({ url: "/a", mimeType: "application/font-woff" })).toBe("woff");
    expect(fontFormat({ url: "/a", mimeType: "font/ttf" })).toBe("ttf");
    expect(fontFormat({ url: "/a", mimeType: "application/x-font-truetype" })).toBe("ttf");
    expect(fontFormat({ url: "/a", mimeType: "font/otf" })).toBe("otf");
    expect(fontFormat({ url: "http://x/f/Inter.OTF?v=2", mimeType: "application/octet-stream" })).toBe("otf");
    expect(fontFormat({ url: "http://x/f/Inter.woff2", mimeType: "application/octet-stream" })).toBe("woff2");
    expect(fontFormat({ url: "data:font/ttf;base64,AAAA", mimeType: "font/ttf" })).toBeUndefined();
  });
});

describe("fontFormatFinding", () => {
  it("lists the Hugo docs site's TTF fonts, biggest first, with the bytes sent", () => {
    const finding = fontFormatFinding(hugoDocsFonts)!;
    expect(finding).toMatchObject({ check: "old-font-format", recipe: "fonts", detail: "2 fonts, 198 KB" });
    // printed once each, with the format after the address
    expect(finding.items.map(itemText)).toEqual([
      "http://localhost:3000/fonts/Mulish-Italic-VariableFont_wght.ttf (TTF)",
      "http://localhost:3000/fonts/Mulish-VariableFont_wght.ttf (TTF)",
    ]);
    expect(finding.items[0].bytes).toBe(105084);
  });

  it("says nothing when every font is WOFF2, and skips files that aren't fonts", () => {
    expect(fontFormatFinding([{ url: "http://x/a.woff2", mimeType: "font/woff2", resourceType: "Font" }])).toBeUndefined();
    expect(fontFormatFinding([{ url: "http://x/notes.ttf.txt", mimeType: "text/plain", resourceType: "Other" }])).toBeUndefined();
    expect(fontFormatFinding([])).toBeUndefined();
  });

  it("counts a font requested twice once", () => {
    const finding = fontFormatFinding([hugoDocsFonts[0], hugoDocsFonts[0]])!;
    expect(finding.items).toHaveLength(1);
  });
});

describe("toReport", () => {
  it("adds old-font-format from the measured requests", () => {
    const lhr = {
      lighthouseVersion: "13.0.0",
      categories: { performance: { score: 1, auditRefs: [] } },
      audits: { "network-requests": { id: "network-requests", title: "", score: null, details: { type: "table", items: hugoDocsFonts } } },
    } as unknown as LighthouseResult;
    expect(toReport(lhr).findings.map((f) => f.check)).toEqual(["old-font-format"]);
  });
});

describe("fonts named .woff2 that are another format", () => {
  const bytes = (sig: string, length = 40_000) => {
    const b = new Uint8Array(length);
    for (let i = 0; i < 4; i++) b[i] = sig.charCodeAt(i);
    return b;
  };
  const font = (name: string, sig: string, transferSize?: number) => ({
    request: { url: `http://127.0.0.1:4173/assets/${name}.woff2`, resourceType: "Font", mimeType: "font/woff2", transferSize },
    bytes: bytes(sig),
  });

  it("reads the real format from the first bytes", () => {
    expect(sniffFontFormat(bytes("wOF2"))).toBe("woff2");
    expect(sniffFontFormat(bytes("wOFF"))).toBe("woff");
    expect(sniffFontFormat(bytes("OTTO"))).toBe("otf");
    expect(sniffFontFormat(bytes("\x00\x01\x00\x00"))).toBe("ttf");
    expect(sniffFontFormat(bytes("<htm"))).toBeUndefined();
    expect(sniffFontFormat(new Uint8Array(2))).toBeUndefined();
  });

  it("lists only the fonts that aren't WOFF2 inside", () => {
    const items = mislabelledFonts([font("CascadiaCode", "wOFF", 41_000), font("Inter", "wOF2"), font("page", "<htm")]);
    expect(items).toEqual([{ note: "WOFF named .woff2", url: expect.stringContaining("Cascadia"), bytes: 41_000 }]);
  });

  it("makes an old-font-format finding, or adds to the one there", () => {
    const findings: Finding[] = [];
    addMislabelledFonts(findings, mislabelledFonts([font("CascadiaCode", "wOFF", 41_000)]));
    expect(findings).toMatchObject([{ check: "old-font-format", recipe: "fonts", detail: "1 font, 40 KB" }]);

    const both = [fontFormatFinding(hugoDocsFonts)!];
    addMislabelledFonts(both, mislabelledFonts([font("CascadiaCode", "wOFF", 41_000)]));
    expect(both).toHaveLength(1);
    expect(both[0].detail).toBe("3 fonts, 238 KB");
    expect(both[0].items.map((i) => i.url.split("/").pop())).toEqual(["Mulish-Italic-VariableFont_wght.ttf", "Mulish-VariableFont_wght.ttf", "CascadiaCode.woff2"]);

    const none: Finding[] = [];
    addMislabelledFonts(none, []);
    expect(none).toEqual([]);
  });
});
