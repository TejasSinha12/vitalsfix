import { describe, expect, it } from "vitest";
import { bigIconFinding, iconLinks } from "../src/siteicon.js";

const KB = 1024;
const icon = (url: string, kb: number, statusCode = 200) => ({ url, resourceType: "Other", transferSize: kb * KB, statusCode });

describe("the site's icon", () => {
  const html = `<link rel="shortcut icon" href="/logo.png?v=1&amp;x=2"><link rel=icon href=small.svg><link rel="apple-touch-icon" href="/apple.png"><link rel="stylesheet" href="/a.css">`;

  it("is read from the page, next to the address browsers ask by themselves", () => {
    expect(iconLinks(html, "http://x/blog/")).toEqual(["http://x/logo.png?v=1&x=2", "http://x/blog/small.svg", "http://x/favicon.ico"]);
  });

  it("is named when it is big", () => {
    expect(bigIconFinding(html, "http://x/", [icon("http://x/logo.png?v=1&x=2", 874), icon("http://x/small.svg", 1)], "mobile")).toMatchObject({
      check: "big-site-icon", recipe: "images", items: [{ url: "http://x/logo.png?v=1&x=2", bytes: 874 * KB }],
    });
    expect(bigIconFinding("", "http://x/a/b", [icon("http://x/favicon.ico", 120)], "mobile")?.items).toHaveLength(1);
  });

  it("is fine when it is small or missing, and the same picture is no icon elsewhere", () => {
    expect(bigIconFinding(html, "http://x/", [icon("http://x/logo.png?v=1&x=2", 20), icon("http://x/favicon.ico", 90, 404)], "mobile")).toBeUndefined();
    expect(bigIconFinding(html, "http://x/", [icon("http://x/hero.png", 874)], "mobile")).toBeUndefined();
  });
});
