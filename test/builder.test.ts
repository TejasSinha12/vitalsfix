import { describe, expect, it } from "vitest";
import { builderNamed, builderOf } from "../src/builder.js";
import { frameworkById } from "../src/framework.js";
import { recipeCommand } from "../src/report.js";

// addresses copied from the live pages on December 28, 2026
const seen: [string, string, string[]][] = [
  ["astro", "https://astrowind.vercel.app/", ["/_astro/Layout.Qhl5tzJT.css"]],
  ["sveltekit", "https://svelte.dev/", ["/_app/immutable/entry/start.CCL7xHps.js"]],
  ["docusaurus", "https://docusaurus.io/docs", ["/katex/katex.min.css", "/assets/js/runtime~main.62148f3f1a.js"]],
  ["docusaurus", "https://jestjs.io/", ["/assets/js/runtime~main.285cbbf2.js"]],
  ["gatsby", "https://www.gatsbyjs.com/", ["/webpack-runtime-b419743dabe34cbed2bd.js"]],
  ["wordpress", "https://wordpress.org/news/", ["/news/wp-content/themes/wporg-news-2021/build/style.css?ver=1793285751"]],
  ["vitepress", "https://vitepress.dev/guide/getting-started", ["/assets/style.DBaMudVZ.css", "/assets/chunks/framework.BqB55_P8.js"]],
  ["sphinx", "https://numpy.org/doc/stable/", ["/doc/stable/_static/styles/theme.css?digest=55c26ed414f5f8a31ebb", "/doc/stable/_static/pygments.css?v=8f2a1f02"]],
  ["mkdocs", "https://www.python-httpx.org/", ["/assets/stylesheets/main.7e37652d.min.css"]],
  ["zensical", "https://typer.tiangolo.com/", ["/assets/javascripts/bundle.9e76c64c.min.js", "/assets/stylesheets/modern/main.e2cf241e.min.css"]],
  ["mdbook", "https://doc.rust-lang.org/book/", ["/book/css/chrome-d279d366.css", "/book/ayu-highlight-3fdfc3ac.css"]],
  ["mdbook", "https://docs.helix-editor.com/", ["/ayu-highlight.css"]],
  ["quarto", "https://quarto.org/docs/guide/", ["/site_libs/quarto-nav/quarto-nav.js", "/site_libs/quarto-html/popper.min.js"]],
  ["quarto", "https://example.org/report.html", ["/report_files/libs/quarto-html/quarto.js"]],
  ["nuxt", "https://nuxt.com/", ["/_nuxt/entry.DH0j39h-.css"]],
  ["next", "https://nextjs.org/", ["/_next/static/immutable/chunks/2s84mgxyw3ok2.css"]],
  ["angular", "https://angular.dev/", ["/styles-3DPZ5TDV.css", "/main-6S2EXADB.js"]],
  ["angular", "https://rxjs.dev/", ["/polyfills.bc9d8207f7e2cd6f.js", "/main.c7428e100951acee.js"]],
  ["react-router", "https://reactrouter.com/", ["/assets/tailwind-Cgtbbhqy.css", "/assets/entry.client-BVIS7KF3.js"]],
];

describe("the site builder, from the files a page loads", () => {
  for (const [id, page, files] of seen) {
    it(id, () => {
      expect(builderOf(page, files.map((f) => new URL(f, page).href))).toBe(id);
      expect(frameworkById(id)?.id).toBe(id);
    });
  }
  it("is not known for a page without marks", () => {
    expect(builderOf("https://example.com/", ["https://example.com/css/style.css", "https://example.com/js/main.js"])).toBeUndefined();
  });
  it("is not that of a widget from another site", () => {
    expect(builderOf("https://example.com/", ["https://chat.example.net/_next/static/chunks/main.js"])).toBeUndefined();
  });
});

describe("the site builder, from what the HTML says", () => {
  it("is the one its generator tag names", () => {
    // tags copied from the live pages on December 28, 2026
    for (const [id, tag] of [
      ["hugo", '<meta name="generator" content="Hugo 0.173.2">'],
      ["hugo", '<meta name=generator content="Hugo 0.173.0">'],
      ["vuepress", '<meta name="generator" content="VuePress 2.0.0-rc.33" />'],
      ["vuepress", '<meta name="generator" content="VuePress 1.9.10">'],
      ["hexo", '<meta name="generator" content="Hexo 8.1.2">'],
      ["jekyll", '<meta name="generator" content="Jekyll v3.10.0" />'],
      ["eleventy", '<meta name="generator" content="Eleventy (Build Awesome) v4.0.0" />'],
      ["astro", '<meta name="generator" content="Astro v7.4.8">'],
      ["mkdocs", '<meta name=generator content="mkdocs-1.6.1, mkdocs-material-9.8.3">'],
      ["wordpress", '<meta name="generator" content="Site Kit by Google 1.2" /><meta name="generator" content="WordPress 7.3-alpha-66114" />'],
      ["hugo", "<meta content='Hugo 0.119.0' name='generator'>"],
      ["mdbook", "<!-- Book generated using mdBook -->"],
      ["quarto", '<meta name="generator" content="quarto-1.11.10">'],
      ["tanstack-start", '<script>(self.$R=self.$R||{})["tsr"]=[];self.$_TSR={h(){this.hydrated=!0,this.c()}}</script>'],
      ["docsify", '<script src="//cdn.jsdelivr.net/npm/docsify@5/dist/docsify.min.js"></script>'],
      ["analog", '<app-root ng-version="22.3.4" ngh="1" ng-server-context="ssr-analog">'],
      ["angular", '<app-root ng-version="22.3.0" ng-server-context="ssg">'],
    ]) {
      expect(builderNamed(`<head><title>x</title>${tag}</head>`), tag).toBe(id);
      expect(frameworkById(id)?.id).toBe(id);
    }
  });
  it("is not known from other tags or builders", () => {
    for (const html of ['<meta name="generator" content="Pelican">', '<meta name="description" content="Hugo is a generator">', "<p>Jekyll v4</p>", '<p>It writes ng-version="22" there</p>', '<meta name="generator">', '<meta name="generator" content="Hugolin 2">'])
      expect(builderNamed(html), html).toBeUndefined();
  });
});

describe("the command that shows a fix", () => {
  it("names the framework only when this folder doesn't show it", () => {
    expect(recipeCommand("images", {})).toBe("vitalsfix recipe images");
    expect(recipeCommand("images", { frameworkFlag: "astro" })).toBe("vitalsfix recipe images --framework astro");
  });
});
