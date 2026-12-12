import type { Finding, FindingItem } from "./findings.js";
import type { PageRequest } from "./prefetch.js";

/** A font request's format, from its MIME type or, when the server sends a generic one, its file extension. */
export function fontFormat(request: PageRequest): "woff2" | "woff" | "ttf" | "otf" | undefined {
  if (request.url.startsWith("data:")) return undefined;
  const mime = (request.mimeType ?? "").toLowerCase();
  if (mime.includes("woff2")) return "woff2";
  if (mime.includes("woff")) return "woff";
  if (/(ttf|truetype|sfnt)/.test(mime)) return "ttf";
  if (/(otf|opentype)/.test(mime)) return "otf";
  let path = request.url;
  try {
    path = new URL(request.url).pathname;
  } catch {}
  const ext = /\.(woff2|woff|ttf|otf)$/i.exec(path)?.[1]?.toLowerCase();
  return ext as "woff2" | "woff" | "ttf" | "otf" | undefined;
}

/**
 * A finding for web fonts sent as TTF, OTF or WOFF instead of WOFF2. Lighthouse 13 no longer flags the format, but
 * WOFF2 is compressed for fonts (Brotli with a font-specific transform), so it is smaller than the same font gzipped
 * by the server, and much smaller when the server doesn't compress fonts at all. Fonts usually block text from
 * showing (or swap late), and a site often preloads them, so they start early and compete with the LCP image. On
 * the Hugo docs site the two TTF fonts were 202 KB gzipped and 161 KB as WOFF2. Undefined when every font is WOFF2.
 */
export function fontFormatFinding(requests: PageRequest[]): Finding | undefined {
  const items: FindingItem[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const request of requests) {
    if (request.resourceType && request.resourceType !== "Font") continue;
    const format = fontFormat(request);
    if (!format || format === "woff2" || seen.has(request.url)) continue;
    // without a resourceType, only count files that are clearly fonts by name
    if (!request.resourceType && !/\.(woff|ttf|otf)$/i.test(request.url.split(/[?#]/)[0])) continue;
    seen.add(request.url);
    const bytes = request.transferSize ?? 0;
    total += bytes;
    items.push({ note: `${request.url} (${format.toUpperCase()})`, url: request.url, bytes });
  }
  if (!items.length) return undefined;
  items.sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));
  const kb = Math.round(total / 1024);
  return {
    check: "old-font-format",
    recipe: "fonts",
    problem: "Fonts are sent as TTF, OTF or WOFF instead of the smaller WOFF2",
    detail: `${items.length} font${items.length > 1 ? "s" : ""}, ${kb} KB`,
    savings: {},
    impact: 100 + Math.min(200, Math.round(total / 1000)),
    items,
  };
}
