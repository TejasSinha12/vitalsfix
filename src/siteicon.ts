import { DOWNLOAD_SPEED, type Finding, type FindingItem } from "./findings.js";
import type { PageRequest } from "./prefetch.js";

/**
 * The little picture in the browser's tab, when it is a big file: the logo as it came from the designer, exported at 2,000 px. Every new visitor
 * downloads it on their first page. Lighthouse counts its bytes and says nothing: a test page with an icon of 874 KB got "Nothing slow found".
 */

/** An icon of 180 by 180 px, the biggest a phone asks for, is 5 to 20 KB as PNG, and an .ico with three sizes about 15 KB. */
const BIG = 40 * 1024;

/** The icons a page names (<link rel="icon">), and the address browsers ask when it names none. Apple's and mask icons are not downloaded for a visit. */
export function iconLinks(html: string, page: string): string[] {
  const named = (html.match(/<link\b[^>]*>/gi) ?? []).flatMap((tag) => {
    const rel = /\srel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)?.slice(1).find(Boolean) ?? "";
    const href = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)?.slice(1).find(Boolean);
    if (!href || !rel.toLowerCase().split(/\s+/).includes("icon") || !URL.canParse(href, page)) return [];
    return [new URL(href.replace(/&amp;/g, "&"), page).href];
  });
  return [...new Set([...named, new URL("/favicon.ico", page).href])];
}

export function bigIconFinding(html: string, page: string, requests: PageRequest[], device: "mobile" | "desktop"): Finding | undefined {
  const icons = new Set(iconLinks(html, page));
  const items: FindingItem[] = [];
  for (const { url, transferSize = 0, statusCode = 200 } of requests) {
    if (icons.delete(url) && transferSize >= BIG && statusCode < 400) items.push({ url, bytes: transferSize });
  }
  if (!items.length) return undefined;
  const total = items.reduce((sum, i) => sum + i.bytes!, 0);
  return {
    check: "big-site-icon",
    recipe: "images",
    problem: "The icon in the browser's tab is a big picture",
    detail: `${Math.round(total / 1024)} KB for a few pixels: costs visitors data, hardly changes this score`,
    savings: {},
    // Chrome asks for it last, after everything the page shows
    impact: Math.min(300, Math.round((total * 8) / DOWNLOAD_SPEED[device] / 10)),
    items,
  };
}
