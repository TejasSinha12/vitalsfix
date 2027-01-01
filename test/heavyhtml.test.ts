import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { heavyHtmlFinding } from "../src/heavyhtml.js";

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

  it("is quiet about a long text, small pictures and what compresses to nothing", () => {
    expect(heavyHtmlFinding(page(noise(200_000)), "http://x/", "mobile")).toBeUndefined();
    expect(heavyHtmlFinding(page(`<img src="data:image/png;base64,${noise(9_000)}">` + "<p>text</p>".repeat(9000)), "http://x/", "mobile")).toBeUndefined();
    expect(heavyHtmlFinding(page(`<svg>${'<path d="M0 0"/>'.repeat(20_000)}</svg>`), "http://x/", "mobile")).toBeUndefined();
  });
});
