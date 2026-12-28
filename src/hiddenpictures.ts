import { DOWNLOAD_SPEED, type Finding, type FindingItem } from "./findings.js";
import type { Picture } from "./offscreen.js";
import type { PageRequest } from "./prefetch.js";

/**
 * Pictures the CSS hides (`display: none` on them or around them) that are downloaded all the same: the logo for the
 * other color scheme, the desktop's banner on a phone, what is in a closed menu or dialog. On a test page Chrome 159
 * downloaded every hidden <img>, and none that had loading="lazy". Lighthouse counts their bytes and says nothing.
 */

/** Below this a picture is not worth a line of its own. */
const SMALL = 10 * 1024;

/** Below this, all of them together are not worth the change. */
const WORTH_IT = 20 * 1024;

/** A finding for downloaded pictures that no visible element of the page uses. */
export function hiddenPictureFinding(pictures: Picture[], requests: PageRequest[], device: "mobile" | "desktop"): Finding | undefined {
  const shown = new Set(pictures.filter((p) => !p.hidden).map((p) => p.url));
  const items: FindingItem[] = [];
  let impact = 0;
  for (const url of new Set(pictures.filter((p) => p.hidden && !p.late).map((p) => p.url))) {
    if (shown.has(url)) continue;
    const request = requests.find((r) => r.url === url && r.resourceType === "Image");
    const bytes = request?.transferSize ?? 0;
    if (bytes < SMALL) continue;
    const { element } = pictures.find((p) => p.url === url && p.hidden)!;
    items.push({ url, note: `${element}, hidden on this screen: with loading="lazy" it waits until it shows`, bytes });
    // the same shares as for pictures below the first screen (see offscreenFinding)
    impact += ((bytes * 8) / DOWNLOAD_SPEED[device]) * (request?.priority === "Medium" || request?.priority === "High" ? 0.5 : 0.1);
  }
  const total = items.reduce((sum, i) => sum + i.bytes!, 0);
  if (total < WORTH_IT) return undefined;
  return {
    check: "hidden-images",
    recipe: "images",
    problem: "Pictures that nobody can see are downloaded",
    detail: `${items.length} picture${items.length > 1 ? "s" : ""}, ${Math.round(total / 1024)} KB`,
    savings: {},
    impact: Math.round(impact),
    items: items.sort((a, b) => b.bytes! - a.bytes!).slice(0, 10),
  };
}
