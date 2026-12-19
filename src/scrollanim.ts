import { onlyCheapAnimations, type Finding, type Report } from "./findings.js";

/**
 * Scroll-driven animations (`animation-timeline: scroll()` or `view()`) follow the scroll position instead of the
 * clock: they redraw only while their element scrolls, and sit still the rest of the time. Chrome still reports them
 * as not composited when they animate a CSS variable or a mask. Hugo's Stack theme fades the edges of its horizontal
 * article list this way (two `@property` lengths in a mask-image), which the audit showed on every list page as
 * "Animations make the browser redraw the page on every frame".
 */

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** The names of the @keyframes animations in the CSS that run on a scroll or view timeline. */
export function scrollDrivenAnimations(css: string): Set<string> {
  const text = stripComments(css);
  const keyframes = new Set([...text.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)/gi)].map((m) => m[1]));
  // declarations per selector, since the timeline and the animation may be set in different rules
  const bySelector = new Map<string, string>();
  for (const m of text.replace(/@(?:-webkit-)?keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, "").matchAll(/([^{}@;]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim();
    bySelector.set(selector, (bySelector.get(selector) ?? "") + ";" + m[2]);
  }
  const out = new Set<string>();
  for (const decls of bySelector.values()) {
    const timeline = /(?:^|;)\s*animation-timeline\s*:\s*([^;]+)/i.exec(decls)?.[1]?.trim();
    if (!timeline || /^(auto|none|initial|inherit|unset)$/i.test(timeline)) continue;
    for (const d of decls.matchAll(/(?:^|;)\s*animation(?:-name)?\s*:\s*([^;]+)/gi)) {
      for (const word of d[1].split(/[\s,]+/)) if (keyframes.has(word)) out.add(word);
    }
  }
  return out;
}

/**
 * Mark the animations finding's rows whose animations all run on a scroll timeline. When every row is scroll-driven
 * (or only a cheap color/visibility change, see onlyCheapAnimations), the finding goes to the end of the list.
 */
export function markScrollDriven(report: Report, names: Set<string>): void {
  const finding: Finding | undefined = report.findings.find((f) => f.check === "non-composited-animations");
  if (!finding || !names.size) return;
  let all = true;
  for (const item of finding.items) {
    const animations = (item.note ?? "").split("; ").filter(Boolean).map((reason) => /^([^:]+): /.exec(reason)?.[1]);
    const scrolled = animations.length > 0 && animations.every((name) => name !== undefined && names.has(name));
    if (scrolled) item.note = `scroll-driven (animation-timeline): redraws only while the element scrolls; ${item.note}`;
    else if (!onlyCheapAnimations([item])) all = false;
  }
  if (!all) return;
  finding.detail = "scroll-driven or only color/visibility changes: cheap, fix last";
  finding.impact = 10;
  report.findings.sort((a, b) => b.impact - a.impact);
}
