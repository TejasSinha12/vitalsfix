import { describe, expect, it } from "vitest";
import type { Report } from "../src/findings.js";
import { addShiftCauses, findShiftCauses, needsTrace, shiftCauses, type ShiftTrace } from "../src/shifts.js";

// HTML5 UP's Dimension with its text shown from the start: main.js hides #main at 880 ms, and the header, on screen
// since 604 ms, jumps in the next frame; a web font moves it 11 px more later (times and sizes from a real load)
const trace: ShiftTrace = {
  shifts: [
    { t: 1249, value: 0.105, element: "header#header", dy: 11 },
    { t: 882, value: 0.757, element: "header#header", dy: 91 },
  ],
  changes: [{ t: 880, what: "class", element: "body", classes: "+is-ready" }, { t: 880, what: "hid", element: "div#main" }],
  fonts: [1240],
  load: 1628,
};

const report = (cls: number): Report => ({
  url: "http://127.0.0.1/", measuredAt: "", device: "mobile", lighthouseVersion: "13.6.0", score: 76, metrics: { cls },
  findings: [{
    check: "cls-culprits-insight", recipe: "fonts", problem: "Text jumps when the web fonts arrive, because the fallback font has other sizes", savings: {}, impact: 400,
    items: [{ note: "No @font-face in the page's CSS sets size-adjust" }, { note: "Web font: /fa.woff2", element: "header#header" }],
  }],
});

describe("shiftCauses", () => {
  it("names the element a script hid right before the page moved, and leaves the font's shift to Lighthouse", () => {
    expect(shiftCauses(trace)).toEqual([
      { value: 0.757, script: true, text: "header#header moved 91 px down (CLS 0.76) right after a script hid div#main" },
    ]);
  });

  it("does not blame a change made long before the shift, or after it", () => {
    expect(shiftCauses({ ...trace, changes: [{ t: 700, what: "hid", element: "div#main" }, { t: 950, what: "added", element: "div.bar" }] })).toEqual([]);
  });

  it("does not blame a class change when a web font arrived in the same moment", () => {
    const changes: ShiftTrace["changes"] = [{ t: 880, what: "class", element: "body", classes: "-is-loading" }];
    expect(shiftCauses({ ...trace, changes, fonts: [870] })).toEqual([]);
    expect(shiftCauses({ ...trace, changes })[0].text).toContain("right after a script changed the classes of body (-is-loading)");
  });

  it("does not blame what was added below the element that moved, and prefers what is as tall as the jump", () => {
    const shifts: ShiftTrace["shifts"] = [{ t: 900, value: 0.089, element: "h1", dy: 162, from: 80 }];
    const changes: ShiftTrace["changes"] = [
      { t: 890, what: "added", element: "nav.crumbs", top: 60, height: 160 },
      { t: 892, what: "added", element: "span.badge", top: 62, height: 18 },
      { t: 895, what: "added", element: "div.tab-panel", top: 2400, height: 300 },
    ];
    expect(shiftCauses({ shifts, changes, fonts: [] })[0].text).toBe("h1 moved 162 px down (CLS 0.09) right after a script added nav.crumbs");
    expect(shiftCauses({ shifts, changes: [changes[2]], fonts: [] })).toEqual([]);
  });

  it("ignores small shifts", () => {
    expect(shiftCauses({ ...trace, shifts: [{ t: 882, value: 0.02, element: "p", dy: 3 }] })).toEqual([]);
  });
});

describe("findShiftCauses", () => {
  it("loads the page a second time with the scripts held back only when the first load explains nothing", async () => {
    const loads: (boolean | undefined)[] = [];
    const fake = (first: ShiftTrace) => async (_: string, options: { holdScripts?: boolean } = {}) => {
      loads.push(options.holdScripts);
      return options.holdScripts ? trace : first;
    };
    expect(await findShiftCauses("http://x", {}, fake({ shifts: [], changes: [], fonts: [] }))).toHaveLength(1);
    expect(loads).toEqual([undefined, true]);
    loads.length = 0;
    await findShiftCauses("http://x", {}, fake(trace));
    expect(loads).toEqual([undefined]);
  });
});

describe("addShiftCauses", () => {
  it("moves the finding from the fonts recipe to layout-shift when a script made most of the shift", () => {
    const r = report(0.824);
    addShiftCauses(r, shiftCauses(trace));
    expect(r.findings[0].recipe).toBe("layout-shift");
    expect(r.findings[0].problem).toBe("A script moves the page after it has been drawn");
    expect(r.findings[0].items.map((i) => i.note)).toEqual([
      "header#header moved 91 px down (CLS 0.76) right after a script hid div#main",
      "Web font: /fa.woff2",
    ]);
  });

  it("keeps the fonts recipe when the script's part is small, and changes nothing with no cause", () => {
    const r = report(0.6);
    addShiftCauses(r, [{ value: 0.1, script: true, text: "p moved" }]);
    expect(r.findings[0].recipe).toBe("fonts");
    expect(r.findings[0].items[0].note).toBe("p moved");
    const same = report(0.6);
    addShiftCauses(same, []);
    expect(same).toEqual(report(0.6));
  });
});

describe("needsTrace", () => {
  it("loads the page again only when it jumps for a reason Lighthouse can't see", () => {
    expect(needsTrace(report(0.82))).toBe(true);
    expect(needsTrace(report(0.05))).toBe(false);
    expect(needsTrace({ ...report(0.82), findings: [] })).toBe(false);
    const images = report(0.3);
    images.findings[0].items = [{ element: "p", note: "Unsized image element: img.hero" }];
    expect(needsTrace(images)).toBe(false);
    images.findings[0].items.push({ element: "p" });
    expect(needsTrace(images)).toBe(true);
  });
});
