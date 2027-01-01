import type { Metrics, Report } from "./findings.js";
import type { FileKind } from "./weight.js";

/** Limits a page must stay within: a minimum score and maximum metric values (ms, CLS unitless). */
export interface Budget {
  score?: number;
  metrics: Partial<Record<keyof Metrics, number>>;
  /** The most bytes of one kind of file, as downloaded. */
  files?: Partial<Record<FileKind, number>>;
  /** The most files the page may download. */
  requests?: number;
}

export interface BudgetMiss {
  /** "score", "requests", a metric key such as "lcp" or a kind of file such as "js". */
  what: string;
  limit: number;
  /** Missing when Lighthouse could not measure it: a page that never painted has no LCP. */
  actual?: number;
}

const NAMES: Record<string, keyof Metrics> = {
  fcp: "fcp",
  lcp: "lcp",
  tbt: "tbt",
  cls: "cls",
  si: "speedIndex",
  speedindex: "speedIndex",
  weight: "weight",
};

/** Kinds of files a limit can be set for, by every name people use for them. */
const FILES: Record<string, FileKind> = {
  html: "html",
  css: "css",
  styles: "css",
  js: "js",
  javascript: "js",
  scripts: "js",
  images: "images",
  pictures: "images",
  fonts: "fonts",
  media: "media",
  video: "media",
};

/**
 * Read a budget like "90" (minimum score) or "score=90,lcp=2500,cls=0.1,tbt=200,weight=1.5mb". Times are in
 * milliseconds and may be written with a unit ("lcp=2.5s", "tbt=200ms"); weight is in bytes or "kb" / "mb", and so are
 * limits for one kind of file ("js=300kb,images=1mb"). "requests=50" is a number of files.
 */
export function parseBudget(text: string): Budget {
  const budget: Budget = { metrics: {} };
  for (const part of text.split(",").map((p) => p.trim()).filter(Boolean)) {
    const at = part.indexOf("=");
    const [rawKey, rawValue] = at === -1 ? ["score", part] : [part.slice(0, at), part.slice(at + 1)];
    const key = rawKey.trim().toLowerCase();
    const value = parseValue(rawValue.trim(), key);
    if (key === "score") {
      if (value < 0 || value > 100) throw new Error(`The score budget must be 0 to 100, not ${rawValue}`);
      budget.score = value;
    } else if (Object.hasOwn(NAMES, key)) {
      budget.metrics[NAMES[key]] = value;
    } else if (Object.hasOwn(FILES, key)) {
      budget.files = { ...budget.files, [FILES[key]]: value };
    } else if (key === "requests") {
      budget.requests = value;
    } else {
      throw new Error(`Unknown budget "${rawKey}". Use score, lcp, fcp, tbt, cls, si, weight, js, css, images, fonts, media, html or requests, e.g. --budget score=90,lcp=2500`);
    }
  }
  if (budget.score === undefined && !Object.keys(budget.metrics).length && !budget.files && budget.requests === undefined) throw new Error("The budget is empty. Try --budget 90");
  return budget;
}

function parseValue(raw: string, key: string): number {
  const units: Record<string, number> = key === "weight" || Object.hasOwn(FILES, key) ? { "": 1, b: 1, kb: 1024, mb: 1024 * 1024 } : key === "score" || key === "cls" || key === "requests" ? { "": 1 } : { "": 1, ms: 1, s: 1000 };
  const match = /^(\d+(?:\.\d+)?)\s*([a-z]*)$/i.exec(raw);
  const unit = match?.[2].toLowerCase() ?? "";
  if (!match || !(unit in units)) throw new Error(`"${raw}" is not a number in the budget for ${key}`);
  return Math.round(Number(match[1]) * units[unit] * 1000) / 1000;
}

/** Everything in the report that is over budget; an empty list means the page is within budget. */
export function checkBudget(report: Report, budget: Budget): BudgetMiss[] {
  const misses: BudgetMiss[] = [];
  if (budget.score !== undefined && report.score < budget.score) misses.push({ what: "score", limit: budget.score, actual: report.score });
  for (const [key, limit] of Object.entries(budget.metrics) as [keyof Metrics, number][]) {
    const actual = report.metrics[key];
    // a limit nobody could check is not kept: "Within budget" for a page that never painted is the worst answer
    if (actual === undefined || actual > limit) misses.push({ what: key, limit, actual });
  }
  for (const [kind, limit] of Object.entries(budget.files ?? {}) as [FileKind, number][]) {
    const actual = report.files?.[kind]?.bytes ?? 0;
    if (actual > limit) misses.push({ what: kind, limit, actual });
  }
  const requests = Object.values(report.files ?? {}).reduce((sum, k) => sum + k.files, 0);
  if (budget.requests !== undefined && requests > budget.requests) misses.push({ what: "requests", limit: budget.requests, actual: requests });
  return misses;
}
