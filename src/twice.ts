import { DOWNLOAD_SPEED, type Finding, type FindingItem } from "./findings.js";
import type { PageRequest } from "./prefetch.js";

/**
 * A library that a page loads twice, as files: jQuery from the theme and again, in another version, from a plugin or a CDN. Lighthouse's check
 * for duplicated JavaScript looks inside bundles with source maps and doesn't see two plain files. Besides the download, the second jQuery
 * replaces the first, and plugins that were added to the first one are gone.
 */

/** Libraries people add with a <script> or <link> tag. Others are only compared by address, since two unrelated files can be called main.js. */
const LIBRARIES = new Set([
  "jquery", "jquery-ui", "bootstrap", "popper", "react", "react-dom", "vue", "alpine", "lodash", "underscore", "moment", "gsap", "scrolltrigger",
  "swiper", "slick", "owl.carousel", "three", "d3", "chart", "aos", "animate", "fontawesome", "font-awesome", "htmx", "axios", "lottie", "leaflet",
]);

/** Below this a second copy isn't worth a line. */
const SMALL = 5 * 1024;

/** "jquery" for jquery-3.7.1.min.js, jquery.slim.js and https://cdn.jsdelivr.net/npm/jquery@3, whose address ends in the package's name. */
export function libraryOf(url: string): string | undefined {
  let file: string;
  try {
    file = new URL(url).pathname.split("/").pop()!.toLowerCase();
  } catch {
    return undefined;
  }
  const name = file
    .replace(/\.(?:m?js|css)$/, "")
    .replace(/[@.-]v?\d+(?:\.\d+)*(?:-(?:alpha|beta|rc)[\w.]*)?(?=$|[.-])/g, "")
    .replace(/[.-](?:min|slim|bundle|prod|production|development|global|esm|module|umd|cdn|all)(?=$|[.-])/g, "");
  const plain = name.replace(/^(.+)\.js$/, "$1");
  return LIBRARIES.has(plain) ? plain : undefined;
}

/** The same file under two addresses that differ only after the "?" ("main.css?ver=1" and "?ver=2"): two tags, or a page and a script. */
function addressOf(url: string): string | undefined {
  try {
    const { host, pathname } = new URL(url);
    return /\.(?:m?js|css)$/i.test(pathname) ? host + pathname : undefined;
  } catch {
    return undefined;
  }
}

export function twiceFinding(requests: PageRequest[], device: "mobile" | "desktop"): Finding | undefined {
  const groups = new Map<string, Map<string, number>>();
  for (const { url, resourceType, transferSize = 0, statusCode = 200 } of requests) {
    if ((resourceType !== "Script" && resourceType !== "Stylesheet") || statusCode >= 400 || transferSize < SMALL) continue;
    const key = libraryOf(url) ?? addressOf(url);
    if (!key) continue;
    // a library's CSS and its JavaScript are two halves of one thing
    const files = groups.get(`${resourceType} ${key}`) ?? new Map<string, number>();
    files.set(url, transferSize);
    groups.set(`${resourceType} ${key}`, files);
  }
  const items: FindingItem[] = [];
  let extra = 0;
  for (const files of groups.values()) {
    if (files.size < 2) continue;
    const copies = [...files].sort(([, a], [, b]) => b - a);
    // the biggest one stays: every other copy is what the page downloads for nothing
    extra += copies.slice(1).reduce((sum, [, bytes]) => sum + bytes, 0);
    items.push(...copies.map(([url, bytes]) => ({ url, bytes })));
  }
  if (!items.length) return undefined;
  return {
    check: "loaded-twice",
    recipe: "modern-javascript",
    problem: "The same library is loaded more than once, from different files",
    detail: `${Math.round(extra / 1024)} KB more than one copy`,
    savings: {},
    impact: Math.round((extra * 8) / DOWNLOAD_SPEED[device]),
    items: items.slice(0, 10),
  };
}
