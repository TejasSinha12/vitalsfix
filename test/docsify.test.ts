import { describe, expect, it } from "vitest";
import { usesDocsify } from "../src/docsify.js";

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
