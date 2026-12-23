import type { Finding, LcpBreakdown } from "./findings.js";
import { CHROME_UA } from "./fontnames.js";

/**
 * Pages that keep their content hidden until the window's `load` event. HTML5 UP's templates put a class on <body>
 * ("is-preload", "is-loading" in older ones), hide the first screen with it in the CSS, and take it off 100 ms after
 * everything has loaded: every image, font and script, not only what the first screen needs. Lighthouse shows only
 * the result, a largest element with nearly all its time in "drawing", and sends people to the render-blocking files.
 */

export interface HiddenUntilLoad {
  /** The class a script removes when the page has loaded, e.g. "is-preload". */
  className: string;
  /** What it hides, as the CSS says it, without the class: "#header > *". */
  selectors: string[];
  /**
   * Elements with a layer over them (::before or ::after) that the class makes solid: "#banner" for
   * `body.is-preload #banner:after { opacity: 1 }` in HTML5 UP's Forty, over a layer that is otherwise see-through.
   * Lighthouse counts what lies under it as shown.
   */
  covered?: { element: string; layer: string }[];
  /** Whether the page's largest element is inside one of them. Undefined when there is no LCP element to check. */
  holdsLcp?: boolean;
}

const LOAD_HANDLER = /(?:\.(?:on|one|bind)\(\s*|addEventListener\(\s*)["']load["']|\.load\(\s*(?:function|\()|\bonload\s*=\s*(?:function|\()/g;
const REMOVE_CLASS = /(?:removeClass\(|classList\.remove\()\s*["']([\w -]+)["']/g;
/** How far after the start of a load handler a class removal still belongs to it. */
const HANDLER_LENGTH = 300;

/** The classes a script takes off when the window has loaded. */
export function classesRemovedOnLoad(script: string): string[] {
  const out = new Set<string>();
  for (const m of script.matchAll(LOAD_HANDLER)) {
    const body = script.slice(m.index, m.index + HANDLER_LENGTH);
    for (const r of body.matchAll(REMOVE_CLASS)) for (const name of r[1].trim().split(/\s+/)) out.add(name);
  }
  return [...out];
}

const HIDES = /(?:^|[;\s])(?:opacity\s*:\s*0(?:\.0+)?|visibility\s*:\s*hidden|display\s*:\s*none)\s*(?:!important\s*)?(?:;|$)/i;

/** The parts of a selector inside `body.<class>` / `html.<class>` / `.<class>`, or undefined when it has none. */
function insideOf(selector: string, className: string): string | undefined {
  const m = /^(?:html\s+)?(?:html|body)?((?:[.#][\w-]+)+)\s*(.*)$/i.exec(selector.trim());
  if (!m || !m[1].split(/(?=[.#])/).includes(`.${className}`)) return undefined;
  const rest = m[2].replace(/^[>+~]\s*/, "").trim();
  // ::before and ::after are decoration, not the content
  return rest && !/:(?:before|after)\b/i.test(rest) ? rest : undefined;
}

/** Whether an element's path, as Lighthouse gives it ("header#header > div.content > p"), goes through a selector. */
export function pathMatches(selector: string, path: string): boolean {
  const steps = path.split(" > ");
  let at = 0;
  for (const part of selector.split(/\s*[>+~]\s*|\s+/).filter(Boolean)) {
    const want = /^([a-z][\w-]*|\*)?(.*)$/i.exec(part.replace(/:.*$/, ""))!;
    const marks = want[2].match(/[.#][\w-]+/g) ?? [];
    const found = steps.findIndex((step, i) => {
      if (i < at) return false;
      const tag = /^[a-z][\w-]*/i.exec(step)?.[0].toLowerCase();
      if (want[1] && want[1] !== "*" && want[1].toLowerCase() !== tag) return false;
      // Lighthouse gives an element's id or first class only, so one that fits is enough
      return !marks.length || marks.some((mark) => step.split(/(?=[.#])/).includes(mark));
    });
    if (found < 0) return false;
    at = found + 1;
  }
  return true;
}

const LAYER = /::?(?:before|after)$/i;
const OPACITY = /(?:^|[;\s])opacity\s*:\s*([\d.]+)/i;

/** Layers over an element that `className` makes solid and that are see-through without it. */
function coveredBy(rules: { list: string; body: string }[], className: string): { element: string; layer: string }[] {
  const out = new Map<string, string>();
  const plain = (selector: string) => selector.trim().replace("::", ":");
  for (const { list, body } of rules) {
    if (!list.includes(`.${className}`) || Number(OPACITY.exec(body)?.[1] ?? 0) !== 1) continue;
    for (const selector of list.split(",")) {
      const m = /^(?:html\s+)?(?:html|body)?((?:[.#][\w-]+)+)\s+(.+)$/i.exec(selector.trim());
      if (!m || !LAYER.test(m[2]) || !m[1].split(/(?=[.#])/).includes(`.${className}`)) continue;
      const base = rules.filter((r) => r.list.split(",").some((s) => plain(s) === plain(m[2]))).map((r) => r.body).join(";");
      const normal = OPACITY.exec(base)?.[1];
      if (normal === undefined || Number(normal) >= 1 || !/background(?:-color|-image)?\s*:/i.test(base)) continue;
      out.set(m[2].replace(LAYER, "").replace(/^[>+~]\s*/, "").trim(), m[2]);
    }
  }
  return [...out].map(([element, layer]) => ({ element, layer }));
}

/** What the page hides until it has loaded, or undefined when it hides nothing. */
export function hiddenUntilLoad(html: string, css: string, scripts: string[], lcp?: Pick<LcpBreakdown, "element">): HiddenUntilLoad | undefined {
  const rootClasses = new Set([...html.matchAll(/<(?:html|body)\b[^>]*\sclass\s*=\s*["']([^"']*)["']/gi)].flatMap((m) => m[1].split(/\s+/)));
  const all = scripts.join("\n");
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@(?:-webkit-|-moz-|-o-)?keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, "");
  const rules = [...text.matchAll(/([^{}@;]+)\{([^{}]*)\}/g)].map(([, list, body]) => ({ list, body }));
  for (const className of new Set(scripts.flatMap(classesRemovedOnLoad))) {
    // it hides the page from the start only when the HTML has it, or a script puts it on
    const added = new RegExp(`(?:addClass\\(|classList\\.add\\()\\s*["'][^"']*\\b${className}\\b`).test(all);
    if (!rootClasses.has(className) && !added) continue;
    const selectors = new Set<string>();
    for (const { list, body } of rules) {
      if (!list.includes(`.${className}`) || !HIDES.test(body)) continue;
      for (const selector of list.split(",")) {
        const inside = insideOf(selector, className);
        if (inside) selectors.add(inside);
      }
    }
    const covered = coveredBy(rules, className);
    if (!selectors.size && !covered.length) continue;
    const found: HiddenUntilLoad = { className, selectors: [...selectors], ...(covered.length ? { covered } : {}) };
    if (lcp?.element) found.holdsLcp = found.selectors.some((s) => pathMatches(s, lcp.element!));
    return found;
  }
  return undefined;
}

/** The page's own scripts: inline ones, and files from the same server (at most 10, each under 300 KB). */
export async function ownScripts(html: string, pageUrl: string, timeoutMs = 10_000): Promise<string[]> {
  const out: string[] = [];
  const files: string[] = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const src = /\ssrc\s*=\s*["']?([^"'\s>]+)/i.exec(m[1])?.[1];
    if (!src) {
      out.push(m[2]);
      continue;
    }
    try {
      const url = new URL(src.replace(/&amp;/g, "&"), pageUrl);
      if (url.host === new URL(pageUrl).host) files.push(url.href);
    } catch {
      // not an address
    }
  }
  const texts = await Promise.all([...new Set(files)].slice(0, 10).map(async (url) => {
    try {
      const res = await fetch(url, { headers: { "user-agent": CHROME_UA }, signal: AbortSignal.timeout(timeoutMs) });
      const text = res.ok ? await res.text() : "";
      return text.length < 300_000 ? text : "";
    } catch {
      return "";
    }
  }));
  return [...out, ...texts].filter(Boolean);
}

export function hiddenUntilLoadFinding(found: HiddenUntilLoad | undefined): Finding | undefined {
  if (!found) return undefined;
  return {
    check: "hidden-until-load",
    recipe: "render-blocking",
    problem: "The page stays hidden until everything on it has loaded",
    detail: found.holdsLcp ? "the largest element is hidden too" : undefined,
    savings: {},
    impact: found.holdsLcp ? 400 : 150,
    items: [
      ...found.selectors.map((s) => ({ note: `${s} is hidden while the page has the class "${found.className}", which a script removes after the load event` })),
      ...(found.covered ?? []).map((c) => ({ note: `${c.element} is under a solid layer (${c.layer}) until then: Lighthouse counts it as shown, visitors don't see it yet` })),
    ],
  };
}
