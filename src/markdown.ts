import type { BudgetMiss } from "./budget.js";
import { CHECKS, type Comparison, type Report, LEFT_OUT_NOTE, mayLeaveOutScripts } from "./findings.js";
import { lookLines, looksDifferent, type ScreenDiff } from "./look.js";
import { missingText } from "./missing.js";
import type { SharedFinding } from "./pages.js";
import { kindChangesText, weightText } from "./weight.js";
import { NO_SCORE_TEXT, NOW_IN_HTML_TEXT, scoreDiff, recipeCommand, formatBytes, formatMs, isNoise, lazyAheadText, uncoveredText, unsteadyLines } from "./report.js";

/**
 * The audit and compare results as GitHub-flavoured Markdown, for a pull request comment or a GitHub Actions job
 * summary ($GITHUB_STEP_SUMMARY). Same facts as the terminal output, without colours.
 */

const METRICS: [key: keyof Report["metrics"], label: string][] = [
  ["lcp", "LCP"],
  ["fcp", "First paint"],
  ["tbt", "Blocking time"],
  ["cls", "CLS"],
  ["weight", "Page weight"],
];

function metricLabel(metric: string) {
  return METRICS.find(([key]) => key === metric)?.[1] ?? (metric === "speedIndex" ? "Speed index" : metric);
}

function value(metric: string, v?: number) {
  if (v === undefined) return "-";
  if (metric === "weight") return formatBytes(v);
  return metric === "cls" ? v.toFixed(3) : formatMs(v);
}

/** A cell can't hold "|" or a line break, and text from the page (selectors, file names) can contain both. */
function cell(text: string) {
  return text.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
}

function scoreBadge(score: number) {
  return `${score >= 90 ? "🟢" : score >= 50 ? "🟠" : "🔴"} ${score}`;
}

/** The scores before and after, "none" for a report without one. */
function scoreCells(c: Comparison): [string, string] {
  return [c.noScore?.includes("before") ? "none" : String(c.scoreBefore), c.noScore?.includes("after") ? "none" : scoreBadge(c.scoreAfter)];
}

function diffCell(c: Comparison): string {
  const diff = scoreDiff(c);
  return diff === undefined ? "-" : `${diff > 0 ? "+" : diff < 0 ? "" : "±"}${diff}`;
}

function budgetLines(misses: BudgetMiss[] | undefined): string[] {
  if (!misses) return [];
  if (!misses.length) return ["✅ Within budget.", ""];
  const lines = ["❌ **Over budget:**", ""];
  for (const m of misses) {
    lines.push(m.what === "score" ? `- Score ${m.actual || "none"}, needs at least ${m.limit}` : `- ${metricLabel(m.what)} ${value(m.what, m.actual)}, limit ${value(m.what, m.limit)}`);
  }
  return [...lines, ""];
}

export function reportMarkdown(report: Report, misses?: BudgetMiss[]): string {
  const about = [report.device, report.throttled && "throttled", report.dark && "dark mode", report.framework].filter(Boolean).join(", ");
  const lines = [`### vitalsfix: ${report.url}`, "", `**Score ${report.noScore ? "none" : `${scoreBadge(report.score)}/100`}** (${about})`, ""];
  if (report.noScore) lines.push(`⚠️ ${NO_SCORE_TEXT}`, "");
  if (report.devServer) lines.push(`⚠️ Measured on a ${report.devServer}: these numbers don't count. Measure a production build.`, "");
  if (report.missing?.length) {
    const { what, todo } = missingText(report.missing);
    lines.push(`⚠️ ${what} \`${report.missing[0].url}\` answered ${report.missing[0].status}${report.missing.length > 1 ? `, and ${report.missing.length - 1} more` : ""}. ${todo}`, "");
  }
  lines.push(`| ${METRICS.map(([, l]) => l).join(" | ")} |`, `|${METRICS.map(() => "---").join("|")}|`);
  lines.push(`| ${METRICS.map(([k]) => value(k, report.metrics[k])).join(" | ")} |`, "");
  const kinds = weightText(report.files, formatBytes);
  if (kinds) lines.push(`Page weight: ${kinds}`, "");
  const ahead = lazyAheadText(report.lazyAhead);
  if (ahead) lines.push(ahead, "");
  if (mayLeaveOutScripts(report)) lines.push(`⚠️ JavaScript draws this page. ${LEFT_OUT_NOTE}.`, "");
  const unsteady = unsteadyLines(report);
  if (unsteady.length) lines.push(`⚠️ ${unsteady.map((l) => l.trim()).join(" ")}`, "");
  lines.push(...budgetLines(misses));
  if (!report.findings.length) {
    lines.push("Nothing slow found.", "");
    return lines.join("\n");
  }
  lines.push(`<details><summary>${report.findings.length} ${report.findings.length === 1 ? "thing" : "things"} to fix, biggest first</summary>`, "");
  lines.push("| # | Problem | Fix |", "|---|---|---|");
  report.findings.forEach((f, i) => {
    const fix = f.recipe ? `\`${recipeCommand(f.recipe, report)}\`` : "no recipe yet";
    lines.push(`| ${i + 1} | ${cell(f.problem)}${f.detail ? ` (${cell(f.detail)})` : ""} | ${fix} |`);
  });
  lines.push("", "</details>", "");
  return lines.join("\n");
}

/** Several pages: a table of all of them, the problems they share, then each page folded away. */
export function pagesMarkdown(reports: Report[], slugs: string[], shared: SharedFinding[], misses?: BudgetMiss[][]): string {
  const lines = [`### vitalsfix: ${reports.length} page${reports.length === 1 ? "" : "s"}`, ""];
  lines.push(`| Page | Score | ${METRICS.map(([, l]) => l).join(" | ")} | Problems |${misses ? " Budget |" : ""}`);
  lines.push(`|---|---|${METRICS.map(() => "---").join("|")}|---|${misses ? "---|" : ""}`);
  reports.forEach((r, i) => {
    const budget = misses ? ` ${misses[i].length ? "❌" : "✅"} |` : "";
    lines.push(`| ${cell(slugs[i])} | ${r.noScore ? "none" : scoreBadge(r.score)} | ${METRICS.map(([k]) => value(k, r.metrics[k])).join(" | ")} | ${r.findings.length} |${budget}`);
  });
  lines.push("");
  if (shared.length) {
    lines.push("**On several pages, so probably in the shared layout (one fix covers them all):**", "");
    for (const s of shared) lines.push(`- ${s.problem} (${s.pages.length} of ${reports.length} pages)${s.recipe ? `: \`${recipeCommand(s.recipe, reports[0])}\`` : ""}`);
    lines.push("");
  }
  reports.forEach((r, i) => lines.push(reportMarkdown(r, misses?.[i]).replace(/^### vitalsfix: /, "#### ")));
  return lines.join("\n");
}

function changeCell(metric: string, change: number | undefined, before?: number) {
  if (change === undefined || isNoise(metric, change, before)) return "same";
  const text = metric === "cls" ? (change > 0 ? "+" : "") + change.toFixed(3) : (change > 0 ? "+" : "-") + value(metric, Math.abs(change));
  return `${change < 0 ? "✅" : "❌"} ${text}`;
}

function problem(check: string) {
  return CHECKS[check]?.problem ?? check;
}

export function comparisonMarkdown(c: Comparison, title = "vitalsfix: before and after"): string {
  const lines = [`### ${title}`, "", `**Score ${scoreCells(c).join(" → ")}**${c.noScore ? "" : ` (${diffCell(c)})`}`, ""];
  if (c.mismatches?.length) {
    lines.push("⚠️ Careful, the change may not come from the fix:", "", ...c.mismatches.map((m) => `- ${m}`), "");
  }
  lines.push("| Metric | Before | After | Change |", "|---|---|---|---|");
  for (const m of c.metrics) {
    if (m.before === undefined && m.after === undefined) continue;
    const label = metricLabel(m.metric);
    lines.push(`| ${label} | ${value(m.metric, m.before)} | ${value(m.metric, m.after)} | ${changeCell(m.metric, m.change, m.before)} |`);
  }
  lines.push("");
  const kinds = kindChangesText(c.files, formatBytes);
  if (kinds) lines.push(`Page weight: ${kinds}`, "");
  const ahead = lazyAheadText(c.lazyAhead);
  if (ahead) lines.push(ahead, "");
  if (c.fixed.length) lines.push("**Fixed:**", "", ...c.fixed.map((id) => `- ${problem(id)}`), "");
  if (c.added.length) lines.push("**New problems:**", "", ...c.added.map((id) => `- ${problem(id)}`), "");
  const uncovered = uncoveredText(c);
  if (uncovered) lines.push(`⚠️ ${c.regressed ? "**Lower score than before.** " : ""}${uncovered}`, "");
  else if (c.regressed && c.nowInHtml) lines.push(`⚠️ **Lower score than before.** ${NOW_IN_HTML_TEXT}`, "");
  else if (c.noScore) lines.push("⚠️ Can't say whether it got slower: a report has no score.", "");
  else lines.push(c.regressed ? "❌ **Slower than before.**" : "✅ No regression.", "");
  return lines.join("\n");
}

/** Two folders compared page by page: one summary table, then each page's details. */
export function foldersMarkdown(pages: (Comparison & { page: string })[], onlyBefore: string[], onlyAfter: string[]): string {
  const lines = [`### vitalsfix: ${pages.length} page${pages.length === 1 ? "" : "s"} compared`, "", "| Page | Before | After | Change | |", "|---|---|---|---|---|"];
  for (const p of pages) {
    lines.push(`| ${cell(p.page)} | ${scoreCells(p).join(" | ")} | ${diffCell(p)} | ${p.noScore ? "⚠️ no score" : p.uncoveredShift ? "⚠️ sooner, but jumps more" : p.regressed && p.nowInHtml ? "⚠️ measure with --throttled" : p.regressed ? "❌ slower" : "✅"} |`);
  }
  lines.push("");
  if (onlyBefore.length) lines.push(`Only before: ${onlyBefore.join(", ")}`, "");
  if (onlyAfter.length) lines.push(`Only after: ${onlyAfter.join(", ")}`, "");
  for (const p of pages) lines.push(comparisonMarkdown(p, p.page).replace(/^### /, "#### "));
  return lines.join("\n");
}

/** Whether pages still look the same, for a pull request: one line when they do, the changes per page when not. */
export function lookMarkdown(pages: { page: string; diffs: ScreenDiff[] }[], missing: string[] = []): string {
  const different = pages.filter((p) => p.diffs.some(looksDifferent));
  const lines = ["### vitalsfix: does it still look the same?", ""];
  if (different.length) lines.push(`⚠️ **${different.length} of ${pages.length} page${pages.length === 1 ? "" : "s"} look${different.length === 1 ? "s" : ""} different.**`, "");
  else lines.push(`✅ ${pages.length === 1 ? "Every" : `${pages.length} pages: every`} text and picture has the same place, size and color.`, "");
  for (const p of different) {
    lines.push(`#### ${p.page}`, "");
    // a list, with text from the page as code so its stars and brackets are not read as Markdown
    for (const l of lookLines(p.diffs)) lines.push(l.startsWith("  ") ? `  - ${code(l.trim())}` : `- ${l}`);
    lines.push("");
  }
  if (missing.length) lines.push(`⚠️ Not compared: ${missing.join(", ")}`, "");
  return lines.join("\n");
}

/** "moved: ..." with everything after the first colon as code. */
function code(line: string) {
  const at = line.indexOf(": ");
  return `${line.slice(0, at)}: \`${line.slice(at + 2).replace(/`/g, "'")}\``;
}
