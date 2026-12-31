import { hashPage } from "./address.js";
import type { Finding, Report } from "./findings.js";

/**
 * A short file name for a page's report, from its path: "/" is "home", "/blog/first-post/" is "blog-first-post",
 * and "/#/quickstart" is "quickstart".
 * Pages on different hosts or ports with the same path get the same name, so `uniqueSlugs` numbers them.
 */
export function pageSlug(url: string): string {
  let path: string;
  try {
    path = new URL(url).pathname.replace(/\/(index\.html?)?$/i, "") + (hashPage(url) ?? "");
  } catch {
    path = url;
  }
  // "/ब्लॉग" arrives as "/%E0%A4%AC...": name it after the letters, not the codes
  try {
    path = decodeURIComponent(path);
  } catch {}
  const slug = path
    .replace(/\.html?$/i, "")
    .replace(/\/index$/i, "")
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return shorten(slug) || "home";
}

/** File names can be 255 bytes at most, and a letter outside English takes 2 to 4: leave room for "-12.json". */
function shorten(slug: string): string {
  let out = "";
  let bytes = 0;
  for (const letter of slug) {
    bytes += Buffer.byteLength(letter);
    if (bytes > 150) return out.replace(/-+$/, "");
    out += letter;
  }
  return out;
}

/** One file name per page, in order, with "-2", "-3" added when two pages would share a name. */
export function uniqueSlugs(urls: string[]): string[] {
  const slugs = urls.map(pageSlug);
  // a numbered name must not be another page's own name: "/a", "/a-2" and "/a/" would save two reports as a-2.json
  const own = new Set(slugs);
  const used = new Set<string>();
  return slugs.map((slug) => {
    let name = slug;
    for (let n = 2; used.has(name) || (name !== slug && own.has(name)); n++) name = `${slug}-${n}`;
    used.add(name);
    return name;
  });
}

/** A problem found on more than one page, which usually comes from a shared layout, so one fix covers them all. */
export interface SharedFinding {
  check: string;
  recipe: string | null;
  problem: string;
  /** The pages it was found on, as their slugs. */
  pages: string[];
}

/**
 * Problems found on two or more of the pages, most pages first. A check on every page is almost always in the
 * layout, the CSS or a script every page loads: fixing it there fixes every page at once.
 */
export function sharedFindings(reports: Report[], slugs: string[]): SharedFinding[] {
  const byCheck = new Map<string, { finding: Finding; pages: string[]; impact: number }>();
  reports.forEach((report, i) => {
    for (const finding of report.findings) {
      const entry = byCheck.get(finding.check) ?? { finding, pages: [], impact: 0 };
      entry.pages.push(slugs[i]);
      entry.impact += finding.impact;
      byCheck.set(finding.check, entry);
    }
  });
  return [...byCheck.values()]
    .filter((e) => e.pages.length > 1)
    .sort((a, b) => b.pages.length - a.pages.length || b.impact - a.impact)
    .map(({ finding, pages }) => ({ check: finding.check, recipe: finding.recipe, problem: finding.problem, pages }));
}

/** The page with the lowest score, which is where to start. Ties go to the one listed first. */
export function slowestPage(reports: Report[]): number {
  let worst = 0;
  reports.forEach((r, i) => {
    if (r.score < reports[worst].score) worst = i;
  });
  return worst;
}
