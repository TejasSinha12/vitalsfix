import { gunzipSync } from "node:zlib";
import { hashPage, isBareLocalAddress, pageAddress } from "./address.js";

/**
 * Where the pages to audit come from when there are more than fit on a command line: a text file with one page per
 * line (--pages), or the site's own sitemap.xml (--sitemap).
 */

/**
 * Pages from a text file: one per line, blank lines and "#" comments skipped ("#/guide" is a page, see hashPage). A line can be a full address or a path
 * ("/blog/"), which is joined to `base` (the first address given on the command line). A local address with no http:// ("localhost:3000/blog", as servers
 * print it) is read like on the command line, not as a path.
 */
export function readPageList(text: string, base?: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, "").trim();
    if (!line || /^#(?!!?\/)/.test(line)) continue;
    if (/^https?:\/\//i.test(line)) out.push(line);
    else if (isBareLocalAddress(line)) out.push(pageAddress(line));
    else if (base) out.push(new URL(line, base).href);
    else throw new Error(`"${line}" in the pages file is a path. Give the site's address too, e.g. vitalsfix audit http://localhost:3000 --pages pages.txt`);
  }
  return out;
}

/** The addresses in a sitemap (<url><loc>) and, for a sitemap index, the child sitemaps (<sitemap><loc>). */
export function parseSitemap(xml: string): { pages: string[]; sitemaps: string[] } {
  // pages someone took out by commenting them out
  const live = xml.replace(/<!--[\s\S]*?-->/g, "");
  const locs = (tag: string) =>
    [...live.matchAll(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<loc>\\s*(?:<!\\[CDATA\\[)?([^<]+?)(?:\\]\\]>)?\\s*</loc>`, "gi"))].map((m) => decode(m[1]));
  // the standard's other form: a text file with one address per line (sitemap.txt)
  if (!/<(?:urlset|sitemapindex|url|sitemap)\b/i.test(xml)) {
    const lines = xml.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return { pages: lines.every((l) => /^https?:\/\/\S+$/i.test(l)) ? lines : [], sitemaps: [] };
  }
  return { pages: locs("url"), sitemaps: locs("sitemap") };
}

function decode(text: string) {
  const names: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  // in one go, so "&amp;lt;" stays "&lt;"; "&#38;" and "&#x26;" are "&" too
  return text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi, (_, number, hex, name) => (name ? names[name.toLowerCase()] : String.fromCodePoint(Math.min(number ? Number(number) : parseInt(hex, 16), 0x10ffff))));
}

/**
 * A sitemap built for production lists production addresses (https://example.com/blog/) even when the build is
 * served at http://localhost:4321. Measure the local build: keep each page's path and use the sitemap's own origin.
 */
export function toOrigin(url: string, origin: string): string {
  try {
    const u = new URL(url);
    return new URL(u.pathname + u.search + (hashPage(url) ? u.hash : ""), origin).href;
  } catch {
    return new URL(url, origin).href;
  }
}

/**
 * At most `limit` pages, spread over the site's sections: the home page, then one page from each first path part
 * ("/blog/...", "/docs/...") in turn. Pages in one section usually share a template, so a spread finds more
 * different problems than the first `limit` blog posts would.
 */
export function samplePages(urls: string[], limit: number): string[] {
  const unique = [...new Set(urls)];
  if (unique.length <= limit) return unique;
  const groups = new Map<string, string[]>();
  for (const url of unique) {
    let section = "";
    try {
      section = new URL(url).pathname.split("/").filter(Boolean)[0] ?? "";
    } catch {}
    groups.set(section, [...(groups.get(section) ?? []), url]);
  }
  const out: string[] = [];
  const lists = [...groups.values()];
  for (let round = 0; out.length < limit; round++) {
    let added = false;
    for (const list of lists) {
      if (round < list.length && out.length < limit) {
        out.push(list[round]);
        added = true;
      }
    }
    if (!added) break;
  }
  return out;
}

/** A big shop can list hundreds of child sitemaps. The pages to audit are picked from these. */
const MOST_SITEMAPS = 50;

/** Fetch a sitemap (and for a sitemap index its child sitemaps, and theirs), with every page moved to its origin. */
export async function sitemapPages(sitemapUrl: string, fetchText: (url: string) => Promise<string> = defaultFetch): Promise<string[]> {
  const origin = new URL(sitemapUrl).origin;
  // the site's own address: look where sitemaps usually are (Astro and WordPress don't use sitemap.xml)
  if (new URL(sitemapUrl).pathname === "/") {
    for (const name of ["sitemap.xml", "sitemap-index.xml", "sitemap_index.xml", "wp-sitemap.xml", "sitemap.txt"]) {
      try {
        return await sitemapPages(`${origin}/${name}`, fetchText);
      } catch (error) {
        // the other names won't answer either, and "no sitemap" would send people to look for a file they have
        if (error instanceof ServerDown) throw new Error(`Nothing is answering at ${origin}. Is the server running, on this port?`);
      }
    }
    // a name of its own is in robots.txt, where search engines look: "Sitemap: https://example.com/map/pages.xml"
    const robots = await fetchText(`${origin}/robots.txt`).catch(() => "");
    for (const [, listed] of robots.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)) {
      const at = toOrigin(listed, origin);
      if (new URL(at).pathname === "/") continue;
      try {
        return await sitemapPages(at, fetchText);
      } catch {
        // an old line for a sitemap that is gone: the next one may be there
      }
    }
    throw new Error(`No sitemap found at ${origin}. Give its full address, e.g. ${origin}/sitemap.xml`);
  }
  const { pages, sitemaps } = parseSitemap(await fetchText(sitemapUrl));
  // a child sitemap the local build doesn't have (a shop's, made by another service) shouldn't stop the others
  let missing: unknown;
  // the standard allows one level, but some sites (WordPress with several languages) have an index of indexes
  const waiting = sitemaps.map((s) => toOrigin(s, origin));
  const seen = new Set([sitemapUrl]);
  for (let child = waiting.shift(); child && seen.size <= MOST_SITEMAPS; child = waiting.shift()) {
    if (seen.has(child)) continue;
    seen.add(child);
    try {
      const found = parseSitemap(await fetchText(child));
      pages.push(...found.pages);
      waiting.push(...found.sitemaps.map((s) => toOrigin(s, origin)));
    } catch (error) {
      missing = error;
    }
  }
  const files = pages.filter(isFile);
  if (files.length && files.length === pages.length) throw new Error(`${sitemapUrl} lists only files (${new URL(files[0], origin).pathname}), no pages to audit`);
  if (!pages.length && missing) throw missing;
  if (!pages.length) throw new Error(`No pages found in ${sitemapUrl}. Is it a sitemap.xml?`);
  return pages.filter((p) => !isFile(p)).map((p) => toOrigin(p, origin));
}

/** PDFs, pictures and downloads, which sitemaps may list for search engines. There is no page to measure, and they would use up --limit. */
function isFile(url: string): boolean {
  return /\.(?:pdf|docx?|xlsx?|pptx?|zip|gz|jpe?g|png|gif|webp|avif|svg|mp4|webm|mp3|txt|csv|json|xml)$/i.test(url.split(/[?#]/)[0]);
}

/**
 * The pages whose path fits one of the patterns: "/blog/" is everything that starts with it, "*" stands for anything, and a
 * comma separates several. Compared with the part after the host, so a pattern works for the local build and the live site.
 */
export function matchingPages(urls: string[], patterns: string): string[] {
  const tests = patterns.split(",").map((p) => p.trim()).filter(Boolean).map((p) => {
    const path = /^https?:/i.test(p) ? pathOf(p) : plain(/^[/*]/.test(p) ? p : `/${p}`);
    return new RegExp("^" + path.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*"));
  });
  return urls.filter((url) => tests.some((t) => t.test(pathOf(url))));
}

function pathOf(url: string): string {
  const { pathname, search } = new URL(url);
  return plain(pathname) + search;
}

/** People write /ब्लॉग/ or copy /%E0%A4%AC.../ from the browser: both are the same page. */
function plain(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** Nothing answers at the sitemap's server at all. */
class ServerDown extends Error {}

async function defaultFetch(url: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    throw new ServerDown(`Could not read the sitemap ${url}: nothing is answering there. Is the server running, on this port?`);
  }
  if (!response.ok) throw new Error(`Could not read the sitemap ${url} (HTTP ${response.status})`);
  const body = Buffer.from(await response.arrayBuffer());
  // sitemap.xml.gz is a gzip file, not a compressed answer, so fetch leaves it packed
  const packed = body[0] === 0x1f && body[1] === 0x8b;
  return (packed ? gunzipSync(body) : body).toString("utf8");
}

/** "http://localhost:3000" and "http://localhost:3000/" are the same page: audit it once. */
export function samePageOnce(urls: string[]): string[] {
  const seen = new Set<string>();
  return urls.filter((url) => {
    let key = url;
    try {
      key = new URL(url).href;
    } catch {}
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
