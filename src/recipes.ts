import { FRAMEWORK_IDS, frameworkById, type Framework } from "./framework.js";
import { distance } from "./typo.js";

const SECTION = /^## By framework\s*$/m;

/** Split the "By framework" section into its top-level bullets, each with its continuation lines. */
function bullets(section: string): string[] {
  const out: string[] = [];
  for (const line of section.split("\n")) {
    if (line.startsWith("- ")) out.push(line);
    else if (out.length && (line.startsWith(" ") || line === "")) out[out.length - 1] += "\n" + line;
  }
  return out.map((b) => b.trimEnd());
}

/** The bold labels a bullet is for: "- **Vite / React / Vue:** ..." gives ["vite", "react", "vue"]. */
function labelsOf(bullet: string): string[] {
  const firstLine = bullet.split("\n")[0];
  return [...firstLine.matchAll(/\*\*([^*]+?):\*\*/g)].flatMap((m) => m[1].split(/[/,]| and /)).map((l) => l.trim().toLowerCase());
}

/** Every framework and UI library name a bullet can be for, lower case. */
const KNOWN_LABELS = new Set(
  [...FRAMEWORK_IDS.map((id) => frameworkById(id)!).flatMap((f) => [f.name, ...f.labels]), "React", "Vue", "Svelte"].map((n) => n.toLowerCase()),
);

/**
 * Whether to show a bullet to a project with these labels: when one of its labels is the project's framework or UI
 * library, by exact name (so "Create React App" doesn't reach every React project), or when none of its labels is
 * a framework at all ("Markdown / CMS content"), since that advice is for everyone.
 */
function bulletMatches(labels: string[], wanted: string[]) {
  return labels.some((l) => wanted.includes(l)) || !labels.some((l) => KNOWN_LABELS.has(l));
}

/**
 * Show a recipe for one framework: the "By framework" section keeps only the bullets for that framework. Returns the
 * recipe unchanged when no bullet matches, so nothing useful is ever hidden.
 */
export function recipeFor(markdown: string, framework: Framework, recipeName: string): string {
  const match = SECTION.exec(markdown);
  if (!match) return markdown;
  const start = match.index + match[0].length;
  const nextHeading = markdown.slice(start).search(/^## /m);
  const end = nextHeading === -1 ? markdown.length : start + nextHeading;
  const wanted = framework.labels.map((l) => l.toLowerCase());
  const keep = bullets(markdown.slice(start, end)).filter((b) => bulletMatches(labelsOf(b), wanted));
  if (!keep.length) return markdown;
  const section = `## For ${framework.name}\n${keep.join("\n")}\n\n(Other frameworks: vitalsfix recipe ${recipeName} --all)\n\n`;
  return markdown.slice(0, match.index) + section + markdown.slice(end);
}

/** What each recipe is for, in a few words, for the list of them. A test checks that none is missing. */
export const ABOUT: Record<string, string> = {
  animations: "movement that makes the browser redraw the page on every frame",
  caching: "files that returning visitors download again",
  "client-rendering": "pages that stay empty until JavaScript has drawn them",
  "dom-size": "pages with thousands of elements",
  fonts: "text that is invisible, jumps, or waits for heavy font files",
  images: "pictures that are too big, in an old format, or loaded before anyone sees them",
  "layout-shift": "a page that jumps while it loads (CLS)",
  "lcp-image": "the biggest picture or text that starts to load too late (LCP)",
  "main-thread": "JavaScript that keeps the page from reacting (TBT, INP)",
  "modern-javascript": "code for old browsers, sent twice, or not minified",
  "page-weight": "everything else that is heavy: video, prefetched files, search indexes",
  "render-blocking": "scripts and styles the first paint waits for (FCP)",
  "request-chains": "files that wait for other files before they start",
  server: "HTML that arrives late, without compression, or over an old protocol",
  "third-parties": "analytics, chat, ads and other companies' scripts",
  "unused-code": "JavaScript and CSS the page doesn't use",
};

/** Metric and plain-word names people (and agents) try before they know the recipe names. */
const ALIASES: Record<string, string> = {
  lcp: "lcp-image",
  cls: "layout-shift",
  inp: "main-thread",
  tbt: "main-thread",
  javascript: "main-thread",
  ttfb: "server",
  compression: "server",
  gzip: "server",
  brotli: "server",
  http2: "server",
  cdn: "server",
  cache: "caching",
  "cache-control": "caching",
  font: "fonts",
  image: "images",
  webp: "images",
  avif: "images",
  css: "render-blocking",
  js: "main-thread",
  hydration: "main-thread",
  prefetch: "page-weight",
  spa: "client-rendering",
  "third-party": "third-parties",
};

/**
 * Which recipe a name means: a recipe name, a check id from the audit's JSON (`image-delivery-insight`, also without
 * "-insight"), or a metric or plain word (`lcp`, `cache`). When it means none, `suggestions` lists close names
 * (typos, or a recipe whose name contains the word).
 */
export function findRecipe(
  input: string,
  names: string[],
  checks: Record<string, { recipe: string }>,
): { name?: string; via?: string; suggestions: string[] } {
  const wanted = input.trim().toLowerCase().replace(/\s+/g, "-");
  if (names.includes(wanted)) return { name: wanted, suggestions: [] };
  const check = checks[wanted] ?? checks[wanted + "-insight"];
  if (check && names.includes(check.recipe)) return { name: check.recipe, via: "check", suggestions: [] };
  const alias = ALIASES[wanted];
  if (alias && names.includes(alias)) return { name: alias, via: "alias", suggestions: [] };
  const close = names.filter((n) => distance(wanted, n) <= Math.max(2, Math.floor(n.length / 4)) || (wanted.length >= 3 && n.includes(wanted)));
  return { suggestions: close };
}
