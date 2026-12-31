import { describe, expect, it } from "vitest";
import { searchIndexFinding, usesDocsify } from "../src/docsify.js";

describe("usesDocsify", () => {
  it("knows its script, from a CDN or the site itself, and its options", () => {
    for (const html of [
      '<script src="//cdn.jsdelivr.net/npm/docsify@5/dist/docsify.min.js"></script>',
      '<script defer src="https://cdn.jsdelivr.net/npm/docsify@4.6.6/lib/docsify.min.js"></script>',
      '<script src="assets/vendor/docsify/docsify.js"></script>',
      '<script src="//cdn.jsdelivr.net/npm/docsify@5"></script>',
      "<script src=docsify.min.js></script>",
      "<script>\n  window.$docsify = { name: 'x' }</script>",
    ]) expect(usesDocsify(html), html).toBe(true);
  });

  it("is not fooled by a page about it, or by its plugins on their own", () => {
    for (const html of [
      "<p>Add docsify.min.js to your page</p>",
      '<a href="https://docsify.js.org/docsify.min.js">Docsify</a>',
      '<script src="https://cdn.jsdelivr.net/npm/docsify-tabs@1/dist/docsify-tabs.min.js"></script>',
      '<script src="/assets/about-docsify.js"></script>',
    ]) expect(usesDocsify(html), html).toBe(false);
  });
});

describe("searchIndexFinding", () => {
  const html = '<script src="//cdn.jsdelivr.net/npm/docsify@4/lib/docsify.min.js"></script>';
  const pages = (n: number, host = "a") => Array.from({ length: n }, (_, i) => ({ url: `http://${host}/page-${i}.md`, transferSize: 1024 }));

  it("counts the pages that were downloaded to be searched", () => {
    const requests = [{ url: "data:image/png;base64,xx" }, { url: "http://a/README.md", transferSize: 2048 }, ...pages(20)];
    expect(searchIndexFinding(html, requests, "http://a/#/")).toMatchObject({ check: "search-index", recipe: "page-weight", detail: expect.stringMatching(/^21 Markdown files, 22 KB: /) });
  });

  it("says nothing about the files one page needs, other sites' files, or a page made otherwise", () => {
    expect(searchIndexFinding(html, pages(5), "http://a/")).toBeUndefined();
    // the same file asked for twice, as for a preload that didn't match
    expect(searchIndexFinding(html, [...pages(6), ...pages(6)], "http://a/")).toBeUndefined();
    expect(searchIndexFinding(html, pages(30, "raw.githubusercontent.com"), "http://a/")).toBeUndefined();
    expect(searchIndexFinding("<html></html>", pages(30), "http://a/")).toBeUndefined();
  });
});
