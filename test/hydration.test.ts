import { describe, expect, it } from "vitest";
import type { Finding } from "../src/findings.js";
import { addMisplaced, hydrationError, hydrationFinding, misplacedElement } from "../src/hydration.js";
import type { LighthouseResult } from "../src/lighthouse.js";

const result = (...descriptions: string[]) =>
  ({ audits: { "errors-in-console": { details: { items: descriptions.map((description) => ({ source: "exception", description })) } } } }) as unknown as LighthouseResult;

// from an article of a TanStack Start site (React 19)
const REACT_418 = "Error: Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]= for the full message or use the non-minified dev environment for full errors and additional helpful warnings.\n    at Pi (http://localhost:4311/assets/main-D5emFa_W.js:9:31198)";

describe("HTML of the server that the app doesn't accept", () => {
  it("is known from React's and Vue's errors in the console", () => {
    expect(hydrationError(result("Failed to load resource: 404", REACT_418))).toEqual({ library: "React", message: "Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]=" });
    expect(hydrationError(result("Hydration completed but contains mismatches."))?.library).toBe("Vue");
    // 419: the server stopped with an error; 31: an object where text belongs. Neither is about HTML that doesn't match
    expect(hydrationError(result("Error: Minified React error #419; visit x", "Error: Minified React error #31; visit x"))).toBeUndefined();
    expect(hydrationError({ audits: {} } as unknown as LighthouseResult)).toBeUndefined();
  });

  it("weighs as much as the wait between first paint and LCP in React, and little in Vue", () => {
    const react = { library: "React" as const, message: "x" };
    expect(hydrationFinding(react, { fcp: 929, lcp: 2954 })).toMatchObject({ check: "hydration-mismatch", recipe: "client-rendering", impact: 2025 });
    expect(hydrationFinding(react, { fcp: 900, lcp: 900 })!.impact).toBe(300);
    expect(hydrationFinding({ library: "Vue", message: "x" }, { fcp: 900, lcp: 3000 })).toMatchObject({ problem: expect.stringContaining("Vue"), impact: 100 });
    expect(hydrationFinding(undefined, {})).toBeUndefined();
  });
});

describe("elements the browser puts somewhere else", () => {
  it("finds a block in a paragraph, a link in a link and a row outside a table body", () => {
    expect(misplacedElement('<div><p class="my-4 text-muted"><p>This callout</p></p></div>')).toBe('<p> inside <p class="my-4 text-muted">');
    expect(misplacedElement("<p>text <span><div id=\"x\">y</div></span></p>")).toBe('<div id="x"> inside <p>');
    expect(misplacedElement('<a href="/post"><h2>Post</h2><a href="/tag">tag</a></a>')).toBe('<a href="/tag"> inside <a href="/post">');
    expect(misplacedElement("<table><tr><td>1</td></tr></table>")).toContain("without a <tbody>");
  });

  it("leaves correct HTML alone, and what is only text in a script, a comment or an attribute", () => {
    for (const html of [
      "<p>one</p><p>two <a href=\"/a\">a</a> <a href=\"/b\">b</a></p><div><p>three</p></div>",
      "<table><thead><tr><th>1</th></tr></thead><tbody><tr><td>2</td></tr></tbody></table>",
      '<p title="a > b <div>">x<script>"<div>"</script><!-- <div> --></p>',
      "<pre><code>x</code></pre><path d=\"M0 0\"/><picture></picture>",
    ]) expect(misplacedElement(html), html).toBeUndefined();
  });

  it("is named first in the finding, and only when the app complained", () => {
    const findings = [hydrationFinding({ library: "React", message: "error #418" }, {})!];
    addMisplaced(findings, "<p><div></div></p>");
    expect(findings[0].items.map((i) => i.note)).toEqual([expect.stringContaining("<div> inside <p>: the browser moves it out"), "error #418"]);
    const none: Finding[] = [];
    addMisplaced(none, "<p><div></div></p>");
    expect(none).toEqual([]);
  });
});
