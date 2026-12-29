import type { PageOptions } from "./lighthouse.js";
import { screenOf, withPage } from "./browser.js";
import { DOWNLOAD_SPEED, type Finding } from "./findings.js";
import type { PageRequest } from "./prefetch.js";

/**
 * Videos below the first screen that download while the page loads: ones with autoplay, or preload="auto". In a test
 * page with a 9 MB one at the bottom, 3 MB came with the page, also with preload="none" or loading="lazy" next to the
 * autoplay (Chrome 159); started when it was scrolled to, none did. Lighthouse only adds the bytes to the page's weight.
 */
export interface Video {
  url: string;
  /** Distance from the top of the page to the top of its box, in CSS pixels. */
  top: number;
  /** Why it downloads at once. Undefined for a video that waits for the visitor. */
  starts?: "autoplay" | "preload";
}

/** Below this a video (a short loop) costs less than a picture. */
const WORTH_IT = 100 * 1024;

/** Whether the page downloads enough video to look where it is. */
export function needsVideoCheck(requests: PageRequest[]): boolean {
  return requests.filter((r) => r.resourceType === "Media").reduce((sum, r) => sum + (r.transferSize ?? 0), 0) >= WORTH_IT;
}

/** A finding for videos that nobody can see yet and that download all the same. */
export function offscreenVideoFinding(videos: Video[], requests: PageRequest[], device: "mobile" | "desktop"): Finding | undefined {
  const fold = screenOf({ desktop: device === "desktop" }).height;
  const items = [...new Set(videos.map((v) => v.url))].flatMap((url) => {
    const uses = videos.filter((v) => v.url === url);
    const first = uses.filter((v) => v.starts).sort((a, b) => a.top - b.top)[0];
    // the same file can play on the first screen too
    if (!first || uses.some((v) => v.top < fold)) return [];
    // a browser reads a video in pieces, each a request of its own
    const bytes = requests.filter((r) => r.url === url && r.resourceType === "Media").reduce((sum, r) => sum + (r.transferSize ?? 0), 0);
    const why = first.starts === "autoplay" ? "plays by itself: start it when it comes into view" : 'has preload="auto": use preload="none" and a poster';
    return bytes >= WORTH_IT ? [{ url, note: `${Math.round(first.top - fold)} px below the first screen, ${why}`, bytes }] : [];
  });
  if (!items.length) return undefined;
  const total = items.reduce((sum, i) => sum + i.bytes, 0);
  return {
    check: "offscreen-videos",
    recipe: "page-weight",
    problem: "Videos below the first screen are downloaded before anyone scrolls to them",
    detail: `${items.length} video${items.length > 1 ? "s" : ""}, ${total >= 1024 * 1024 ? `${(total / 1024 / 1024).toFixed(1)} MB` : `${Math.round(total / 1024)} KB`} while the page loads`,
    savings: {},
    // it comes after what the page needs: no metric moved in the test, but it is the visitor's data
    impact: Math.min(500, Math.round((total * 8) / DOWNLOAD_SPEED[device] / 10)),
    items: items.sort((a, b) => b.bytes - a.bytes).slice(0, 10),
  };
}

/** Runs in the page: every <video> that takes room on it. */
function readVideos(): Video[] {
  return Array.from(document.querySelectorAll("video")).flatMap((v) => {
    const box = v.getBoundingClientRect();
    if (!v.currentSrc || !/^https?:/.test(v.currentSrc) || !box.width || !box.height) return [];
    // "#t=0.1" at the end, used to show a first picture on iPhones, is not part of the request's address
    return [{ url: v.currentSrc.replace(/#.*$/, ""), top: box.top + scrollY, ...(v.autoplay ? { starts: "autoplay" as const } : v.preload === "auto" && v.hasAttribute("preload") ? { starts: "preload" as const } : {}) }];
  });
}

/** Load the page once more in headless Chrome, at the size Lighthouse used, and see where its videos are. */
export async function findVideos(url: string, options: PageOptions = {}): Promise<Video[]> {
  return withPage(options, async (page) => {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
    // frameworks put the video in after their scripts ran; the video itself can take minutes, so its end isn't waited for
    await new Promise((done) => setTimeout(done, 1500));
    return page.evaluate(readVideos);
  });
}
