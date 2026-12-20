import type { Finding, FindingItem } from "./findings.js";
import type { OwnFont } from "./hinting.js";
import type { PageRequest } from "./prefetch.js";

const PROBLEM = "Fonts are sent as TTF, OTF or WOFF instead of the smaller WOFF2";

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
    items.push({ note: format.toUpperCase(), url: request.url, bytes });
  }
  if (!items.length) return undefined;
  items.sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));
  const kb = Math.round(total / 1024);
  return {
    check: "old-font-format",
    recipe: "fonts",
    problem: PROBLEM,
    detail: `${items.length} font${items.length > 1 ? "s" : ""}, ${kb} KB`,
    savings: {},
    impact: 100 + Math.min(200, Math.round(total / 1000)),
    items,
  };
}

/** A font file's real format, from its first four bytes. */
export function sniffFontFormat(buf: Uint8Array): "woff2" | "woff" | "ttf" | "otf" | undefined {
  if (buf.length < 4) return undefined;
  const sig = String.fromCharCode(buf[0], buf[1], buf[2], buf[3]);
  if (sig === "wOF2") return "woff2";
  if (sig === "wOFF") return "woff";
  if (sig === "OTTO") return "otf";
  if (sig === "\x00\x01\x00\x00" || sig === "true") return "ttf";
  return undefined;
}

/**
 * The site's own fonts named .woff2 that are another format inside. The server then sends them as font/woff2, so
 * Lighthouse and the old-font-format check see WOFF2, and the browser still downloads the bigger file (a VitePress
 * site had Cascadia Code as WOFF named .woff2).
 */
export function mislabelledFonts(fonts: OwnFont[]): FindingItem[] {
  const items: FindingItem[] = [];
  for (const { request, bytes } of fonts) {
    const actual = sniffFontFormat(bytes);
    if (!actual || actual === "woff2") continue;
    items.push({ note: `${actual.toUpperCase()} named .woff2`, url: request.url, bytes: request.transferSize ?? bytes.length });
  }
  return items;
}

/** Add mislabelled fonts (see mislabelledFonts) to the old-font-format finding, or make one for them. */
export function addMislabelledFonts(findings: Finding[], items: FindingItem[]): void {
  if (!items.length) return;
  let finding = findings.find((f) => f.check === "old-font-format");
  if (!finding) {
    finding = { check: "old-font-format", recipe: "fonts", problem: PROBLEM, savings: {}, impact: 0, items: [] };
    findings.push(finding);
  }
  for (const item of items) if (!finding.items.some((i) => i.url === item.url)) finding.items.push(item);
  finding.items.sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));
  const total = finding.items.reduce((sum, i) => sum + (i.bytes ?? 0), 0);
  const n = finding.items.length;
  finding.detail = `${n} font${n > 1 ? "s" : ""}, ${Math.round(total / 1024)} KB`;
  finding.impact = 100 + Math.min(200, Math.round(total / 1000));
  findings.sort((a, b) => b.impact - a.impact);
}
