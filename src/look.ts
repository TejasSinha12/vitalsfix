import type { Page } from "puppeteer-core";
import { withPage } from "./browser.js";

/**
 * Whether a page still looks the same after a speed fix: where its texts and pictures are, and how big. On Start
 * Bootstrap's Grayscale a picture swapped for a smaller file was drawn 800 px wide on a desktop
 * instead of 1,044, which moved the rest of the page up by 69 px. No speed number shows that.
 */

/** A piece of text, a picture or an element with an id: [x, y, width, height] in CSS pixels, by a name for it. */
export interface Look {
  url: string;
  screens: { screen: "phone" | "desktop"; height: number; boxes: Record<string, [number, number, number, number]>; broken: string[] }[];
}

export interface LookChange {
  name: string;
  before: [number, number, number, number];
  after: [number, number, number, number];
}

export interface ScreenDiff {
  screen: "phone" | "desktop";
  height: [before: number, after: number];
  /** Things with another size, from the top of the page down: usually where a change starts. */
  resized: LookChange[];
  /** Things with the same size in another place, often only pushed there by one above. */
  moved: LookChange[];
  gone: string[];
  added: string[];
  /** Pictures that don't load now and did before. */
  broken: string[];
}

/** Rounding moves things by a pixel when a picture's new size has a slightly different ratio. */
const TOLERANCE = 2;

/**
 * Pictures under a new file name: by the same box first, then in page order when as many came as went. A WebP for the
 * card on Grayscale had to be called something else than the hero it was a copy of.
 */
function renamedPictures(was: Record<string, LookChange["before"]>, now: Record<string, LookChange["before"]>): Map<string, string> {
  const pictures = (a: typeof was, b: typeof was) => Object.keys(a).filter((n) => n.startsWith("image ") && !(n in b)).sort((x, y) => a[x][1] - a[y][1]);
  const out = new Map<string, string>();
  let added = pictures(now, was);
  const gone = pictures(was, now).filter((name) => {
    const same = added.find((n) => now[n].every((v, i) => Math.abs(v - was[name][i]) <= TOLERANCE));
    if (!same) return true;
    out.set(name, same);
    added = added.filter((n) => n !== same);
    return false;
  });
  if (gone.length === added.length) gone.forEach((name, i) => out.set(name, added[i]));
  return out;
}

export function compareLooks(before: Look, after: Look): ScreenDiff[] {
  return before.screens.flatMap((was) => {
    const now = after.screens.find((s) => s.screen === was.screen);
    if (!now) return [];
    const diff: ScreenDiff = { screen: was.screen, height: [was.height, now.height], resized: [], moved: [], gone: [], added: [], broken: now.broken.filter((b) => !was.broken.includes(b)) };
    const renamed = renamedPictures(was.boxes, now.boxes);
    for (const [name, a] of Object.entries(was.boxes)) {
      const b = now.boxes[renamed.get(name) ?? name];
      if (!b) {
        diff.gone.push(name);
        continue;
      }
      const off = (i: number) => Math.abs(a[i] - b[i]) > TOLERANCE;
      if (off(2) || off(3)) diff.resized.push({ name, before: a, after: b });
      else if (off(0) || off(1)) diff.moved.push({ name, before: a, after: b });
    }
    diff.added = Object.keys(now.boxes).filter((name) => !(name in was.boxes) && ![...renamed.values()].includes(name));
    for (const list of [diff.resized, diff.moved]) list.sort((x, y) => x.before[1] - y.before[1]);
    return [diff];
  });
}

/** Whether a screen looks different. New things alone don't count: a CSS background that became an <img> is one. */
export function looksDifferent(d: ScreenDiff): boolean {
  return d.resized.length + d.moved.length + d.gone.length + d.broken.length > 0 || Math.abs(d.height[0] - d.height[1]) > TOLERANCE;
}

const size = (box: LookChange["before"]) => `${box[2]}x${box[3]}`;

const NAMES = { phone: "Phone", desktop: "Desktop" };

/** The result in plain lines, at most a few per kind. */
export function lookLines(diffs: ScreenDiff[]): string[] {
  const lines: string[] = [];
  const some = (list: string[], what: string) => {
    if (list.length) lines.push(`  ${what}: ${list.slice(0, 3).join(", ")}${list.length > 3 ? ` and ${list.length - 3} more` : ""}`);
  };
  for (const d of diffs) {
    if (!looksDifferent(d)) {
      lines.push(`${NAMES[d.screen]}: every text and picture has the same place and size`);
      continue;
    }
    const [was, now] = d.height;
    lines.push(`${NAMES[d.screen]}: looks different${Math.abs(was - now) > TOLERANCE ? `, the page is ${Math.abs(was - now)} px ${now < was ? "shorter" : "taller"}` : ""}`);
    some(d.broken, "pictures that don't load");
    some(d.resized.map((c) => `${c.name} ${size(c.before)} -> ${size(c.after)}`), "other size, from the top down");
    some(d.moved.map((c) => {
      const [dx, dy] = [c.after[0] - c.before[0], c.after[1] - c.before[1]];
      return `${c.name} ${Math.abs(dy) >= Math.abs(dx) ? `${Math.abs(dy)} px ${dy > 0 ? "down" : "up"}` : `${Math.abs(dx)} px ${dx > 0 ? "right" : "left"}`}`;
    }), "moved");
    some(d.gone, "not found any more");
  }
  return lines;
}

/** Runs in the page: the box of every text, picture and element with an id. */
function readBoxes(): Pick<Look["screens"][number], "height" | "boxes" | "broken"> {
  const boxes: Record<string, [number, number, number, number]> = {};
  const seen = new Map<string, number>();
  const broken: string[] = [];
  const add = (name: string, e: Element) => {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(e).visibility === "hidden") return;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    boxes[n > 1 ? `${name} (${n})` : name] = [r.x + scrollX, r.y + scrollY, r.width, r.height].map(Math.round) as [number, number, number, number];
  };
  for (const e of Array.from(document.body.querySelectorAll("*"))) {
    if (e.closest("svg") || e.matches("script, style, noscript, template")) continue;
    if (e.id) add(`#${e.id}`, e);
    if (e instanceof HTMLImageElement) {
      // the file's name without its ending, size or build hash: hero.jpg and hero-800.webp are the same picture
      const file = (e.currentSrc || e.src).split(/[?#]/)[0].split("/").pop() ?? "";
      const name = `image ${file.replace(/\.\w+$/, "").replace(/([-_.@](\d+(x\d+)?[wx]?|phone|mobile|small|[\w-]*\d[\w-]{7,}))+$/i, "") || "without a file"}`;
      add(name, e);
      if (e.currentSrc && e.complete && !e.naturalWidth) broken.push(name);
      continue;
    }
    const text = Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim();
    if (text.length > 1) add(`"${text.length > 40 ? text.slice(0, 40) + "…" : text}"`, e);
  }
  return { height: document.documentElement.scrollHeight, boxes, broken };
}

/** Scroll to the end and back, so lazy pictures load and things that appear on scroll have appeared. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    // at most 60 steps: a feed that grows as you scroll has no end
    for (let y = 0, i = 0; y < document.documentElement.scrollHeight && i < 60; y += innerHeight / 2, i++) {
      scrollTo({ top: y, behavior: "instant" });
      await wait(50);
    }
    scrollTo({ top: 0, behavior: "instant" });
    await Promise.race([document.fonts.ready, wait(3000)]);
    const loading = Array.from(document.images).filter((i) => !i.complete && i.getBoundingClientRect().width);
    await Promise.race([Promise.all(loading.map((i) => new Promise((done) => (i.onload = i.onerror = done)))), wait(5000)]);
    // transitions set off by the scrolling (a menu that shrinks) end
    await wait(700);
  });
}

/** Load a page at a phone's and a desktop's size and note where everything is. */
export async function takeLook(url: string): Promise<Look> {
  const at = (screen: "phone" | "desktop") => withPage({ desktop: screen === "desktop" }, async (page) => {
    await page.goto(url, { waitUntil: "load", timeout: 60_000 });
    await settle(page);
    return { screen, ...(await page.evaluate(readBoxes)) };
  });
  return { url, screens: await Promise.all([at("phone"), at("desktop")]) };
}
