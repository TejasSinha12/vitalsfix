import type { PageOptions } from "./lighthouse.js";
import type { HTTPRequest, Page } from "puppeteer-core";
import { withPage } from "./browser.js";
import type { Report } from "./findings.js";

/**
 * What moved the page, for layout shifts Lighthouse can't explain. It names images without a size, web fonts and
 * injected iframes, but not a script that hides, shows or adds an element, and it names a font that arrived around
 * the same time even when a script did it. On HTML5 UP's Dimension, main.js hides the articles below the header once
 * the scripts have run (`$main.hide()`): the header, already on screen, jumped by about 100 px (CLS 0.75), and
 * Lighthouse gave no cause in one build and "Web font" in another.
 */

/** A change a script made to the page: which element, and what happened to it. */
export interface PageChange {
  t: number;
  what: "hid" | "showed" | "added" | "removed" | "class";
  element: string;
  /** For "added" and "showed": its top edge on the page and its height right after, in CSS pixels. */
  top?: number;
  height?: number;
  /** For "class": the classes added ("+x") and removed ("-x"). */
  classes?: string;
}

export interface ShiftRecord {
  t: number;
  value: number;
  /** The biggest element that moved, and how far down (+) or up (-) its top edge went, in CSS pixels. */
  element?: string;
  dy?: number;
  /** Where its top edge was before, on the page rather than the screen. */
  from?: number;
}

/** What one extra load of the page showed. Times are milliseconds since the navigation started. */
export interface ShiftTrace {
  shifts: ShiftRecord[];
  changes: PageChange[];
  /** When web fonts finished loading. */
  fonts: number[];
  load?: number;
}

/** A change this long before a shift can be its cause: the browser draws the next frame right after a script ran. */
const WINDOW_MS = 100;

/** Shifts below this are not worth naming a cause for (Google's "good" limit for the whole page is 0.1). */
const WORTH_NAMING = 0.05;

export interface ShiftCause {
  value: number;
  text: string;
  /** Whether a script's change to the page came right before it (then the fix is not in the fonts recipe). */
  script: boolean;
}

function changeText(c: PageChange): string {
  if (c.what === "class") return `a script changed the classes of ${c.element} (${c.classes})`;
  if (c.what === "hid") return `a script hid ${c.element}`;
  if (c.what === "showed") return `a script showed ${c.element}`;
  return `a script ${c.what} ${c.element}`;
}

/** Changes that take or give room come first: a class can change anything, or nothing. */
const RANK: Record<PageChange["what"], number> = { hid: 0, showed: 0, added: 1, removed: 1, class: 2 };

/**
 * Whether a change can have moved this element. What was added below it can't: on a docs site made with Analog a tab panel far down the page
 * was named, while a line above the title had pushed everything down. Unknown places count as possible.
 */
function canMove(c: PageChange, s: ShiftRecord): boolean {
  return c.top === undefined || s.from === undefined || c.top <= s.from + 1;
}

/** How far a change's height is from the distance the element moved: what pushed it down is about as tall. */
function misfit(c: PageChange, s: ShiftRecord): number {
  return c.height === undefined || !s.dy ? Infinity : Math.abs(c.height - Math.abs(s.dy));
}

/**
 * The shifts worth fixing, biggest first, each with what happened right before it. Returns only those with a script's
 * change in the last 100 ms: images and fonts are Lighthouse's to name.
 */
export function shiftCauses(trace: ShiftTrace): ShiftCause[] {
  const out: ShiftCause[] = [];
  for (const s of [...trace.shifts].sort((a, b) => b.value - a.value)) {
    if (s.value < WORTH_NAMING) break;
    const near = trace.changes.filter((c) => c.t <= s.t + 1 && s.t - c.t <= WINDOW_MS && canMove(c, s));
    if (!near.length) continue;
    const best = [...near].sort((a, b) => RANK[a.what] - RANK[b.what] || (misfit(a, s) - misfit(b, s) || 0) || b.t - a.t)[0];
    const moved = s.element ? `${s.element} moved${s.dy ? ` ${Math.abs(s.dy)} px ${s.dy > 0 ? "down" : "up"}` : ""}` : "the page moved";
    const text = `${moved} (CLS ${s.value.toFixed(2)}) right after ${changeText(best)}`;
    // a font that arrived in the same moment may have done part of it, so a class change alone is no proof
    if (best.what === "class" && trace.fonts.some((t) => Math.abs(s.t - t) <= WINDOW_MS)) continue;
    out.push({ value: s.value, text, script: true });
  }
  return out;
}

/**
 * Whether the page jumps enough, for reasons still unclear, to load it once more: CLS 0.1 or more, and Lighthouse
 * didn't put every shift down to an image with no size (a cause it can see for itself, unlike "Web font").
 */
export function needsTrace(report: Report): boolean {
  const finding = report.findings.find((f) => f.check === "cls-culprits-insight");
  if (!finding || (report.metrics?.cls ?? 0) < 0.1) return false;
  return !finding.items.length || !finding.items.every((i) => i.note && i.note.split("; ").every((c) => c.startsWith("Unsized image element")));
}

/**
 * Put the causes at the top of the layout-shift finding. When they make up at least half of the page's CLS, the fix
 * is in the layout-shift recipe, even if Lighthouse blamed a web font.
 */
export function addShiftCauses(report: Report, causes: ShiftCause[]): void {
  const finding = report.findings.find((f) => f.check === "cls-culprits-insight");
  if (!finding || !causes.length) return;
  const explained = causes.reduce((sum, c) => sum + c.value, 0);
  if (explained >= (report.metrics.cls ?? 0) / 2) {
    finding.recipe = "layout-shift";
    finding.problem = "A script moves the page after it has been drawn";
    // the note about sized fallback fonts is about the fix that is no longer the first one
    finding.items = finding.items.filter((i) => i.element || i.url);
  }
  finding.items.unshift(...causes.slice(0, 3).map((c) => ({ note: c.text })));
}

/** Runs in the page before anything else: record layout shifts, web fonts, and what scripts hide, show or add. */
function record() {
  const w = window as unknown as { __vitalsfix: ShiftTrace };
  const trace: ShiftTrace = { shifts: [], changes: [], fonts: [] };
  w.__vitalsfix = trace;
  const now = () => Math.round(performance.now());
  const name = (e: Element) => {
    const cls = typeof e.className === "string" ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
    return e.tagName.toLowerCase() + (e.id ? `#${e.id}` : cls.map((c) => `.${c}`).join(""));
  };
  const place = (e: Element) => {
    const box = e.getBoundingClientRect();
    return { top: Math.round(box.top + scrollY), height: Math.round(box.height) };
  };
  // an element that overlays the page takes no room, so hiding or adding it moves nothing
  const inFlow = (e: Element) => !["absolute", "fixed"].includes(getComputedStyle(e).position);
  const drawn = (e: Element) => !["SCRIPT", "STYLE", "LINK", "META", "TITLE", "NOSCRIPT", "TEMPLATE"].includes(e.tagName);

  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as unknown as { startTime: number; value: number; hadRecentInput: boolean; sources?: { node?: Node; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] }[]) {
      if (entry.hadRecentInput) continue;
      // the source that moved the most: its size times how far it went (a body that moves 16 px is not the story)
      const moved = (s: { previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }) =>
        Math.max(s.currentRect.width * s.currentRect.height, s.previousRect.width * s.previousRect.height) * Math.abs(s.currentRect.y - s.previousRect.y);
      const top = [...(entry.sources ?? [])].sort((a, b) => moved(b) - moved(a))[0];
      const node = top?.node?.nodeType === 1 ? (top.node as Element) : top?.node?.parentElement;
      trace.shifts.push({
        t: Math.round(entry.startTime),
        value: entry.value,
        ...(node ? { element: name(node), dy: Math.round(top.currentRect.y - top.previousRect.y) } : {}),
        // an empty rectangle: it was outside the screen before
        ...(node && top.previousRect.height ? { from: Math.round(top.previousRect.y + scrollY) } : {}),
      });
    }
  }).observe({ type: "layout-shift", buffered: true });

  // While the HTML is still arriving, the parser adds elements too, but only after everything that is there. One that stands before an
  // element from an earlier moment was put there by a script, such as a banner a blocking script writes at the top.
  const seen = new WeakSet<Node>();
  const beforeSeen = (n: Node) => {
    for (let e: Element | null = n as Element; e && e !== document.body; e = e.parentElement) {
      for (let next = e.nextElementSibling; next; next = next.nextElementSibling) if (seen.has(next)) return true;
    }
    return false;
  };

  new MutationObserver((list) => {
    const parsing = document.readyState === "loading";
    const t = now();
    for (const m of list) {
      const e = m.target as Element;
      if (m.type === "childList") {
        const parent = m.target as Element;
        if (!document.body?.contains(parent)) continue;
        for (const [nodes, what] of [[m.addedNodes, "added"], [m.removedNodes, "removed"]] as const) {
          for (const n of Array.from(nodes)) {
            if (n.nodeType !== 1 || !drawn(n as Element)) continue;
            if (parsing && what === "added" && !beforeSeen(n)) continue;
            if (what === "added" && (!n.isConnected || !inFlow(n as Element) || !(n as Element).getBoundingClientRect().height)) continue;
            trace.changes.push({ t, what, element: name(n as Element), ...(what === "added" ? place(n as Element) : {}) });
          }
        }
      } else if (m.attributeName === "class") {
        const before = new Set((m.oldValue ?? "").split(/\s+/).filter(Boolean));
        const after = new Set((e.getAttribute("class") ?? "").split(/\s+/).filter(Boolean));
        const diff = [...[...after].filter((c) => !before.has(c)).map((c) => `+${c}`), ...[...before].filter((c) => !after.has(c)).map((c) => `-${c}`)];
        if (diff.length) trace.changes.push({ t, what: "class", element: name(e), classes: diff.slice(0, 3).join(", ") });
      } else if (inFlow(e)) {
        const was = m.attributeName === "hidden" ? m.oldValue !== null : /display\s*:\s*none/i.test(m.oldValue ?? "");
        const is = m.attributeName === "hidden" ? e.hasAttribute("hidden") : (e as HTMLElement).style?.display === "none";
        if (was !== is) trace.changes.push({ t, what: is ? "hid" : "showed", element: name(e), ...(is ? {} : place(e)) });
      }
    }
    if (parsing) for (const m of list) for (const n of Array.from(m.addedNodes)) seen.add(n);
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ["class", "style", "hidden"] });

  document.fonts?.addEventListener("loadingdone", () => trace.fonts.push(now()));
  addEventListener("load", () => (trace.load = now()));
}

/** How long script files wait for a first paint: a page drawn by its scripts never paints without them. */
const HOLD_MS = 4000;

/**
 * Hold back the page's script files until it has painted, and 300 ms more, so what they move is on screen when it
 * moves. In HTML5 UP's Dimension as downloaded, main.js runs at about the moment of the first paint: Lighthouse counted
 * the shift, while the extra load often had the script first and saw nothing.
 */
async function holdScripts(page: Page): Promise<void> {
  const held: HTTPRequest[] = [];
  let open = false;
  const release = () => {
    open = true;
    for (const request of held.splice(0)) void request.continue().catch(() => undefined);
  };
  await page.exposeFunction("__vitalsfixPainted", () => setTimeout(release, 300));
  await page.evaluateOnNewDocument(() => {
    new PerformanceObserver((_, observer) => {
      observer.disconnect();
      (window as unknown as { __vitalsfixPainted(): void }).__vitalsfixPainted();
    }).observe({ type: "paint", buffered: true });
  });
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    if (open || request.resourceType() !== "script") return void request.continue().catch(() => undefined);
    if (!held.length) setTimeout(release, HOLD_MS);
    held.push(request);
  });
}

/**
 * The causes of the page's shifts: from one extra load, and when that names none, from a second one that holds the
 * scripts back until the page has painted.
 */
export async function findShiftCauses(url: string, options: PageOptions = {}, trace = traceShifts): Promise<ShiftCause[]> {
  const causes = shiftCauses(await trace(url, options));
  return causes.length ? causes : shiftCauses(await trace(url, { ...options, holdScripts: true }));
}

/**
 * Load the page once more in headless Chrome, on a connection as slow as the one Lighthouse simulates, and record
 * what moves and what scripts change. On a fast local server the scripts can run before the first paint, and then
 * nothing visible moves. Once the page's own scripts have run (DOMContentLoaded) the rest loads at full speed, so big
 * images don't hold up the audit. Waits up to 15 seconds for the page to load, then 1.5 seconds more.
 *
 * With `holdScripts`, script files wait until the page has painted (see holdScripts).
 */
export async function traceShifts(url: string, options: PageOptions & { holdScripts?: boolean } = {}): Promise<ShiftTrace> {
  return withPage(options, async (page) => {
    // Lighthouse's own numbers for a connection slowed in Chrome: slow 4G for a phone, a fast wired one for a desktop.
    // With its simulated 4G (150 ms) the scripts sometimes beat the first paint and nothing visible moved: 1 of 4
    // loads of Dimension missed the shift, against 0 of 4 with these
    const [latency, kbps] = options.desktop ? [40, 10_240] : [562.5, 1474.56];
    await page.emulateNetworkConditions({ offline: false, latency, download: (kbps * 1024) / 8, upload: (kbps * 1024) / 8 });
    await page.evaluateOnNewDocument(record);
    if (options.holdScripts) await holdScripts(page);
    page.once("domcontentloaded", () => void page.emulateNetworkConditions(null).catch(() => undefined));
    // a page still loading after 15 seconds has shown its shifts by then
    await page.goto(url, { waitUntil: "load", timeout: 15_000 }).catch(() => undefined);
    await new Promise((done) => setTimeout(done, 1500));
    return page.evaluate(() => (window as unknown as { __vitalsfix: ShiftTrace }).__vitalsfix);
  });
}
