import { screenOf, withPage } from "./browser.js";
import type { Finding, FindingItem } from "./findings.js";
import type { PageRequest } from "./prefetch.js";

/**
 * Pictures below the first screen that are downloaded as soon as the page opens. Lighthouse 13 no longer has its
 * offscreen-images audit. On Start Bootstrap's Grayscale (a phone, 5 runs) five pictures came at once; loading the
 * ones below the first screen late took LCP from 8.9 to 8.0 s, because Chrome gives the first pictures of a page the
 * same share of the connection as the files the first screen needs.
 */

/** A picture on the page after it has loaded: an <img>, or a CSS background. */
export interface Picture {
  url: string;
  kind: "img" | "background";
  /** Distance from the top of the page to the top of its box, in CSS pixels. */
  top: number;
  /** The page already loads it late: loading="lazy", or a lazy-loading script. */
  late: boolean;
  element: string;
}

/** Below this a picture is not worth a line of its own. */
const SMALL = 10 * 1024;

/** Below this, all pictures together are not worth the change (or the extra load of the page). */
const WORTH_IT = 50 * 1024;

/** Whether the page downloads enough pictures, next to the one behind the largest element, to look where they are. */
export function needsPictureCheck(requests: PageRequest[], lcpUrl?: string): boolean {
  const others = requests.filter((r) => r.resourceType === "Image" && r.url !== lcpUrl);
  return others.reduce((sum, r) => sum + (r.transferSize ?? 0), 0) >= WORTH_IT;
}

/** Lighthouse's simulated connections, in bits per millisecond: slow 4G for a phone, a wired one for a desktop. */
const SPEED = { mobile: 1638.4, desktop: 10_240 };

/** A finding for pictures whose every use is below the first screen and that nothing loads late. */
export function offscreenFinding(pictures: Picture[], requests: PageRequest[], device: "mobile" | "desktop"): Finding | undefined {
  const fold = screenOf({ desktop: device === "desktop" }).height;
  const uses = new Map<string, Picture[]>();
  for (const p of pictures) uses.set(p.url, [...(uses.get(p.url) ?? []), p]);
  const items: FindingItem[] = [];
  let total = 0;
  let impact = 0;
  for (const [url, all] of uses) {
    // the same file can be the hero and a small card further down: then it is needed at once
    if (all.some((p) => p.top < fold)) continue;
    const eager = all.filter((p) => !p.late).sort((a, b) => a.top - b.top)[0];
    const request = requests.find((r) => r.url === url && r.resourceType === "Image");
    const bytes = request?.transferSize ?? 0;
    if (!eager || bytes < SMALL) continue;
    const where = `${Math.round(eager.top - fold)} px below the first screen`;
    items.push({
      url,
      note: eager.kind === "img" ? `${where}: add loading="lazy"` : `${where}, a CSS background of ${eager.element}: loading="lazy" needs an <img>`,
      bytes,
    });
    total += bytes;
    // half of the time a Medium picture takes was won back on Grayscale (358 KB, 0.9 s); a Low one, as Chrome gives
    // CSS backgrounds, waits its turn and mostly costs the visitor's data
    impact += ((bytes * 8) / SPEED[device]) * (request?.priority === "Medium" || request?.priority === "High" ? 0.5 : 0.1);
  }
  if (total < WORTH_IT) return undefined;
  items.sort((a, b) => b.bytes! - a.bytes!);
  return {
    check: "offscreen-images",
    recipe: "images",
    problem: "Pictures below the first screen are downloaded before anyone scrolls to them",
    detail: `${items.length} picture${items.length > 1 ? "s" : ""}, ${Math.round(total / 1024)} KB`,
    savings: {},
    impact: Math.round(impact),
    items: items.slice(0, 10),
  };
}

/** Runs in the page: every <img> and CSS background that takes room on it. */
function readPictures(): Picture[] {
  const out: Picture[] = [];
  const name = (e: Element) => e.tagName.toLowerCase() + (e.id ? `#${e.id}` : e.classList.length ? `.${e.classList[0]}` : "");
  // lazy-loading scripts (lazysizes, vanilla-lazyload, lozad) keep the address in data-src until it is time
  const byScript = (e: Element) => e.hasAttribute("data-src") || e.hasAttribute("data-srcset") || e.hasAttribute("data-bg");
  for (const e of Array.from(document.body.querySelectorAll("*"))) {
    const box = e.getBoundingClientRect();
    // hidden, or a slide waiting beside the screen: where it will show can't be told from its box
    if (!box.width || !box.height || box.left >= innerWidth || box.right <= 0) continue;
    const top = box.top + scrollY;
    if (e instanceof HTMLImageElement && e.currentSrc) {
      out.push({ url: e.currentSrc, kind: "img", top, late: e.loading === "lazy" || byScript(e), element: name(e) });
    }
    for (const part of [null, "::before", "::after"]) {
      const value = getComputedStyle(e, part).backgroundImage;
      if (!value.includes("url(")) continue;
      for (const [, url] of value.matchAll(/url\("([^"]+)"\)/g)) {
        if (!url.startsWith("data:")) out.push({ url, kind: "background", top, late: byScript(e), element: name(e) + (part ?? "") });
      }
    }
  }
  return out;
}

/** Load the page once more in headless Chrome, at the size Lighthouse used, and see where its pictures are. */
export async function findPictures(url: string, options: { desktop?: boolean } = {}): Promise<Picture[]> {
  return withPage(options, async (page) => {
    await page.goto(url, { waitUntil: "load", timeout: 30_000 });
    return page.evaluate(readPictures);
  });
}
