import { describe, expect, it } from "vitest";
import { toReport } from "../src/findings.js";
import { ICONS_TWICE_NOTE, ICON_SCRIPT_NOTE, iconFontFinding, iconScriptFinding, iconScriptOf, iconSetOf } from "../src/iconfont.js";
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

  it("knows them under the names bundlers give them", () => {
    // the first from a real Angular 21 build, which reported it as a text font with 1,001 characters
    for (const file of ["/media/fa-solid-900-MIABT3M5.woff2", "/assets/fa-solid-900-BV3C-EM2.woff2", "/_next/static/media/fa-solid-900.7a5aa5ab.woff2", "/static/media/fa-solid-900.7a5aa5ab625155aafeff.woff2"]) {
      expect(iconSetOf(file), file).toBe("Font Awesome");
    }
    expect(iconSetOf("/assets/bootstrap-icons-mSm7cUeB.woff2")).toBe("Bootstrap Icons");
    expect(iconSetOf("/assets/lora-latin-400-normal-DhXgKo_F.woff2")).toBeUndefined();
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
    expect(finding.items[0]).toMatchObject({ note: "Font Awesome", url: "http://localhost:3001/assets/vendor/fontawesome/webfonts/fa-solid-900.woff2" });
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

  // measured on NumPy's docs (pydata theme 0.17.1), which send Font Awesome once as a script and once as fonts
  it("sees the icons bundled with Font Awesome's core, and that the page has them as fonts as well", () => {
    const script = { url: "https://numpy.org/doc/stable/_static/scripts/fontawesome.js?digest=8878045cc6db502f8baf", resourceType: "Script", transferSize: 508_000 };
    const font = { url: "https://numpy.org/doc/stable/_static/vendor/fontawesome/webfonts/fa-solid-900.woff2", resourceType: "Font", transferSize: 156_700 };
    expect(iconScriptFinding([script])!.items[0].note).toBe("Font Awesome");
    expect(iconScriptFinding([script, font])!.items[0].note).toBe(`Font Awesome, ${ICONS_TWICE_NOTE}`);
    expect(iconScriptFinding([{ ...script, transferSize: 22_000 }, font])).toBeUndefined();
  });

  it("says so where the script blocks the page, instead of advising a copy on the own site", () => {
    const items = [{ url: agencyScripts[0].url, wastedMs: 3800 }, { url: "https://fonts.googleapis.com/css?family=Montserrat:400,700", wastedMs: 1000 }];
    const lhr = {
      lighthouseVersion: "13.6.0", requestedUrl: "https://startbootstrap.github.io/startbootstrap-agency/",
      categories: { performance: { score: 0.6, auditRefs: [{ id: "render-blocking-insight", group: "insights" }] } },
      audits: { "render-blocking-insight": { id: "render-blocking-insight", title: "", score: 0, scoreDisplayMode: "metricSavings", details: { type: "table", items } } },
    } as unknown as LighthouseResult;
    const notes = toReport(lhr).findings[0].items.map((i) => i.note);
    expect(notes[0]).toBe(ICON_SCRIPT_NOTE);
    expect(notes[1]).toMatch(/^from another server/);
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

// the script requests measured on Start Bootstrap's Agency (commit b2d5d5c) as it ships, served with npx serve
const agencyScripts = [
  { url: "https://use.fontawesome.com/releases/v6.3.0/js/all.js", resourceType: "Script", transferSize: 532075, mimeType: "application/javascript" },
  { url: "https://cdn.jsdelivr.net/npm/bootstrap@5.2.3/dist/js/bootstrap.bundle.min.js", resourceType: "Script", transferSize: 21233, mimeType: "application/javascript" },
  { url: "http://127.0.0.1:5101/js/scripts.js", resourceType: "Script", transferSize: 1038, mimeType: "application/javascript" },
  { url: "https://cdn.startbootstrap.com/sb-forms-0.4.1.js", resourceType: "Script", transferSize: 3141, mimeType: "text/javascript" },
];

describe("iconScriptOf", () => {
  it("knows icon scripts that hold their whole set", () => {
    expect(iconScriptOf("https://use.fontawesome.com/releases/v6.3.0/js/all.js")).toBe("Font Awesome");
    expect(iconScriptOf("https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/js/all.min.js")).toBe("Font Awesome");
    expect(iconScriptOf("/node_modules/@fortawesome/fontawesome-free/js/solid.js")).toBe("Font Awesome");
    expect(iconScriptOf("/assets/vendor/fontawesome/js/brands.min.js?v=6")).toBe("Font Awesome");
    expect(iconScriptOf("https://unpkg.com/feather-icons@4.29.2/dist/feather.min.js")).toBe("Feather");
    expect(iconScriptOf("https://unpkg.com/lucide@0.460.0/dist/umd/lucide.min.js")).toBe("Lucide");
  });

  it("leaves other scripts alone, Font Awesome's core and kits too", () => {
    expect(iconScriptOf("https://cdn.jsdelivr.net/npm/bootstrap@5.2.3/dist/js/bootstrap.bundle.min.js")).toBeUndefined();
    expect(iconScriptOf("/js/all.js")).toBeUndefined();
    expect(iconScriptOf("/assets/vendor/fontawesome/js/fontawesome.min.js")).toBeUndefined();
    expect(iconScriptOf("https://kit.fontawesome.com/0123abcd.js")).toBeUndefined();
  });
});

describe("iconScriptFinding", () => {
  it("lists Agency's Font Awesome all.js and none of its other scripts", () => {
    const finding = iconScriptFinding(agencyScripts)!;
    expect(finding).toMatchObject({ check: "icon-script", recipe: "fonts", detail: "1 icon script, 520 KB" });
    expect(finding.items).toEqual([{ note: "Font Awesome", url: agencyScripts[0].url, bytes: 532075 }]);
  });

  it("stays quiet without an icon script, or with a small one", () => {
    expect(iconScriptFinding(agencyScripts.slice(1))).toBeUndefined();
    expect(iconScriptFinding([{ ...agencyScripts[0], transferSize: 9000 }])).toBeUndefined();
    expect(iconScriptFinding([{ ...agencyScripts[0], resourceType: "Font" }])).toBeUndefined();
  });

  it("is added to the report from the measured requests", () => {
    const lhr = {
      lighthouseVersion: "13.6.0",
      categories: { performance: { score: 0.64, auditRefs: [] } },
      audits: { "network-requests": { id: "network-requests", title: "", score: null, details: { type: "table", items: agencyScripts } } },
    } as unknown as LighthouseResult;
    expect(toReport(lhr).findings.map((f) => f.check)).toEqual(["icon-script"]);
  });
});
