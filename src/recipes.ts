import { FRAMEWORKS, type Framework } from "./framework.js";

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
  [...FRAMEWORKS.flatMap((f) => [f.name, ...f.labels]), "React", "Vue", "Svelte", "WordPress", "plain HTML"].map((n) => n.toLowerCase()),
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
