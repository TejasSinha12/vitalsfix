import { describe, expect, it } from "vitest";
import type { Report } from "../src/findings.js";
import { markScrollDriven, scrollDrivenAnimations } from "../src/scrollanim.js";

// Hugo Stack 4.0.4's built CSS, as served: the horizontal article list fades its edges with two @property lengths
// animated on a scroll timeline; the other animations run on the clock
const STACK_CSS = `@keyframes scale-up{from{transform:scale(.9)}to{transform:scale(1)}}
.article-details{padding:var(--spacing-lg)}@supports(animation-timeline:scroll(self inline)){.subsection-list{animation:subsection-left-fade linear both,subsection-right-fade linear both;animation-timeline:scroll(self inline);animation-range:1px 24px,0% 100%;animation-timing-function:ease-out,linear}}
@keyframes subsection-left-fade{from{--left-edge-fade-size:0px}to{--left-edge-fade-size:var(--edge-fade-size)}}
@keyframes subsection-right-fade{0%,92%{--right-edge-fade-size:var(--edge-fade-size)}100%{--right-edge-fade-size:0px}}
.mermaid-loading{animation:mermaid-spinner 1s linear infinite}@keyframes mermaid-spinner{to{transform:rotate(360deg)}}`;

// the audit's row on Stack's image-gallery page, as vitalsfix wrote it
const STACK_NOTE = "subsection-left-fade: Custom CSS properties cannot be animated on the compositor: --left-edge-fade-size; "
  + "subsection-right-fade: Custom CSS properties cannot be animated on the compositor: --right-edge-fade-size";

function report(notes: string[]): Report {
  return {
    url: "http://127.0.0.1:8080/", measuredAt: "", device: "mobile", score: 97, metrics: {},
    findings: [
      { check: "non-composited-animations", recipe: "animations", problem: "Animations", savings: {}, impact: 200,
        items: notes.map((note) => ({ element: "div.container > main.main > aside > div.subsection-list", note })) },
      { check: "cache-insight", recipe: "caching", problem: "Caching", savings: {}, impact: 50, items: [] },
    ],
  };
}

describe("scroll-driven animations", () => {
  it("finds the keyframes that run on a scroll timeline, inside @supports too", () => {
    expect([...scrollDrivenAnimations(STACK_CSS)].sort()).toEqual(["subsection-left-fade", "subsection-right-fade"]);
  });

  it("joins a timeline and an animation set in two rules for the same selector", () => {
    const css = ".bar{animation-name:grow}.bar{animation-timeline:view()}@keyframes grow{to{width:100%}}";
    expect([...scrollDrivenAnimations(css)]).toEqual(["grow"]);
  });

  it("ignores animation-timeline: auto and names that are not keyframes", () => {
    expect(scrollDrivenAnimations(".a{animation:spin 1s linear;animation-timeline:auto}@keyframes spin{}").size).toBe(0);
    expect(scrollDrivenAnimations(".a{animation:linear both;animation-timeline:scroll()}").size).toBe(0);
  });

  it("moves the finding last when every animation is scroll-driven, as on Stack", () => {
    const r = report([STACK_NOTE]);
    markScrollDriven(r, scrollDrivenAnimations(STACK_CSS));
    expect(r.findings.map((f) => f.check)).toEqual(["cache-insight", "non-composited-animations"]);
    expect(r.findings[1].detail).toContain("cheap, fix last");
    expect(r.findings[1].items[0].note).toMatch(/^scroll-driven \(animation-timeline\): redraws only while the element scrolls; subsection-left-fade/);
  });

  it("keeps the finding where it was when another animation runs on the clock", () => {
    const r = report([STACK_NOTE, "pulse: Unsupported CSS Property: height"]);
    markScrollDriven(r, scrollDrivenAnimations(STACK_CSS));
    expect(r.findings[0].check).toBe("non-composited-animations");
    expect(r.findings[0].impact).toBe(200);
    expect(r.findings[0].items[0].note).toMatch(/^scroll-driven/);
    expect(r.findings[0].items[1].note).toBe("pulse: Unsupported CSS Property: height");
  });

  it("counts a cheap color transition next to a scroll-driven animation as cheap", () => {
    const r = report([STACK_NOTE, "color: Unsupported CSS Property: color"]);
    markScrollDriven(r, scrollDrivenAnimations(STACK_CSS));
    expect(r.findings[1].impact).toBe(10);
  });
});
