import type { Finding, FindingItem } from "./findings.js";
import type { LighthouseResult } from "./lighthouse.js";

/** One request the page made while Lighthouse measured it (from the network-requests audit). */
export interface PageRequest {
  url: string;
  resourceType?: string;
  /** e.g. 200, or 404 for a file that isn't there */
  statusCode?: number;
  transferSize?: number;
  /** e.g. "font/ttf" */
  mimeType?: string;
  /** Chrome's priority for it, e.g. "Medium" */
  priority?: string;
}

/** Every request in a Lighthouse result. */
export function requestsOf(lhr: LighthouseResult): PageRequest[] {
  const items = (lhr.audits["network-requests"]?.details?.items ?? []) as PageRequest[];
  return items.filter((r) => typeof r?.url === "string");
}

/**
 * The addresses of `<link rel="prefetch">` tags in the HTML, made absolute. `dns-prefetch` is left out: it only
 * looks up a host name and downloads nothing.
 */
export function prefetchLinks(html: string, pageUrl: string): string[] {
  const out = new Set<string>();
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = /\srel\s*=\s*["']?([^"'>]+)/i.exec(tag)?.[1] ?? "";
    if (!rel.toLowerCase().split(/\s+/).includes("prefetch")) continue;
    const href = /\shref\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1];
    if (!href) continue;
    try {
      out.add(new URL(href.replace(/&amp;/g, "&"), pageUrl).href);
    } catch {
      // not an address
    }
  }
  return [...out];
}

/**
 * A finding for files the HTML prefetches that were downloaded while the page loaded. Prefetch is meant for the next
 * page, but tags in the HTML start at once and share the connection with the page's own files; in Lighthouse's phone
 * simulation every file that starts before the largest paint delays it. A file the page also uses itself (an image
 * in the page) is downloaded twice. Undefined when nothing was prefetched during the measurement.
 */
export function prefetchFinding(links: string[], requests: PageRequest[]): Finding | undefined {
  const items: FindingItem[] = [];
  let total = 0;
  for (const url of links) {
    const fetched = requests.filter((r) => r.url === url);
    if (!fetched.length) continue;
    const bytes = Math.max(...fetched.map((r) => r.transferSize ?? 0));
    total += bytes;
    // the prefetch itself shows up as "Other"; any other type means the page used the file too
    const usedByPage = fetched.some((r) => r.resourceType && r.resourceType !== "Other");
    items.push(usedByPage
      ? { note: `${url} is also used by this page, so it is downloaded twice`, bytes }
      : { url, bytes });
  }
  if (!items.length) return undefined;
  items.sort((a, b) => Number(Boolean(b.note)) - Number(Boolean(a.note)) || (b.bytes ?? 0) - (a.bytes ?? 0));
  return {
    check: "early-prefetch",
    recipe: "page-weight",
    problem: "Files for later pages are prefetched while this page is still loading",
    detail: `${items.length} file${items.length > 1 ? "s" : ""}`,
    savings: {},
    // small files, but on a real VitePress site removing four (12 KB) moved LCP by about 300 ms
    impact: 100 + Math.min(200, Math.round(total / 100)),
    items,
  };
}
