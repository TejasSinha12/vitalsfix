import type { Finding, Report } from "./findings.js";

/**
 * A short file name for a page's report, from its path: "/" is "home", "/blog/first-post/" is "blog-first-post".
 * Pages on different hosts or ports with the same path get the same name, so `uniqueSlugs` numbers them.
 */
export function pageSlug(url: string): string {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    path = url;
  }
  const slug = path
    .replace(/\.html?$/i, "")
    .replace(/\/index$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "home";
}

/** One file name per page, in order, with "-2", "-3" added when two pages would share a name. */
export function uniqueSlugs(urls: string[]): string[] {
  const seen = new Map<string, number>();
  return urls.map((url) => {
    const slug = pageSlug(url);
    const n = (seen.get(slug) ?? 0) + 1;
    seen.set(slug, n);
    return n === 1 ? slug : `${slug}-${n}`;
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
