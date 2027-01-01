import type { Finding, Metrics } from "./findings.js";
import type { LighthouseResult } from "./lighthouse.js";

/**
 * Pages whose app doesn't fit the HTML the server sent. React then throws that HTML away and draws the page (or the part
 * around the problem) again, so the largest element comes from JavaScript after all, though it is in the HTML. On an
 * article of a TanStack Start site one `<p>` inside another did this: LCP 3.0 s, and 0.9 s without it. Nothing on
 * the page shows it, and Lighthouse's performance checks don't either: the only trace is an error in the console.
 */
export interface HydrationError {
  library: "React" | "Vue" | "Svelte" | "Angular";
  /** The error as the console shows it, without the stack. */
  message: string;
}

/**
 * React's production errors for this: 418 (the HTML didn't match), 421 and 422 (a Suspense boundary is drawn again), 423 (the
 * whole page is), 425 (a text didn't match, React 18). React's development builds write the first one out.
 */
const REACT = /Minified React error #(?:418|421|422|423|425)\b|Hydration failed because/;
const VUE = /Hydration completed but contains mismatches/;
/**
 * Svelte 5 empties the page and draws it again, and its production build only leaves a warning with this address. On a SvelteKit page
 * with a long list, a `<div>` from a CMS inside a `<p>` did it: LCP 2.2 s instead of 1.45 s (3 runs each).
 */
const SVELTE = /svelte\.dev\/e\/hydration_mismatch\b/;

/**
 * Angular stops when the comment it looks for, <!--nghm-->, is not in the HTML. The page is there and nothing on it works: on a new Angular 21
 * app, prerendered and then put through a comment remover, a button didn't count its clicks, and the score was 100.
 */
const ANGULAR = /\bNG0507\b/;

/** What the console said about it while Lighthouse measured the page (its errors-in-console audit). */
export function hydrationError(lhr: LighthouseResult): HydrationError | undefined {
  const items = (lhr.audits["errors-in-console"]?.details?.items ?? []) as { description?: unknown }[];
  for (const { description } of items) {
    if (typeof description !== "string") continue;
    if (ANGULAR.test(description)) return { library: "Angular", message: "error NG0507: the HTML has no <!--nghm--> comment. Something removes comments, such as an HTML minifier or a CDN setting" };
    const library = REACT.test(description) ? "React" : VUE.test(description) ? "Vue" : undefined;
    if (library) return { library, message: description.split("\n")[0].replace(/^(?:Uncaught )?Error: /, "").replace(/ for the full message or use .*$/, "") };
  }
  const warning = lhr.consoleWarnings?.find((w) => SVELTE.test(w));
  return warning === undefined ? undefined : { library: "Svelte", message: warning.split("\n")[0] };
}

export function hydrationFinding(error: HydrationError | undefined, metrics: Metrics): Finding | undefined {
  if (!error) return undefined;
  const base = { check: "hydration-mismatch", recipe: "client-rendering", savings: {}, items: [{ note: error.message }] };
  // Vue corrects the parts that differ and keeps the rest
  if (error.library === "Vue") return { ...base, problem: "The HTML the server sends is not what the app draws, so Vue has to correct it", impact: 100 };
  // not about speed, but nothing else on the list matters as long as the page doesn't work
  if (error.library === "Angular") return { ...base, problem: "Angular doesn't start on the HTML the server sent, so buttons and forms do nothing", impact: 10_000 };
  // what is drawn again counts as new, so the largest element can only come after the scripts
  const wait = (metrics.lcp ?? 0) - (metrics.fcp ?? 0);
  return { ...base, problem: `${error.library} throws away the HTML the server sent and draws the page again`, impact: Math.max(300, Math.round(wait)) };
}

const STRIPPED: HydrationError = {
  library: "Svelte",
  message: "the HTML has none of the comments (<!--[-->) Svelte finds its place by: something removes them, such as an HTML minifier or a CDN setting",
};

/**
 * A SvelteKit page the server rendered, without a single one of Svelte 5's markers in it. Svelte then starts over without a word in the
 * console. Svelte 4 never wrote these markers, so the app's scripts have to be Svelte 5's: only those know the address of the warning.
 */
export async function strippedComments(html: string, pageUrl: string, timeoutMs = 10_000): Promise<HydrationError | undefined> {
  // node_ids is only there when the server rendered the page (not with ssr = false)
  if (!/__sveltekit_\w+/.test(html) || !/\bnode_ids\s*:/.test(html) || html.includes("<!--[")) return undefined;
  const files = [...html.matchAll(/<link\b[^>]*>/gi)]
    .filter(([tag]) => /\brel=["']?modulepreload\b/i.test(tag))
    .flatMap(([tag]) => /\shref=["']?([^"'\s>]+)/i.exec(tag)?.[1] ?? [])
    .filter((href) => URL.canParse(href, pageUrl))
    .map((href) => new URL(href, pageUrl).href);
  const texts = await Promise.all([...new Set(files)].slice(0, 20).map(async (url) => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      return res.ok ? await res.text() : "";
    } catch {
      return "";
    }
  }));
  return texts.some((t) => SVELTE.test(t)) ? STRIPPED : undefined;
}

/** Elements that end an open <p>: the browser closes it before them, whatever the HTML says. */
const ENDS_P = new Set("address article aside blockquote details div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr main nav ol p pre section table ul".split(" "));

/**
 * An element the browser puts somewhere else than the HTML says: a block inside a <p>, a link inside a link, or a <tr>
 * right inside a <table>. Frameworks write such HTML without complaint in production, and then don't find what they
 * wrote. Only for HTML a framework made, which closes every <p>: written by hand, leaving out </p> is fine.
 */
export function misplacedElement(html: string): string | undefined {
  const plain = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|template|svg|textarea)\b[\s\S]*?<\/\1>/gi, "");
  const open: { p?: string; a?: string } = {};
  let last = "";
  for (const [tag, slash, rawName] of plain.matchAll(/<(\/?)([a-z][a-z0-9-]*)\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) {
    const name = rawName.toLowerCase();
    if (slash) {
      if (name === "p" || name === "a") open[name] = undefined;
    } else {
      if (open.p && ENDS_P.has(name)) return `${short(tag)} inside ${short(open.p)}`;
      if (open.a && name === "a") return `${short(tag)} inside ${short(open.a)}`;
      if (name === "tr" && last === "table") return "<tr> right inside <table>, without a <tbody>";
      if (name === "p" || name === "a") open[name] = tag;
    }
    last = slash ? "" : name;
  }
  return undefined;
}

/** A tag with only its class or id, which is what it can be found by: <p class="my-4 text-muted">. */
function short(tag: string): string {
  const name = /^<([a-z0-9-]+)/i.exec(tag)![1];
  const by = /\s(?:id|class|href)="[^"]{1,60}"/i.exec(tag)?.[0] ?? "";
  return `<${name}${by}>`;
}

/** Say in the finding what in the server's HTML can't stay where it was written, the most common cause. */
export function addMisplaced(findings: Finding[], html: string): void {
  const finding = findings.find((f) => f.check === "hydration-mismatch");
  const found = finding && misplacedElement(html);
  if (found) finding.items.unshift({ note: `${found}: the browser moves it out, so the page is not what the app wrote` });
}
