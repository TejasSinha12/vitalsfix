import { REDRAWN_NOTE } from "./redraw.js";
import type { BudgetMiss } from "./budget.js";
import { CHECKS, unsteadyCls, unsteadyMetrics, type Comparison, type Finding, type FindingItem, type LazyAhead, type Report, LEFT_OUT_NOTE, mayLeaveOutScripts } from "./findings.js";
import { missingText } from "./missing.js";
import type { SharedFinding } from "./pages.js";
import { KIND_NAMES, kindChangesText, weightText, type FileKind } from "./weight.js";

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: string) => (text: string | number) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : String(text));
export const green = paint("32");
export const red = paint("31");
export const yellow = paint("33");
export const dim = paint("2");
export const bold = paint("1");

/** Lighthouse's own colour bands: 90+ good, 50-89 needs work, below 50 poor. */
export function scoreColor(score: number) {
  return score >= 90 ? green : score >= 50 ? yellow : red;
}

export function formatMs(ms?: number) {
  if (ms === undefined) return "-";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;
}

/**
 * Sizes for people: MB with one decimal, KB with one decimal under 100 KB (so "10 KB -> 12 KB, +1 KB" reads
 * "10.4 KB -> 11.6 KB, +1.2 KB"), and bytes under 1 KB. A ".0" is left out.
 */
export function formatBytes(bytes?: number) {
  if (bytes === undefined) return "";
  const size = Math.abs(bytes);
  if (size >= 1024 * 1024) return `${trimZero((bytes / 1024 / 1024).toFixed(1))} MB`;
  if (size >= 100 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (size >= 1024) return `${trimZero((bytes / 1024).toFixed(1))} KB`;
  return `${Math.round(bytes)} B`;
}

function trimZero(text: string) {
  return text.replace(/\.0$/, "");
}

const LABELS: Record<string, string> = {
  fcp: "First paint",
  lcp: "Largest paint (LCP)",
  tbt: "Blocking time",
  cls: "Layout shift (CLS)",
  speedIndex: "Speed index",
  weight: "Page weight",
};

/** Google's "good" LCP limit for Core Web Vitals. */
export const GOOD_LCP = 2500;

export function lcpIsSlow(report: Report) {
  return report.metrics.lcp === undefined || report.metrics.lcp > GOOD_LCP;
}

/** One thing over budget, as its name, what it is and the limit. */
export function missText(m: BudgetMiss, labelOf: (metric: string) => string = (metric) => LABELS[metric] ?? metric): { label: string; text: string } {
  if (m.what === "score") return { label: "Score", text: `${m.actual || "none"}, needs at least ${m.limit}` };
  if (m.what === "requests") return { label: "Files downloaded", text: `${m.actual}, limit ${m.limit}` };
  const kind = KIND_NAMES[m.what as FileKind];
  const value = (v: number) => (kind ? formatBytes(v) : metricText(m.what, v));
  return { label: kind ? kind[0].toUpperCase() + kind.slice(1) : labelOf(m.what), text: `${m.actual === undefined ? "could not be measured" : value(m.actual)}, limit ${value(m.limit)}` };
}

const PHASE_NAMES: Record<string, string> = {
  server: "server",
  waiting: "waiting to start",
  downloading: "downloading",
  drawing: "drawing",
};

function metricText(metric: string, value?: number) {
  if (value === undefined) return "-";
  if (metric === "weight") return formatBytes(value);
  return metric === "cls" ? value.toFixed(3) : formatMs(value);
}

/**
 * Changes too small to mean anything: a few milliseconds or bytes between runs of the same page. Shown as "same" so
 * a red "+1 ms" doesn't look like a regression.
 */
export function isNoise(metric: string, change: number, before?: number) {
  const size = Math.abs(change);
  if (metric === "cls") return size < 0.001;
  if (metric === "weight") return size < 1024;
  return size < 20 || (before !== undefined && size < before * 0.01);
}

function changeText(metric: string, change: number) {
  if (metric === "cls") return (change > 0 ? "+" : "") + change.toFixed(3);
  return (change > 0 ? "+" : "-") + (metric === "weight" ? formatBytes(Math.abs(change)) : formatMs(Math.abs(change)));
}

/** The LCP time of the real (unthrottled) page load, from the breakdown's phases. */
function realLoadMs(lcp: NonNullable<Report["lcp"]>) {
  return lcp.phases.reduce((sum, p) => sum + p.ms, 0);
}

/**
 * Lighthouse's LCP breakdown is measured on the real page load, but the LCP metric (and the score) is simulated on a
 * slow phone and network. On a fast local server the real load can be 30 times quicker (365 ms vs 12.2 s on the slow
 * test site), and then the shares mostly show drawing even when the simulated time goes to downloading a big image.
 * True when the simulated LCP is more than 3 times the real one, so the longest phase is only a hint.
 */
export function sharesMayMislead(report: Report) {
  if (!report.lcp || report.metrics.lcp === undefined || report.throttled) return false;
  const real = realLoadMs(report.lcp);
  return real > 0 && report.metrics.lcp > real * 3;
}

/**
 * A warning when the runs of this report disagreed a lot on first paint or LCP (see unsteadyMetrics): the median can
 * then move by that much between two reports with nothing changed.
 */
export function unsteadyLines(report: Report): string[] {
  const cls = unsteadyCls(report);
  return [
    ...unsteadyTimeLines(report),
    ...(cls
      ? [
          `  The ${report.runs!.count} runs disagreed on layout shift: CLS ${cls.min.toFixed(3)} to ${cls.max.toFixed(3)}. Something moves the page around the`,
          `  time it first shows, and only counts when it comes after. Visitors get both, so fix the higher one.`,
        ]
      : []),
  ];
}

function unsteadyTimeLines(report: Report): string[] {
  const unsteady = unsteadyMetrics(report);
  if (!unsteady.length) return [];
  const what = unsteady.map((u) => `${u.metric === "fcp" ? "first paint" : "LCP"} ${formatMs(u.min)} to ${formatMs(u.max)}`).join(", ");
  const elements = report.runs?.lcpElements;
  if (elements && unsteady.some((u) => u.metric === "lcp")) {
    return [
      `  The ${report.runs!.count} runs disagreed: ${what}. The largest element was not the same in every run:`,
      ...elements.map((e) => `    ${shortSelector(e.element)}: ${e.runs} run${e.runs > 1 ? "s" : ""}, LCP ${rangeText(e.lcp)}`),
      ...(report.runs!.lcpUnnamed ? [`    not named by Lighthouse: ${report.runs!.lcpUnnamed} run${report.runs!.lcpUnnamed > 1 ? "s" : ""}`] : []),
      `  Make the slower one appear sooner: in the runs where it is the largest, it sets the LCP. Compare only`,
      `  with a report measured right before or after this one, with more runs (--runs 5).`,
    ];
  }
  return [
    `  The ${report.runs!.count} runs disagreed: ${what}. Lighthouse simulates a slow phone from the real load on`,
    `  this machine, so how busy the machine is can move it. Compare only with a report measured right before or`,
    `  after this one, with more runs (--runs 5).`,
  ];
}

/** The last two parts of a CSS selector ("article > div.post-entry"): enough to find the element. */
function shortSelector(selector: string) {
  return selector.split(" > ").slice(-2).join(" > ");
}

function rangeText([min, max]: [number, number]) {
  return max - min < 100 ? formatMs(min) : `${formatMs(min)} to ${formatMs(max)}`;
}

/** What the page weight counts that a visitor on 4G only downloads after scrolling (see lazyAhead in offscreen.ts). */
export function lazyAheadText(ahead: LazyAhead | undefined): string | undefined {
  if (!ahead) return undefined;
  const what = ahead.count > 1 ? `${ahead.count} lazy pictures` : "a lazy picture";
  return `The page weight counts ${formatBytes(ahead.bytes)} for ${what} far down the page. Lighthouse downloads ${ahead.count > 1 ? "them" : "it"}, a visitor on 4G only after scrolling.`;
}

export const NOW_IN_HTML_TEXT = "The server now sends what JavaScript drew before, so keep the change until you have measured both with --throttled.";

/** The command that shows a fix, with the page's framework when this folder doesn't show it. */
export function recipeCommand(recipe: string, report: Pick<Report, "frameworkFlag">): string {
  return `vitalsfix recipe ${recipe}${report.frameworkFlag ? ` --framework ${report.frameworkFlag}` : ""}`;
}

export const NO_SCORE_TEXT = "The page was still loading at Lighthouse's time limit, so there is no score, and the page weight counts only what had arrived.";

/** The score change of a comparison, or a dash when one of the reports has no score. */
export function scoreDiff(c: Pick<Comparison, "scoreBefore" | "scoreAfter" | "noScore">): number | undefined {
  return c.noScore ? undefined : c.scoreAfter - c.scoreBefore;
}

/** A score as text; "none" for a report without one. */
const scoreOr = (c: Comparison, when: "before" | "after") => (c.noScore?.includes(when) ? "none" : undefined);

export function printReport(report: Report) {
  const lines: string[] = [];
  lines.push("");
  const about = [report.device, report.throttled ? "throttled" : "", report.dark ? "dark mode" : "", report.blocked?.length ? `without ${report.blocked.join(", ")}` : "", report.framework ? `${report.framework}${report.frameworkFlag ? "" : " project"}` : ""].filter(Boolean).join(", ");
  lines.push(`${bold("vitalsfix")} ${dim(report.url)} ${dim(`(${about})`)}`);
  if (report.noScore) lines.push(`Score ${bold("none")}`, yellow(NO_SCORE_TEXT));
  else lines.push(`Score ${bold(scoreColor(report.score)(report.score))}${dim("/100")}`);
  if (report.devServer) lines.push(yellow(`This page comes from a ${report.devServer}. Dev servers are slow on purpose, so these numbers don't count:`), yellow(`build the site and measure the production server instead (vitalsfix init prints the command).`));
  if (report.missing?.length) {
    const { what, todo } = missingText(report.missing);
    lines.push(yellow(what), ...report.missing.slice(0, 3).map((f) => yellow(`  ${f.url} answered ${f.status}`)));
    if (report.missing.length > 3) lines.push(yellow(`  and ${report.missing.length - 3} more`));
    lines.push(yellow(todo));
  }
  lines.push("");
  for (const [key, label] of Object.entries(LABELS)) {
    lines.push(`  ${label.padEnd(20)} ${metricText(key, report.metrics[key as keyof typeof report.metrics])}`);
  }
  const kinds = weightText(report.files, formatBytes);
  if (kinds) lines.push(dim(`  ${"".padEnd(20)} ${kinds}`));
  const ahead = lazyAheadText(report.lazyAhead);
  if (ahead) lines.push(dim(`  ${ahead}`));
  for (const line of unsteadyLines(report)) lines.push(yellow(line));
  if (report.lcp) {
    const lcp = report.lcp;
    const top = lcp.phases.find((p) => p.phase === lcp.biggest)!;
    lines.push("");
    if (lcp.element) lines.push(`  LCP element          ${lcp.element}`);
    // a client-rendered element is "drawn late" because it waits for the app's JavaScript, not for CSS
    const redrawn = report.findings.some((f) => f.check === "hydration-mismatch" && f.problem.includes("draws the page again"));
    const recipe = (lcp.inHtml === false || redrawn) && lcp.biggest === "drawing" ? "client-rendering" : lcp.recipe;
    if (lcp.inHtml === false) {
      lines.push(yellow(`                       not in the HTML the server sends: JavaScript draws it, so it waits for the scripts`));
      if (mayLeaveOutScripts(report)) lines.push(yellow(`                       ${LEFT_OUT_NOTE}`));
      if (lcpIsSlow(report) && recipe !== "client-rendering") lines.push(dim(`                       put it in the HTML (prerender or server-render): ${recipeCommand("client-rendering", report)}`));
    }
    if (lcp.redrawn && lcp.inHtml !== false && lcpIsSlow(report)) {
      lines.push(yellow(`                       ${REDRAWN_NOTE}`));
      lines.push(dim(`                       visitors can read it from the first paint on: ${recipeCommand("client-rendering", report)}`));
    }
    lines.push(`  LCP time goes to     ${lcp.phases.map((p) => `${PHASE_NAMES[p.phase]} ${p.share}%`).join(", ")}`);
    const real = realLoadMs(lcp);
    // only point at a fix when LCP is slow: a fast page still has a longest phase, but nothing to fix there
    if (!lcpIsSlow(report)) lines.push(dim(`                       LCP is already good (under ${formatMs(GOOD_LCP)})`));
    else if (sharesMayMislead(report)) {
      lines.push(yellow(`                       these shares come from the real load on this machine (LCP ${formatMs(real)}), but the score's LCP`));
      lines.push(yellow(`                       (${formatMs(report.metrics.lcp)}) is simulated on a slow phone network, where waiting for and downloading files`));
      lines.push(yellow(`                       take far longer. The slow part there may be different: start with the biggest problems below.`));
      lines.push(dim(`                       on this machine mostly ${PHASE_NAMES[top.phase]} (${top.label}): ${recipeCommand(recipe, report)}`));
    } else lines.push(dim(`                       mostly ${PHASE_NAMES[top.phase]} (${top.label}): ${recipeCommand(recipe, report)}`));
  }
  lines.push("");
  if (!report.findings.length) {
    lines.push(green("Nothing slow found. This page is in good shape."));
  } else {
    lines.push(bold(`${report.findings.length} ${report.findings.length === 1 ? "thing" : "things"} to fix, biggest first`));
    report.findings.forEach((f, i) => {
      const fix = f.recipe ? dim(`  fix: ${recipeCommand(f.recipe, report)}`) : dim("  no recipe yet");
      lines.push(`${String(i + 1).padStart(3)}. ${f.problem}${f.detail ? dim(` (${f.detail})`) : ""}`);
      lines.push(`     ${fix}`);
      for (const line of shownLines(f)) lines.push(dim(`       - ${line}`));
    });
  }
  lines.push("");
  console.log(lines.join("\n"));
}

/**
 * The item lines printed under a finding: the first 3. A request chain longer than that shows its first file, how
 * many are left out, and its last two, since the end of a chain is what waits longest: on Fuwari it was the icons a
 * script fetches from Iconify's API, 4th in a chain of 4, which the first 3 lines left out.
 */
export function shownLines(finding: Pick<Finding, "check" | "items">): string[] {
  const all = itemLines(finding.items);
  if (finding.check !== "network-dependency-tree-insight" || all.length <= 3) return all.slice(0, 3);
  const skipped = all.length - 3;
  return [all[0], `... ${skipped} more file${skipped > 1 ? "s" : ""} in between`, ...all.slice(-2)];
}

/**
 * One line per item, with its size or time. Items that read the same (two loaders with the same selector, each with
 * the same animation) are shown once with a count, so the top 3 lines are 3 different things.
 */
export function itemLines(items: FindingItem[]): string[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const where = itemText(item);
    if (!where) continue;
    const size = item.wastedBytes ? ` ${formatBytes(item.wastedBytes)} wasted` : item.wastedMs ? ` ${formatMs(item.wastedMs)} lost` : item.bytes ? ` ${formatBytes(item.bytes)}` : item.ms ? ` ${formatMs(item.ms)}` : "";
    counts.set(where + size, (counts.get(where + size) ?? 0) + 1);
  }
  return [...counts].map(([line, n]) => (n > 1 ? `${line} (x${n})` : line));
}

/** Addresses that make a picture smaller on the way: Next.js, Vercel, Astro's server and Netlify name the real file in the query. */
const RESIZER = /\/(?:_next\/image|_vercel\/image|_image|\.netlify\/images)\/?$/;

/** The last part of a file's address, e.g. "hero.4f2a.png": enough to find it in the project. */
export function fileName(url: string) {
  try {
    const { pathname, searchParams } = new URL(url);
    const real = RESIZER.test(pathname) ? (searchParams.get("url") ?? searchParams.get("href")) : null;
    const path = real?.split(/[?#]/)[0] ?? pathname;
    return path.split("/").filter(Boolean).pop() ?? url;
  } catch {
    return url;
  }
}

/**
 * A file's address, short enough to read: Hugo and others put a fingerprint of up to 128 characters in the name, and a
 * chat or database service a session of 200 in the query. The JSON report has the whole address.
 */
export function shortUrl(url: string): string {
  const short = url.replace(/(?<![\da-f])[\da-f]{24,}(?![\da-f])/gi, (hash) => `${hash.slice(0, 8)}…`);
  const query = short.indexOf("?");
  // the query of a Google Fonts address names the fonts, which is the part to read
  if (query < 0 || short.length - query <= 70 || /^https:\/\/fonts\./.test(url)) return short;
  return `${short.slice(0, query + 40)}…`;
}

/** How to point at a finding's item: the element, with its file when several elements look alike. */
export function itemText(item: FindingItem) {
  if (item.note && item.element) return `${item.element}${item.url ? ` (${shortUrl(fileName(item.url))})` : ""}: ${item.note}${item.noSize ? " (no size on screen)" : ""}`;
  // a file with something to say about it, e.g. a blocking stylesheet from another server
  if (item.note && item.url) return `${shortUrl(item.url)} (${item.note})`;
  if (item.note) return item.note;
  if (item.element && item.url) return `${item.element} (${shortUrl(fileName(item.url))})`;
  return item.element ?? (item.url ? shortUrl(item.url) : "");
}

/** A check in plain words, as the audit names it ("Images are bigger than they need to be"), with its id. */
export function problemName(check: string) {
  const known = CHECKS[check];
  return known ? `${known.problem} ${dim(`(${check})`)}` : check;
}

/** What to do when a fix made the page show sooner and jump more (see uncoveredShift in findings.ts). */
export function uncoveredText(c: Comparison): string | undefined {
  const u = c.uncoveredShift;
  if (!u) return undefined;
  const label = u.faster === "speedIndex" ? "speed index" : u.faster === "lcp" ? "LCP" : "first paint";
  return (
    `The page shows much sooner (${label} ${formatMs(u.before)} to ${formatMs(u.after)}) but jumps more (CLS ${u.clsBefore.toFixed(3)} to ${u.clsAfter.toFixed(3)}). ` +
    `Movement counts only once it can be seen, so the change probably uncovered a jump that was there before. ` +
    `Don't undo it yet: fix the jump (vitalsfix recipe layout-shift), then compare with the first report again.`
  );
}

export function printComparison(c: Comparison) {
  const lines: string[] = [""];
  const diff = scoreDiff(c);
  const arrow = diff === undefined ? "" : diff > 0 ? green(`+${diff}`) : diff < 0 ? red(String(diff)) : dim("±0");
  lines.push(`Score ${scoreOr(c, "before") ?? scoreColor(c.scoreBefore)(c.scoreBefore)} -> ${bold(scoreOr(c, "after") ?? scoreColor(c.scoreAfter)(c.scoreAfter))} ${arrow}`.trimEnd());
  if (c.mismatches?.length) {
    lines.push(yellow("Careful, the change may not come from your fix:"));
    for (const m of c.mismatches) lines.push(yellow(`  - ${m}`));
  }
  lines.push("");
  for (const m of c.metrics) {
    if (m.before === undefined && m.after === undefined) continue;
    const change = m.change ?? 0;
    const better = change < 0;
    const text = m.change === undefined || isNoise(m.metric, change, m.before) ? dim("same") : (better ? green : red)(changeText(m.metric, change));
    lines.push(`  ${(LABELS[m.metric] ?? m.metric).padEnd(20)} ${metricText(m.metric, m.before).padStart(8)} -> ${metricText(m.metric, m.after).padStart(8)}  ${text}`);
  }
  const kinds = kindChangesText(c.files, formatBytes);
  if (kinds) lines.push(dim(`  ${"".padEnd(20)} ${kinds}`));
  const ahead = lazyAheadText(c.lazyAhead);
  if (ahead) lines.push(dim(`  ${ahead}`));
  if (c.fixed.length) lines.push("", green("Fixed:"), ...c.fixed.map((id) => green(`  - ${problemName(id)}`)));
  if (c.added.length) lines.push("", red("New problems:"), ...c.added.map((id) => red(`  - ${problemName(id)}`)));
  const uncovered = uncoveredText(c);
  if (uncovered) lines.push("", ...(c.regressed ? [red("Lower score than before.")] : []), yellow(uncovered), "");
  else if (c.regressed && c.nowInHtml) lines.push("", red("Lower score than before."), yellow(NOW_IN_HTML_TEXT), "");
  else lines.push("", c.noScore ? yellow("Can't say whether it got slower: a report has no score.") : c.regressed ? red("Slower than before. Undo the last change.") : green("No regression."), "");
  console.log(lines.join("\n"));
}

export function printBudget(misses: BudgetMiss[]) {
  if (!misses.length) return console.log(green("Within budget.") + "\n");
  const lines = [red(bold("Over budget:"))];
  for (const m of misses) {
    const { label, text } = missText(m);
    lines.push(red(`  ${label.padEnd(20)} ${text}`));
  }
  console.log(lines.join("\n") + "\n");
}

/** A table of every page audited together, then the problems several pages share (fix those once, in the layout). */
export function printPagesSummary(reports: Report[], slugs: string[], shared: SharedFinding[], slowest: number) {
  const lines: string[] = ["", bold(`${reports.length} page${reports.length === 1 ? "" : "s"}`), ""];
  const width = Math.max(4, ...slugs.map((s) => s.length));
  lines.push(dim(`  ${"Page".padEnd(width)}  Score  ${"LCP".padStart(7)}  ${"CLS".padStart(6)}  ${"TBT".padStart(7)}  ${"Weight".padStart(8)}  Problems`));
  reports.forEach((r, i) => {
    const score = r.noScore ? " none" : scoreColor(r.score)(String(r.score).padStart(5));
    const m = r.metrics;
    lines.push(`  ${slugs[i].padEnd(width)}  ${score}  ${metricText("lcp", m.lcp).padStart(7)}  ${metricText("cls", m.cls).padStart(6)}  ${metricText("tbt", m.tbt).padStart(7)}  ${metricText("weight", m.weight).padStart(8)}  ${r.findings.length}`);
  });
  if (shared.length) {
    lines.push("", bold("On several pages, so probably in the shared layout (one fix covers them all)"));
    for (const s of shared) {
      const fix = s.recipe ? dim(`  fix: ${recipeCommand(s.recipe, reports[0])}`) : "";
      lines.push(`  - ${s.problem} ${dim(`(${s.pages.length} of ${reports.length} pages)`)}${fix}`);
    }
  }
  if (reports[slowest].score < 90) lines.push("", `Slowest page: ${bold(slugs[slowest])} (${reports[slowest].url}). Start there${shared.length ? ", after the shared problems" : ""}.`);
  lines.push("");
  console.log(lines.join("\n"));
}

/** After comparing two folders page by page: one line per page, so a page that got slower stands out. */
export function printFoldersSummary(pages: (Comparison & { page: string })[], onlyBefore: string[], onlyAfter: string[]) {
  const lines: string[] = [bold(`${pages.length} page${pages.length === 1 ? "" : "s"} compared`)];
  const width = Math.max(...pages.map((p) => p.page.length));
  for (const p of pages) {
    const diff = scoreDiff(p);
    const arrow = diff === undefined ? "" : diff > 0 ? green(`+${diff}`) : diff < 0 ? red(String(diff)) : dim("±0");
    const verdict = p.regressed ? red("slower") : "";
    lines.push(`  ${p.page.padEnd(width)}  ${(scoreOr(p, "before") ?? String(p.scoreBefore)).padStart(3)} -> ${scoreOr(p, "after") ?? scoreColor(p.scoreAfter)(String(p.scoreAfter).padStart(3))} ${arrow} ${verdict}`.trimEnd());
  }
  if (onlyBefore.length) lines.push(dim(`  Only in the first folder: ${onlyBefore.join(", ")}`));
  if (onlyAfter.length) lines.push(dim(`  Only in the second folder: ${onlyAfter.join(", ")}`));
  const lower = pages.filter((p) => p.regressed);
  const slower = lower.filter((p) => !p.uncoveredShift && !p.nowInHtml).map((p) => p.page);
  const uncovered = lower.filter((p) => p.uncoveredShift).map((p) => p.page);
  lines.push("");
  const inHtml = lower.filter((p) => p.nowInHtml && !p.uncoveredShift).map((p) => p.page);
  if (inHtml.length) lines.push(yellow(`Lower score than before: ${inHtml.join(", ")}. ${NOW_IN_HTML_TEXT}`));
  if (slower.length) lines.push(red(`Slower than before: ${slower.join(", ")}. Undo the last change.`));
  if (uncovered.length) lines.push(yellow(`Shows sooner but jumps more: ${uncovered.join(", ")}. Fix the jump before you undo anything (vitalsfix recipe layout-shift).`));
  if (!lower.length) lines.push(green("No page got slower."));
  lines.push("");
  console.log(lines.join("\n"));
}
