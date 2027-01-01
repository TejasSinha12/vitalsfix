import type { Page } from "puppeteer-core";
import { withPage } from "./browser.js";

/**
 * Whether a page still looks the same after a speed fix: where its texts and pictures are, and how big. On Start
 * Bootstrap's Grayscale a picture swapped for a smaller file was drawn 800 px wide on a desktop
 * instead of 1,044, which moved the rest of the page up by 69 px. No speed number shows that. Colors and text weight are
 * noted too: CSS removed as "unused" often takes a color with it and moves nothing.
 */

/** A gradient's kind ("linear-gradient") and its colors in order. Angles and stops are left out: minifiers rewrite them. */
export interface Gradient {
  kind: string;
  colors: number[][];
}

/** Text color, background color and font weight. Colors are [red, green, blue, opacity], each 0 to 255. */
export interface Style {
  color?: number[];
  background: number[];
  weight?: string;
  gradients?: Gradient[];
}

/** A piece of text, a picture, a video, a form field or an element with an id: [x, y, width, height] in CSS pixels, by a name for it. */
export interface Look {
  url: string;
  /** Set when the page's dark version was looked at (--dark). */
  dark?: true;
  /** Parts of the page that were left out (--ignore), as CSS selectors. */
  ignore?: string[];
  /** Set when gradients were noted: looks saved by an older version have none, which doesn't mean the page had none. */
  gradients?: true;
  screens: { screen: "phone" | "desktop"; height: number; boxes: Record<string, [number, number, number, number]>; broken: string[]; styles?: Record<string, Style> }[];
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
  /** Things with another color or weight, as "text #ffffff -> #000000". */
  restyled: { name: string; change: string }[];
  gone: string[];
  added: string[];
  /** Pictures that don't load now and did before. */
  broken: string[];
}

/** Rounding moves things by a pixel when a picture's new size has a slightly different ratio. */
const TOLERANCE = 2;

/** Minifiers write colors in another notation (oklch as lab or hex), which can round a channel differently. */
const COLOR_TOLERANCE = 3;

const hex = (c: number[]) => (c[3] === 0 ? "none" : "#" + (c[3] === 255 ? c.slice(0, 3) : c).map((v) => v.toString(16).padStart(2, "0")).join(""));

function sameColor(a: number[], b: number[]) {
  // see-through is see-through, whatever color it would have been
  if (a[3] === 0 && b[3] === 0) return true;
  return a.every((v, i) => Math.abs(v - b[i]) <= COLOR_TOLERANCE);
}

const gradientText = (list: Gradient[]) => list.map((g) => `${g.kind} ${g.colors.map(hex).join(" ")}`).join(" and ") || "none";

function sameGradients(a: Gradient[], b: Gradient[]) {
  return a.length === b.length && a.every((g, i) => g.kind === b[i].kind && g.colors.length === b[i].colors.length && g.colors.every((c, n) => sameColor(c, b[i].colors[n])));
}

function styleChange(a: Style, b: Style, gradients: boolean): string {
  const out: string[] = [];
  if (a.color && b.color && !sameColor(a.color, b.color)) out.push(`text ${hex(a.color)} -> ${hex(b.color)}`);
  if (!sameColor(a.background, b.background)) out.push(`background ${hex(a.background)} -> ${hex(b.background)}`);
  const [was, now] = [a.gradients ?? [], b.gradients ?? []];
  if (gradients && !sameGradients(was, now)) out.push(`${was.length ? "" : "gradient "}${gradientText(was)} -> ${gradientText(now)}`);
  if (a.weight && b.weight && a.weight !== b.weight) out.push(`weight ${a.weight} -> ${b.weight}`);
  return out.join(", ");
}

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

/**
 * Ids that scripts make up anew on every load (Swiper's "swiper-wrapper-10d8f2c81a4b5c9d7", React's ":r1:"): an id that is gone and a new one
 * with the very same box are one element. Without this an unchanged page with a slider "looked different" each time.
 */
function renamedIds(was: Record<string, LookChange["before"]>, now: Record<string, LookChange["before"]>): Map<string, string> {
  const out = new Map<string, string>();
  const added = Object.keys(now).filter((n) => n.startsWith("#") && !(n in was));
  for (const name of Object.keys(was)) {
    if (!name.startsWith("#") || name in now) continue;
    const at = added.findIndex((n) => now[n].every((v, i) => Math.abs(v - was[name][i]) <= TOLERANCE));
    if (at !== -1) out.set(name, added.splice(at, 1)[0]);
  }
  return out;
}

export function compareLooks(before: Look, after: Look): ScreenDiff[] {
  return before.screens.flatMap((was) => {
    const now = after.screens.find((s) => s.screen === was.screen);
    if (!now) return [];
    const diff: ScreenDiff = { screen: was.screen, height: [was.height, now.height], resized: [], moved: [], restyled: [], gone: [], added: [], broken: now.broken.filter((b) => !was.broken.includes(b)) };
    const renamed = new Map([...renamedPictures(was.boxes, now.boxes), ...renamedIds(was.boxes, now.boxes)]);
    for (const [name, a] of Object.entries(was.boxes)) {
      const b = now.boxes[renamed.get(name) ?? name];
      if (!b) {
        diff.gone.push(name);
        continue;
      }
      // looks saved by an older version have no styles
      const [style, styleNow] = [was.styles?.[name], now.styles?.[renamed.get(name) ?? name]];
      const change = style && styleNow ? styleChange(style, styleNow, Boolean(before.gradients && after.gradients)) : "";
      if (change) diff.restyled.push({ name, change });
      const off = (i: number) => Math.abs(a[i] - b[i]) > TOLERANCE;
      if (off(2) || off(3)) diff.resized.push({ name, before: a, after: b });
      else if (off(0) || off(1)) diff.moved.push({ name, before: a, after: b });
    }
    diff.added = Object.keys(now.boxes).filter((name) => !(name in was.boxes) && ![...renamed.values()].includes(name));
    for (const list of [diff.resized, diff.moved]) list.sort((x, y) => x.before[1] - y.before[1]);
    diff.restyled.sort((x, y) => was.boxes[x.name][1] - was.boxes[y.name][1]);
    return [diff];
  });
}

/** Whether a screen looks different. New things alone don't count: a CSS background that became an <img> is one. */
export function looksDifferent(d: ScreenDiff): boolean {
  return d.resized.length + d.moved.length + d.restyled.length + d.gone.length + d.broken.length > 0 || Math.abs(d.height[0] - d.height[1]) > TOLERANCE;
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
      lines.push(`${NAMES[d.screen]}: every text and picture has the same place, size and color`);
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
    some(d.restyled.map((c) => `${c.name} ${c.change}`), "other color or weight");
    some(d.gone, "not found any more");
  }
  return lines;
}

/** Several pages: the ones that look different with their lines, then how many look the same. */
export function pageLookLines(pages: { page: string; diffs: ScreenDiff[] }[]): string[] {
  const different = pages.filter((p) => p.diffs.some(looksDifferent));
  const lines = different.flatMap((p) => [`${p.page}`, ...lookLines(p.diffs).map((l) => `  ${l}`), ""]);
  const same = pages.length - different.length;
  if (!different.length) lines.push(`${same === 1 ? "The page looks" : `All ${same} pages look`} the same: every text and picture has the same place, size and color`);
  else lines.push(`${different.length} of ${pages.length} page${pages.length === 1 ? "" : "s"} look${different.length === 1 ? "s" : ""} different`);
  return lines;
}

/** Runs in the page: the box of every text, picture and element with an id. */
function readBoxes(ignore: string): Pick<Look["screens"][number], "height" | "boxes" | "broken" | "styles"> {
  const boxes: Record<string, [number, number, number, number]> = {};
  const seen = new Map<string, number>();
  const broken: string[] = [];
  const styles: Record<string, Style> = {};
  // painted on one pixel and read back, so rgb(), oklch() and lab() all become the same four numbers
  const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const colors = new Map<string, number[]>();
  const rgba = (css: string) => {
    let c = colors.get(css);
    if (!c) {
      pixel.clearRect(0, 0, 1, 1);
      pixel.fillStyle = css;
      pixel.fillRect(0, 0, 1, 1);
      colors.set(css, (c = Array.from(pixel.getImageData(0, 0, 1, 1).data)));
    }
    return c;
  };
  // computed colors are always written as a function: rgb(), oklch(), color(srgb ...)
  const gradientsOf = (css: string) => {
    const starts = [...css.matchAll(/(?:repeating-)?(?:linear|radial|conic)-gradient/g)];
    return starts.map((m, i) => ({
      kind: m[0],
      colors: (css.slice(m.index, starts[i + 1]?.index).match(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)/g) ?? []).map(rgba),
    }));
  };
  const add = (name: string, e: Element) => {
    const r = e.getBoundingClientRect();
    const css = getComputedStyle(e);
    if (!r.width || !r.height || css.visibility === "hidden") return;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    const key = n > 1 ? `${name} (${n})` : name;
    // an element known only by its id may hold no text of its own, so only its background counts
    const gradients = gradientsOf(css.backgroundImage);
    styles[key] = { background: rgba(css.backgroundColor), ...(/^(?:"|field )/.test(name) ? { color: rgba(css.color), weight: css.fontWeight } : {}), ...(gradients.length ? { gradients } : {}) };
    boxes[key] = [r.x + scrollX, r.y + scrollY, r.width, r.height].map(Math.round) as [number, number, number, number];
  };
  for (const e of Array.from(document.body.querySelectorAll("*"))) {
    if (ignore && e.closest(ignore)) continue;
    if (e.closest("svg") || e.matches("script, style, noscript, template")) continue;
    if (e.id) add(`#${e.id}`, e);
    // a hero or a card often has neither an id nor text of its own
    else if (getComputedStyle(e).backgroundImage.includes("-gradient(")) add(`<${e.localName}> with a gradient`, e);
    if (e instanceof HTMLImageElement) {
      // the file's name without its ending, size or build hash: hero.jpg and hero-800.webp are the same picture
      const file = (e.currentSrc || e.src).split(/[?#]/)[0].split("/").pop() ?? "";
      const name = `image ${file.replace(/\.\w+$/, "").replace(/([-_.@](\d+(x\d+)?[wx]?|phone|mobile|small|[\w-]*\d[\w-]{7,}))+$/i, "") || "without a file"}`;
      add(name, e);
      if (e.currentSrc && e.complete && !e.naturalWidth) broken.push(name);
      continue;
    }
    if (e instanceof HTMLVideoElement) {
      const file = (e.currentSrc || e.dataset.src || e.poster).split(/[?#]/)[0].split("/").pop() ?? "";
      add(`video ${file.replace(/\.\w+$/, "") || "without a file"}`, e);
      continue;
    }
    // what a field shows is no text of the page: a form that lost its CSS changed size and nothing was said
    if (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement) {
      const button = e instanceof HTMLInputElement && /^(?:submit|button|reset)$/.test(e.type) ? e.value : "";
      if (e.type !== "hidden") add(`field ${button || e.getAttribute("placeholder") || e.getAttribute("aria-label") || e.name || e.type}`, e);
      continue;
    }
    const text = Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim();
    if (text.length > 1) add(`"${text.length > 40 ? text.slice(0, 40) + "…" : text}"`, e);
  }
  return { height: document.documentElement.scrollHeight, boxes, broken, styles };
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

/**
 * Read the page until two readings in a row are the same. AstroWind's home page counts its numbers up when they are
 * scrolled to, and one look caught "1.6K" on the way, so an unchanged page "looked different". A slideshow never
 * stops: after 4 seconds the last reading counts.
 */
async function steadyBoxes(page: Page, ignore: string): Promise<ReturnType<typeof readBoxes>> {
  let last = await page.evaluate(readBoxes, ignore);
  for (const end = Date.now() + 4000; Date.now() < end; ) {
    await new Promise((done) => setTimeout(done, 300));
    const next = await page.evaluate(readBoxes, ignore);
    if (JSON.stringify(next) === JSON.stringify(last)) return next;
    last = next;
  }
  return last;
}

/** Two looks with the same parts left out can be compared; any other pair says "gone" for what only one of them has. */
export function sameIgnored(a: Look, b: Look): boolean {
  return [...(a.ignore ?? [])].sort().join() === [...(b.ignore ?? [])].sort().join();
}

/** Load a page at a phone's and a desktop's size, in its light or dark version, and note where everything is. */
export async function takeLook(url: string, dark = false, ignore: string[] = []): Promise<Look> {
  const at = (screen: "phone" | "desktop") => withPage({ desktop: screen === "desktop", dark }, async (page) => {
    await page.goto(url, { waitUntil: "load", timeout: 60_000 });
    await settle(page);
    return { screen, ...(await steadyBoxes(page, ignore.join(", "))) };
  });
  return { url, gradients: true, ...(dark ? { dark: true as const } : {}), ...(ignore.length ? { ignore } : {}), screens: await Promise.all([at("phone"), at("desktop")]) };
}
