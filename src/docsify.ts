import type { Finding } from "./findings.js";
import type { PageRequest } from "./prefetch.js";

/**
 * Docsify sites: one index.html, whose scripts download Markdown files and draw them in the browser. Its search plugin makes the
 * index in every visitor's browser: with `paths: "auto"`, the default, it downloads each page the sidebar links to while the
 * first one is still being drawn. "You need to know CSS" asked for 52 Markdown files that way and showed 3 of them.
 */

/** Whether a page is made with Docsify: it loads its script (its own copy, or a CDN's: `npm/docsify@5` is a script too), or sets its options. */
export function usesDocsify(html: string): boolean {
  return /<script\b[^>]*\ssrc\s*=\s*["']?(?:[^"'\s>]*\/)?docsify(?:\.min)?\.js\b|<script\b[^>]*\ssrc\s*=\s*["']?[^"'\s>]*\/docsify(?:@[\w.^~-]+)?["'\s>]|\bwindow\.\$docsify\s*=/i.test(html);
}

/** A page needs its own file, the sidebar, the navbar, a cover and a footer, and may embed a few more. */
const NORMAL = 8;

/** A finding for the pages of the site that were downloaded to be searched, before anyone searched. */
export function searchIndexFinding(html: string, requests: PageRequest[], page: string): Finding | undefined {
  if (!usesDocsify(html)) return undefined;
  const { host } = new URL(page);
  const files = new Map<string, number>();
  for (const { url, transferSize } of requests) {
    const at = URL.canParse(url) ? new URL(url) : undefined;
    if (at?.host === host && /\.md$/i.test(at.pathname)) files.set(at.pathname, transferSize ?? 0);
  }
  if (files.size <= NORMAL) return undefined;
  const bytes = [...files.values()].reduce((sum, b) => sum + b, 0);
  return {
    check: "search-index",
    recipe: "page-weight",
    problem: "The search box downloads the whole site before anyone searches",
    detail: `${files.size} Markdown files, ${Math.round(bytes / 1024)} KB: costs visitors data, hardly changes this score`,
    savings: {},
    // on that site (LCP 9 s) the score was the same without them, and LCP 0.1 s sooner at most, in two rounds of 3 runs
    impact: 60,
    items: [...files].slice(-3).map(([path, size]) => ({ url: new URL(path, page).href, bytes: size })),
  };
}
