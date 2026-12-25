import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compare, toReport, type Report } from "../src/findings.js";
import type { LighthouseResult } from "../src/lighthouse.js";
import { comparisonMarkdown, foldersMarkdown, lookMarkdown, pagesMarkdown, reportMarkdown } from "../src/markdown.js";
import { compareLooks, type Look } from "../src/look.js";
import { sharedFindings } from "../src/pages.js";

const lhr = JSON.parse(readFileSync(new URL("./fixtures/slow-site.lhr.json", import.meta.url), "utf8")) as LighthouseResult;
const slow = toReport(lhr);
const fast: Report = { ...slow, score: 96, metrics: { ...slow.metrics, lcp: 1800, weight: 300 * 1024 }, findings: slow.findings.slice(0, 1) };

describe("reportMarkdown", () => {
  it("gives the score, the metrics as a table and the problems with their recipes", () => {
    const md = reportMarkdown(slow);
    expect(md).toContain(`### vitalsfix: ${slow.url}`);
    expect(md).toMatch(/\*\*Score 🟠 \d+\/100\*\* \(mobile\)/);
    expect(md).toMatch(/\| LCP \| First paint \| Blocking time \| CLS \| Page weight \|\n\|---\|---\|---\|---\|---\|\n\| [\d.]+ s \|/);
    expect(md).toContain("| 1 | ");
    expect(md).toContain("`vitalsfix recipe images`");
    expect(md).not.toMatch(/\x1b\[/);
  });

  it("warns about a dev server", () => {
    expect(reportMarkdown({ ...fast, devServer: "Vite dev server (npm run dev)" })).toContain("⚠️ Measured on a Vite dev server (npm run dev)");
  });

  it("says whether the page is within budget", () => {
    expect(reportMarkdown(fast, [])).toContain("✅ Within budget.");
    const over = reportMarkdown(slow, [{ what: "score", limit: 90, actual: 52 }, { what: "lcp", limit: 2500, actual: 12200 }]);
    expect(over).toContain("❌ **Over budget:**\n\n- Score 52, needs at least 90\n- LCP 12.2 s, limit 2.5 s");
  });

  it("keeps a | in a problem from breaking the table", () => {
    const odd: Report = { ...fast, findings: [{ check: "x", recipe: null, problem: "a | b", savings: {}, impact: 1, items: [] }] };
    expect(reportMarkdown(odd)).toContain("| 1 | a \\| b | no recipe yet |");
  });
});

describe("pagesMarkdown", () => {
  it("lists every page, the shared problems, and each page's own details", () => {
    const reports = [slow, fast];
    const md = pagesMarkdown(reports, ["home", "blog"], sharedFindings(reports, ["home", "blog"]), [[{ what: "score", limit: 90, actual: slow.score }], []]);
    expect(md).toContain("### vitalsfix: 2 pages");
    expect(md).toMatch(/\| home \| 🟠 \d+ \|.*\| ❌ \|/);
    expect(md).toMatch(/\| blog \| 🟢 96 \|.*\| 1 \| ✅ \|/);
    expect(md).toContain("(2 of 2 pages)");
    expect(md).toContain(`#### ${slow.url}`);
  });
});

describe("comparisonMarkdown", () => {
  it("shows each metric before and after, with better and worse marked", () => {
    const md = comparisonMarkdown(compare(slow, fast));
    expect(md).toMatch(/\*\*Score \d+ → 🟢 96\*\* \(\+\d+\)/);
    expect(md).toMatch(/\| LCP \| [\d.]+ s \| 1\.8 s \| ✅ -[\d.]+ s \|/);
    expect(md).toContain("**Fixed:**");
    expect(md).toContain("✅ No regression.");
    expect(comparisonMarkdown(compare(fast, slow))).toContain("❌ **Slower than before.**");
    expect(comparisonMarkdown(compare(fast, fast))).toContain("| LCP | 1.8 s | 1.8 s | same |");
  });

  it("compares folders page by page", () => {
    const md = foldersMarkdown([{ page: "home", ...compare(slow, fast) }, { page: "blog", ...compare(fast, slow) }], [], ["about"]);
    expect(md).toMatch(/\| home \| \d+ \| 🟢 96 \| \+\d+ \| ✅ \|/);
    expect(md).toMatch(/\| blog \| 96 \| 🟠 \d+ \| -\d+ \| ❌ slower \|/);
    expect(md).toContain("Only after: about");
    expect(md).toContain("#### home");
  });
});

describe("lookMarkdown", () => {
  const look = (y: number): Look => ({ url: "http://127.0.0.1/", screens: [{ screen: "phone", height: 900, boxes: { '"Our `*best*` work"': [0, y, 300, 40] }, broken: [] }] });
  const same = { page: "home", diffs: compareLooks(look(10), look(10)) };
  it("lists only the pages that changed, with text from the page as code", () => {
    const md = lookMarkdown([same, { page: "blog", diffs: compareLooks(look(10), look(60)) }], ["about"]);
    expect(md).toContain("⚠️ **1 of 2 pages looks different.**");
    expect(md).toContain("#### blog\n\n- Phone: looks different\n  - moved: `\"Our '*best*' work\" 50 px down`\n");
    expect(md).not.toContain("#### home");
    expect(md).toContain("Not compared: about");
  });
  it("is one line when nothing changed", () => {
    expect(lookMarkdown([same])).toContain("✅ Every text and picture has the same place, size and color.");
  });
});

describe("a speed index over budget", () => {
  it("is named in words", () => {
    const report = { url: "http://x/", measuredAt: "", device: "mobile" as const, lighthouseVersion: "13", score: 80, metrics: { speedIndex: 5000 }, findings: [] };
    expect(reportMarkdown(report, [{ what: "speedIndex", limit: 3000, actual: 5000 }])).toContain("- Speed index 5.0 s, limit 3.0 s");
  });
});
