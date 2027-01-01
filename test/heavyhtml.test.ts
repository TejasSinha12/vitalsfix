import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Finding } from "../src/findings.js";
import { heavyHtmlFinding, markHeavySheets } from "../src/heavyhtml.js";

// letters that don't compress away, as in a real picture
const noise = (length: number, seed = 1) => {
  let out = "";
  for (let i = 0; out.length < length; i++) out += createHash("sha512").update(`${seed} ${i}`).digest("base64").replace(/=/g, "");
  return out.slice(0, length);
};
const page = (body: string) => `<!doctype html><title>x</title><h1>Hello</h1>${body}`;

describe("heavyHtmlFinding", () => {
  it("finds pictures written into the HTML, in tags and in styles", () => {
    const finding = heavyHtmlFinding(page(`<img src="data:image/jpeg;base64,${noise(90_000)}"><div style="background:url(data:image/png;base64,${noise(30_000, 7)})"></div>`), "http://x/", "mobile");
    expect(finding).toMatchObject({ check: "heavy-html", recipe: "page-weight", items: [{ url: "http://x/" }, { note: "pictures written into the HTML (data: addresses): 2" }] });
    expect(finding!.impact).toBeGreaterThan(300);
  });

  it("finds the data Next.js and others put into the page for their scripts", () => {
    for (const script of [`<script id="__NEXT_DATA__" type="application/json">{"a":"${noise(120_000)}"}</script>`, `<script>self.__next_f.push([1,"${noise(120_000)}"])</script>`]) {
      expect(heavyHtmlFinding(page(script), "http://x/", "mobile")?.items[1].note).toBe("data for the page's scripts: 1");
    }
  });

  it("counts what the page really took, compressed better or not at all", () => {
    const html = page(`<img src="data:image/png;base64,${noise(160_000)}">`);
    expect(heavyHtmlFinding(html, "http://x/", "mobile", 60 * 1024)?.detail).toBe("60 KB of the HTML's 60 KB");
    expect(heavyHtmlFinding(html, "http://x/", "mobile", 160_200)?.detail).toBe("156 KB of the HTML's 156 KB");
    expect(heavyHtmlFinding(html, "http://x/", "mobile", 40 * 1024)).toBeUndefined();
  });

  it("is quiet about a long text, small pictures and what compresses to nothing", () => {
    expect(heavyHtmlFinding(page(noise(200_000)), "http://x/", "mobile")).toBeUndefined();
    expect(heavyHtmlFinding(page(`<img src="data:image/png;base64,${noise(9_000)}">` + "<p>text</p>".repeat(9000)), "http://x/", "mobile")).toBeUndefined();
    expect(heavyHtmlFinding(page(`<svg>${'<path d="M0 0"/>'.repeat(20_000)}</svg>`), "http://x/", "mobile")).toBeUndefined();
  });
});

describe("markHeavySheets", () => {
  it("says which blocking stylesheet carries pictures or fonts", () => {
    const items = ["a", "b", "c"].map((n) => ({ url: `http://x/${n}.css` }));
    const findings = [{ check: "render-blocking-insight", items }] as unknown as Finding[];
    markHeavySheets(findings, new Map([
      ["http://x/a.css", `@font-face{src:url("data:font/woff2;base64,${noise(40_000)}")} .b{background:url(data:image/png;base64,${noise(40_000, 3)})}`],
      ["http://x/b.css", `.icon{background:url("data:image/svg+xml,%3Csvg/%3E")}${".x{color:red}".repeat(3000)}`],
    ]));
    expect(items).toEqual([{ url: "http://x/a.css", note: expect.stringMatching(/^(59|60) KB of it are pictures or fonts/) }, { url: "http://x/b.css" }, { url: "http://x/c.css" }]);
  });
});
