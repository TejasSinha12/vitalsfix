import { DOWNLOAD_SPEED, type Finding, type FindingItem, type LcpBreakdown } from "./findings.js";
import { CHROME_UA } from "./fontnames.js";
import { pathMatches } from "./hiddenload.js";
import type { PageRequest } from "./prefetch.js";

/**
 * The picture behind the largest element, when it is a CSS background. Lighthouse's image check leaves CSS
 * backgrounds out: on HTML5 UP's Forty the first screen is a 192 KB JPEG background, LCP was 4.4 s, and
 * image-delivery-insight passed with nothing listed.
 */

export interface ImageInfo {
  format: "JPEG" | "PNG" | "GIF" | "WebP" | "AVIF";
  /** Size in pixels. Left out for AVIF, whose size sits deeper in the file. */
  width?: number;
  height?: number;
}

/** The format and size of an image, read from its first bytes. Undefined for anything else (SVG, HTML). */
export function imageInfo(bytes: Uint8Array): ImageInfo | undefined {
  if (bytes.length < 30) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
  if (view.getUint32(0) === 0x89504e47) return { format: "PNG", width: view.getUint32(16), height: view.getUint32(20) };
  if (text(0, 4) === "GIF8") return { format: "GIF", width: view.getUint16(6, true), height: view.getUint16(8, true) };
  if (text(4, 4) === "ftyp" && /^avi[fs]$/.test(text(8, 4))) return { format: "AVIF" };
  if (text(0, 4) === "RIFF" && text(8, 4) === "WEBP") {
    const kind = text(12, 4);
    if (kind === "VP8 ") return { format: "WebP", width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
    if (kind === "VP8L") {
      const bits = view.getUint32(21, true);
      return { format: "WebP", width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    const uint24 = (at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
    return { format: "WebP", width: uint24(24) + 1, height: uint24(27) + 1 };
  }
  if (view.getUint16(0) !== 0xffd8) return undefined;
  // JPEG: walk the segments to the frame header (SOF0 to SOF15, except the DHT, JPG and DAC markers among them)
  for (let at = 2; at + 9 < bytes.length; ) {
    if (bytes[at] !== 0xff) return { format: "JPEG" };
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { format: "JPEG", height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
    }
    at += 2 + view.getUint16(at + 2);
  }
  return { format: "JPEG" };
}

const URL_VALUE = /url\(\s*(?:"([^"]*)"|'([^']*)'|&quot;(.*?)&quot;|([^"')\s]*))\s*\)/gi;

/** The addresses in a CSS value or declaration list, without data: ones. */
function urlsIn(css: string): string[] {
  return [...css.matchAll(URL_VALUE)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4] ?? "").filter((u) => u && !u.startsWith("data:"));
}

/** The background addresses in the declarations of one rule or style attribute. */
function backgroundsIn(declarations: string): string[] {
  return [...declarations.matchAll(/(?:^|[;\s"'])background(?:-image)?\s*:\s*((?:url\([^)]*\)|[^;}])*)/gi)].flatMap((m) => urlsIn(m[1]));
}

/** Backgrounds the CSS gives an element, by its path as Lighthouse writes it ("body > section#banner"). */
export function cssBackgrounds(css: string, element: string): string[] {
  const last = element.split(" > ").pop()!;
  const out = new Set<string>();
  for (const [, list, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}@;]+)\{([^{}]*)\}/g)) {
    const urls = backgroundsIn(body);
    if (!urls.length) continue;
    const fits = list.split(",").map((s) => s.trim()).some((selector) => {
      // the picture of ::before and ::after is another box, with a size of its own
      if (!selector || /:(?:before|after)\b/i.test(selector)) return false;
      const own = selector.split(/\s*[>+~]\s*|\s+/).pop()!;
      return own !== "*" && pathMatches(own, last) && pathMatches(selector, element);
    });
    if (fits) for (const url of urls) out.add(url);
  }
  return [...out];
}

/** The image request an address in the CSS stands for. The CSS is joined from several files, so "../" is dropped. */
function requestFor(address: string, requests: PageRequest[]): PageRequest | undefined {
  const path = address.replace(/^(?:\.{1,2}\/)+/, "").replace(/[?#].*$/, "");
  return requests.find((r) => {
    if (r.resourceType !== "Image") return false;
    if (r.url === address) return true;
    try {
      return !/^https?:/i.test(address) && decodeURI(new URL(r.url).pathname).endsWith(path.startsWith("/") ? path : `/${path}`);
    } catch {
      return false;
    }
  });
}

export interface LcpBackground {
  request: PageRequest;
  /** Another background the CSS gives the same element, downloaded although a script replaced it. */
  replaced?: PageRequest;
}

/** The downloaded picture behind the largest element, or undefined when it has none or is an <img>. */
export function lcpBackground(lcp: LcpBreakdown | undefined, css: string, requests: PageRequest[]): LcpBackground | undefined {
  if (!lcp?.element || /^<(?:img|picture|video|svg|image)\b/i.test(lcp.snippet ?? "")) return undefined;
  const style = /\sstyle="([^"]*)"/i.exec(lcp.snippet ?? "")?.[1];
  const find = (urls: string[]) => urls.map((u) => requestFor(u, requests)).find((r) => r !== undefined);
  const inline = style ? find(backgroundsIn(style)) : undefined;
  const fromCss = find(cssBackgrounds(css, lcp.element));
  const request = inline ?? fromCss;
  if (!request) return undefined;
  return { request, ...(inline && fromCss && inline.url !== fromCss.url ? { replaced: fromCss } : {}) };
}

/** Below this a picture is small enough, whatever its format. */
const SMALL = 30 * 1024;

/**
 * A finding when the picture is heavy for what the screen can show: more than 1.5 times the pixels of the element's
 * box (in the screen's own pixels), or a JPEG, PNG or GIF. `bytes` is the size as sent.
 */
export function backgroundFinding(found: LcpBackground | undefined, info: ImageInfo | undefined, box: LcpBreakdown["box"], device: "mobile" | "desktop"): Finding | undefined {
  if (!found || !info) return undefined;
  const bytes = found.request.transferSize ?? 0;
  const ratio = device === "desktop" ? 1 : 1.75;
  const shown = box && { width: Math.round(box.width * ratio), height: Math.round(box.height * ratio) };
  const pixels = (info.width ?? 0) * (info.height ?? 0);
  const times = shown && pixels ? pixels / (shown.width * shown.height) : 1;
  const tooBig = times > 1.5;
  const old = ["JPEG", "PNG", "GIF"].includes(info.format);
  const items: FindingItem[] = [];
  let saved = 0;
  if (bytes >= SMALL && (tooBig || old)) {
    const size = pixels ? `${info.width}x${info.height} ${info.format}` : info.format;
    const about = [
      tooBig ? `${size} in a box of ${shown!.width}x${shown!.height} screen pixels, ${times.toFixed(1)} times what it can show` : size,
      old ? "WebP or AVIF is smaller" : "",
    ].filter(Boolean).join("; ");
    items.push({ url: found.request.url, note: about, bytes });
    const kept = (tooBig ? bytes / times : bytes) * (old ? 0.5 : 1);
    saved += bytes - kept;
  }
  if (found.replaced) {
    const extra = found.replaced.transferSize ?? 0;
    items.push({ url: found.replaced.url, note: "downloaded for the same element and never shown: the CSS asks for it, then a script puts another picture there", bytes: extra });
    saved += extra;
  }
  if (!items.length) return undefined;
  return {
    check: "lcp-background",
    recipe: "images",
    problem: "The picture behind the first screen is a CSS background, and heavier than it needs to be",
    savings: {},
    // only for the order: the time the bytes that can go take on the simulated connection
    impact: Math.round((saved * 8) / DOWNLOAD_SPEED[device]),
    items,
  };
}

/** What the late-start finding says about a CSS background, where a preload is the only thing it can ask for. */
export const BACKGROUND_PRELOAD = "a CSS background: make the picture small first, a preload wins little";

/**
 * Move "the biggest element starts loading too late" down for a CSS background with no savings estimated. The check
 * fails for every CSS background without a preload, and a preload wins little: 0.15 s of LCP on Start
 * Bootstrap's Agency and nothing on Grayscale (1.80 or 1.88 s with and without it, two rounds of 5 runs). Yet it stood
 * 1st on a page that scored 100.
 */
export function rankBackgroundStart(findings: Finding[], found: LcpBackground | undefined): void {
  const late = findings.find((f) => f.check === "lcp-discovery-insight");
  if (!found || !late || Object.keys(late.savings).length) return;
  late.impact = Math.min(late.impact, 100);
  late.detail ??= BACKGROUND_PRELOAD;
  findings.sort((a, b) => b.impact - a.impact);
}

/** The first bytes of an image: enough for its format and size, even after a long EXIF block. */
export async function downloadImageInfo(url: string, timeoutMs = 10_000): Promise<ImageInfo | undefined> {
  try {
    const res = await fetch(url, { headers: { "user-agent": CHROME_UA, accept: "image/avif,image/webp,*/*" }, signal: AbortSignal.timeout(timeoutMs) });
    return res.ok ? imageInfo(new Uint8Array(await res.arrayBuffer())) : undefined;
  } catch {
    return undefined;
  }
}
