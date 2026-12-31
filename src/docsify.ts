/**
 * Docsify sites: one index.html, whose scripts download Markdown files and draw them in the browser. There is nothing to build.
 */

/** Whether a page is made with Docsify: it loads its script (its own copy, or a CDN's: `npm/docsify@5` is a script too), or sets its options. */
export function usesDocsify(html: string): boolean {
  return /<script\b[^>]*\ssrc\s*=\s*["']?(?:[^"'\s>]*\/)?docsify(?:\.min)?\.js\b|<script\b[^>]*\ssrc\s*=\s*["']?[^"'\s>]*\/docsify(?:@[\w.^~-]+)?["'\s>]|\bwindow\.\$docsify\s*=/i.test(html);
}
