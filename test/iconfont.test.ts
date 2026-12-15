import { describe, expect, it } from "vitest";
import { toReport } from "../src/findings.js";
import { iconFontFinding, iconSetOf } from "../src/iconfont.js";
import type { LighthouseResult } from "../src/lighthouse.js";

// the requests measured on beautiful-jekyll's home page with Font Awesome 6.5.2 copied to the site (npx serve)
const fontAwesome = [
  { url: "http://localhost:3001/assets/vendor/fontawesome/webfonts/fa-brands-400.woff2", mimeType: "font/woff2", transferSize: 118138, resourceType: "Font" },
  { url: "http://localhost:3001/assets/vendor/fontawesome/webfonts/fa-solid-900.woff2", mimeType: "font/woff2", transferSize: 156685, resourceType: "Font" },
  { url: "http://localhost:3001/assets/fonts/lora-latin-400-normal.woff2", mimeType: "font/woff2", transferSize: 24000, resourceType: "Font" },
];

describe("iconSetOf", () => {
  it("knows the common icon fonts by their file names", () => {
    expect(iconSetOf("https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/webfonts/fa-solid-900.woff2")).toBe("Font Awesome");
    expect(iconSetOf("/fonts/fontawesome-webfont.woff2?v=4.7.0")).toBe("Font Awesome");
    expect(iconSetOf("/webfonts/fa-sharp-solid-900.woff2")).toBe("Font Awesome");
    expect(iconSetOf("https://fonts.gstatic.com/s/materialicons/v143/flUhRq6tzZclQEJ-Vdg-IuiaDsNc.woff2")).toBe("Material Icons");
    expect(iconSetOf("https://fonts.gstatic.com/s/materialsymbolsoutlined/v1/kJF1.woff2")).toBe("Material Icons");
    expect(iconSetOf("/node_modules/bootstrap-icons/font/fonts/bootstrap-icons.woff2?dd67030699838ea613ee6dbda90effa6")).toBe("Bootstrap Icons");
    expect(iconSetOf("/fonts/glyphicons-halflings-regular.woff2")).toBe("Glyphicons");
    expect(iconSetOf("/fonts/remixicon.woff2")).toBe("Remix Icon");
  });

  it("leaves text fonts alone", () => {
    expect(iconSetOf("/assets/fonts/lora-latin-400-normal.woff2")).toBeUndefined();
    expect(iconSetOf("/fonts/Fa-Display.woff2")).toBeUndefined();
    expect(iconSetOf("/fonts/inter-var.woff2")).toBeUndefined();
  });
});

describe("iconFontFinding", () => {
  it("lists beautiful-jekyll's two Font Awesome fonts, biggest first, and not its text font", () => {
    const finding = iconFontFinding(fontAwesome)!;
    expect(finding).toMatchObject({ check: "icon-font", recipe: "fonts", detail: "2 icon fonts, 268 KB" });
    expect(finding.items.map((i) => i.bytes)).toEqual([156685, 118138]);
    expect(finding.items[0].note).toBe("Font Awesome: http://localhost:3001/assets/vendor/fontawesome/webfonts/fa-solid-900.woff2");
  });

  it("stays quiet once the icon fonts hold only the icons the site uses", () => {
    // the same two files cut down to the site's 14 icons with fonttools: 1.1 KB and 1.6 KB
    expect(iconFontFinding([{ ...fontAwesome[0], transferSize: 1600 }, { ...fontAwesome[1], transferSize: 1112 }])).toBeUndefined();
    expect(iconFontFinding([fontAwesome[2]])).toBeUndefined();
  });

  it("counts a font requested twice once, and skips requests that aren't fonts", () => {
    expect(iconFontFinding([fontAwesome[1], fontAwesome[1]])!.items).toHaveLength(1);
    expect(iconFontFinding([{ ...fontAwesome[1], resourceType: "Other" }])).toBeUndefined();
  });

  it("is added to the report from the measured requests", () => {
    const lhr = {
      lighthouseVersion: "13.6.0",
      categories: { performance: { score: 0.85, auditRefs: [] } },
      audits: { "network-requests": { id: "network-requests", title: "", score: null, details: { type: "table", items: fontAwesome } } },
    } as unknown as LighthouseResult;
    expect(toReport(lhr).findings.map((f) => f.check)).toEqual(["icon-font"]);
  });
});
