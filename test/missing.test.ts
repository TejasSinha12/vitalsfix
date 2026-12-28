import { describe, expect, it } from "vitest";
import { compare, type Report } from "../src/findings.js";
import { reportMarkdown } from "../src/markdown.js";
import { missingFiles, missingText } from "../src/missing.js";

const page = "http://127.0.0.1:5410/guides/writing-pyproject-toml/";
const css = "http://127.0.0.1:5410/guides/_static/styles/furo.css?v=7bdb33bb";
const report = (more: Partial<Report> = {}): Report => ({
  url: page, measuredAt: "2026-12-27T10:00:00Z", device: "mobile", lighthouseVersion: "13.6.0", score: 100, metrics: { lcp: 1200 }, findings: [], ...more,
});

describe("missingFiles", () => {
  it("finds the page's own stylesheets, scripts, fonts and pictures that answered with an error", () => {
    expect(missingFiles([
      { url: page, resourceType: "Document", statusCode: 200 },
      { url: css, resourceType: "Stylesheet", statusCode: 404 },
      { url: css, resourceType: "Stylesheet", statusCode: 404 },
      { url: "http://127.0.0.1:5410/logo.png", resourceType: "Image", statusCode: 500 },
      { url: "http://127.0.0.1:5410/ok.js", resourceType: "Script", statusCode: 200 },
    ], page)).toEqual([{ url: css, status: 404 }, { url: "http://127.0.0.1:5410/logo.png", status: 500 }]);
  });

  it("leaves out other servers, API calls, the icon Chrome asks for by itself, and requests with no answer", () => {
    expect(missingFiles([
      { url: "https://ads.example.com/a.js", resourceType: "Script", statusCode: 403 },
      { url: "http://127.0.0.1:5410/api/me", resourceType: "Fetch", statusCode: 401 },
      { url: "http://127.0.0.1:5410/favicon.ico", resourceType: "Image", statusCode: 404 },
      { url: "http://127.0.0.1:5410/slow.css", resourceType: "Stylesheet", statusCode: -1 },
      { url: "http://127.0.0.1:5410/old.css", resourceType: "Stylesheet" },
    ], page)).toEqual([]);
  });

  it("is said in the Markdown report and when comparing", () => {
    const broken = report({ missing: [{ url: css, status: 404 }, { url: css + "2", status: 404 }] });
    expect(missingText(broken.missing!).what).toBe("2 files of this page are missing, so these numbers don't count:");
    expect(missingText([broken.missing![0]]).what).toBe("1 file of this page is missing, so these numbers don't count:");
    // a live site without one of its scripts is what visitors get; without its CSS it is another page
    expect(missingText([{ url: "https://jupyterbook.org/addons.js", status: 404 }]).what).toBe("1 file of this page is missing, for visitors too:");
    expect(missingText([{ url: "https://a.dev/addons.js", status: 404 }, { url: "https://a.dev/main.css?v=2", status: 404 }]).what).toContain("these numbers don't count");
    expect(missingText([{ url: "http://192.168.1.5:3000/a.js", status: 404 }]).what).toContain("these numbers don't count");
    expect(reportMarkdown(broken)).toContain(`\`${css}\` answered 404, and 1 more.`);
    expect(reportMarkdown(report())).not.toContain("missing");
    expect(compare(report(), broken).mismatches.join()).toContain("the after report was measured with 2 of the page's files missing");
  });
});
