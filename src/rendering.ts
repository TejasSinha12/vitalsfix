import type { LcpBreakdown, Report } from "./findings.js";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Plain text of an HTML document, roughly: no tags, scripts or styles, entities decoded, whitespace squashed. */
export function textOf(html: string): string {
  return html
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] === "#") {
        const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
      }
      return ENTITIES[name.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/** The path part of an image address in an LCP snippet, e.g. "/static/media/hero.4f2a.png". */
function imagePath(snippet: string): string | undefined {
  const src = /\ssrc="([^"]+)"/.exec(snippet)?.[1];
  if (!src || src.startsWith("data:")) return undefined;
  try {
    return new URL(src, "http://x").pathname;
  } catch {
    return undefined;
  }
}

/**
 * Whether the LCP element is already in the HTML the server sends, or only appears after JavaScript runs (a
 * client-rendered app). An image is looked up by its file path, text by its first words. Returns undefined when the
 * element gives nothing to look for (a background image, an image with no src, very short text).
 */
export function lcpInHtml(html: string, lcp: Pick<LcpBreakdown, "snippet" | "text">): boolean | undefined {
  const path = lcp.snippet && /^<img\b/i.test(lcp.snippet) ? imagePath(lcp.snippet) : undefined;
  if (path) {
    const file = path.split("/").pop()!;
    return html.includes(path) || (file.length > 4 && html.includes(file));
  }
  const words = lcp.text?.replace(/…$/, "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!words || words.length < 8) return undefined;
  return textOf(html).includes(words.slice(0, 60));
}

/**
 * Download the page's HTML the way a browser first gets it, before any JavaScript runs. Returns undefined if the
 * server doesn't answer with HTML in time; the check is a hint, so it never fails the audit.
 */
export async function fetchHtml(url: string, timeoutMs = 10_000): Promise<string | undefined> {
  try {
    const res = await fetch(url, { headers: { accept: "text/html" }, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return undefined;
    return await res.text();
  } catch {
    return undefined;
  }
}

/** Fetch the page's HTML and record in the report whether its LCP element is in it (see lcpInHtml). */
export async function markLcpInHtml(report: Report, url: string): Promise<void> {
  if (!report.lcp) return;
  const html = await fetchHtml(url);
  const inHtml = html === undefined ? undefined : lcpInHtml(html, report.lcp);
  if (inHtml !== undefined) report.lcp.inHtml = inHtml;
}
