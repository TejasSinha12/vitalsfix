import { describe, expect, it } from "vitest";
import { fontFormat, fontFormatFinding } from "../src/fontformat.js";
import { toReport } from "../src/findings.js";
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
