import type { CDPSession, Frame } from "puppeteer-core";
import type { PageOptions } from "./lighthouse.js";
import { screenOf, withPage } from "./browser.js";
import { DOWNLOAD_SPEED, type Finding } from "./findings.js";

/**
 * Embeds (<iframe>: a video player, a map, a form) further down the page that load with it. An embed from another site runs in a
 * process of its own, where Lighthouse doesn't see it start: of a test page whose player brought 265 KB of JavaScript it
 * said 1.5 KB and "Nothing slow found".
 */
export interface Embed {
  url: string;
  /** Distance from the top of the page to the top of its box, in CSS pixels. */
  top: number;
  lazy: boolean;
  /** What the embed and the frames inside it downloaded in this load. */
  bytes: number;
}

/** Below this an embed (a small form, a badge) isn't worth a line. */
const WORTH_IT = 50 * 1024;

/** Chrome starts a loading="lazy" embed when it is nearer than this to the screen: at 2,177 px it loaded with the page, at 2,577 px it didn't. */
const LAZY_STARTS = 2500;

/** Whether the page's HTML has an <iframe>. Most pages need no extra load. */
export function mayHaveEmbeds(html: string): boolean {
  return /<iframe\b/i.test(html);
}

export function offscreenEmbedFinding(embeds: Embed[], device: "mobile" | "desktop"): Finding | undefined {
  const fold = screenOf({ desktop: device === "desktop" }).height;
  const items = embeds
    .filter((e) => !e.lazy && e.top >= fold && e.bytes >= WORTH_IT)
    .sort((a, b) => b.bytes - a.bytes)
    .map((e) => ({ url: e.url, note: noteFor(Math.round(e.top - fold)), bytes: e.bytes }));
  if (!items.length) return undefined;
  const total = items.reduce((sum, i) => sum + i.bytes, 0);
  return {
    check: "offscreen-embeds",
    recipe: "third-parties",
    problem: "Embeds below the first screen load before anyone scrolls to them",
    detail: `${items.length} embed${items.length > 1 ? "s" : ""}, ${total >= 1024 * 1024 ? `${(total / 1024 / 1024).toFixed(1)} MB` : `${Math.round(total / 1024)} KB`} while the page loads`,
    savings: {},
    impact: Math.min(500, Math.round((total * 8) / DOWNLOAD_SPEED[device] / 10)),
    items: items.slice(0, 10),
  };
}

function noteFor(below: number): string {
  if (below > LAZY_STARTS) return `${below} px below the first screen: add loading="lazy"`;
  return `${below} px below the first screen, where loading="lazy" still loads it: load it on a click, or when it comes into view`;
}

/** Load the page once more in headless Chrome, at the size Lighthouse used, and see what each of its embeds downloads. */
export async function findEmbeds(url: string, options: PageOptions = {}): Promise<Embed[]> {
  return withPage(options, async (page) => {
    const sizes = new Map<string, number>();
    const owners = new Map<string, Frame>();
    const watch = async (session: CDPSession): Promise<void> => {
      session.on("Network.loadingFinished", (e) => sizes.set(e.requestId, e.encodedDataLength));
      // frames of other sites are targets of their own, held until they are told to go on
      session.on("sessionattached", (child) => void watch(child).catch(() => {}));
      await Promise.all([
        session.send("Network.enable"),
        session.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }),
        session.send("Runtime.runIfWaitingForDebugger"),
      ]);
    };
    await watch(await page.createCDPSession());
    page.on("request", (request) => {
      let frame = request.frame();
      while (frame?.parentFrame()?.parentFrame()) frame = frame.parentFrame();
      // the browser's own number for the request: there at run time, left out of puppeteer's types
      if (frame?.parentFrame()) owners.set((request as unknown as { id: string }).id, frame);
    });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
    // an embed's own scripts go on loading after the page is done, and some never stop
    await page.waitForNetworkIdle({ idleTime: 1000, timeout: 8000 }).catch(() => {});
    const out: Embed[] = [];
    for (const element of await page.$$("iframe")) {
      const frame = await element.contentFrame();
      const at = await element.evaluate((e) => {
        const box = e.getBoundingClientRect();
        return { url: e.src, top: box.top + scrollY, lazy: e.loading === "lazy", shown: box.width > 1 && box.height > 1 };
      });
      if (!frame || !at.shown || !/^https?:/.test(at.url)) continue;
      const bytes = [...owners].reduce((sum, [id, owner]) => sum + (owner === frame ? (sizes.get(id) ?? 0) : 0), 0);
      out.push({ url: at.url, top: at.top, lazy: at.lazy, bytes });
    }
    return out;
  });
}
