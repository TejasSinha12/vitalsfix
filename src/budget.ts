import type { Metrics, Report } from "./findings.js";

/** Limits a page must stay within: a minimum score and maximum metric values (ms, CLS unitless). */
export interface Budget {
  score?: number;
  metrics: Partial<Record<keyof Metrics, number>>;
}

export interface BudgetMiss {
  /** "score" or a metric key such as "lcp". */
  what: string;
  limit: number;
  actual: number;
}

const NAMES: Record<string, keyof Metrics> = {
  fcp: "fcp",
  lcp: "lcp",
  tbt: "tbt",
  cls: "cls",
  si: "speedIndex",
  speedindex: "speedIndex",
};

/**
 * Read a budget like "90" (minimum score) or "score=90,lcp=2500,cls=0.1,tbt=200". Times are in milliseconds, and
 * may be written with a unit: "lcp=2.5s" or "tbt=200ms".
 */
export function parseBudget(text: string): Budget {
  const budget: Budget = { metrics: {} };
  for (const part of text.split(",").map((p) => p.trim()).filter(Boolean)) {
    const [rawKey, rawValue] = part.includes("=") ? part.split("=", 2) : ["score", part];
    const key = rawKey.trim().toLowerCase();
    const value = parseValue(rawValue.trim(), key);
    if (key === "score") {
      if (value < 0 || value > 100) throw new Error(`The score budget must be 0 to 100, not ${rawValue}`);
      budget.score = value;
    } else if (NAMES[key]) {
      budget.metrics[NAMES[key]] = value;
    } else {
      throw new Error(`Unknown budget "${rawKey}". Use score, lcp, fcp, tbt, cls or si, e.g. --budget score=90,lcp=2500`);
    }
  }
  if (budget.score === undefined && !Object.keys(budget.metrics).length) throw new Error("The budget is empty. Try --budget 90");
  return budget;
}

function parseValue(raw: string, key: string): number {
  const match = /^(\d+(?:\.\d+)?)\s*(ms|s)?$/i.exec(raw);
  if (!match) throw new Error(`"${raw}" is not a number in the budget for ${key}`);
  const n = Number(match[1]);
  return match[2]?.toLowerCase() === "s" ? n * 1000 : n;
}

/** Everything in the report that is over budget; an empty list means the page is within budget. */
export function checkBudget(report: Report, budget: Budget): BudgetMiss[] {
  const misses: BudgetMiss[] = [];
  if (budget.score !== undefined && report.score < budget.score) misses.push({ what: "score", limit: budget.score, actual: report.score });
  for (const [key, limit] of Object.entries(budget.metrics) as [keyof Metrics, number][]) {
    const actual = report.metrics[key];
    if (actual !== undefined && actual > limit) misses.push({ what: key, limit, actual });
  }
  return misses;
}
