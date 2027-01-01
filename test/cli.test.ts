import { execFileSync, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Report } from "../src/findings.js";

// runs the built CLI (npm run build first, as CI does)
const CLI = new URL("../dist/cli.js", import.meta.url).pathname;
function run(args: string[], cwd: string): { out: string; code: number } {
  try {
    return { out: execFileSync("node", [CLI, ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NO_COLOR: "1" } }), code: 0 };
  } catch (error) {
    const e = error as { stdout: string; stderr: string; status: number };
    return { out: e.stdout + e.stderr, code: e.status };
  }
}

describe("starting up", () => {
  it("doesn't load Lighthouse for commands that measure nothing", () => {
    // a loader hook that prints every module the command imports
    const hook = "export async function load(url, ctx, next) { process._rawDebug(url); return next(url, ctx); }";
    const register = `import { register } from "node:module"; register("data:text/javascript,${encodeURIComponent(hook)}");`;
    const { stderr, status } = spawnSync("node", ["--import", `data:text/javascript,${encodeURIComponent(register)}`, CLI, "recipe", "images"], { encoding: "utf8" });
    expect(status).toBe(0);
    expect(stderr).toContain("/dist/lighthouse.js");
    expect(stderr).not.toContain("/node_modules/lighthouse/");
  });
});

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const report = (score: number, lcp: number): Report => ({ url: "http://x/", measuredAt: "", device: "mobile", lighthouseVersion: "13", score, metrics: { lcp }, findings: [] });

function folders(before: Record<string, Report>, after: Record<string, Report>) {
  const dir = mkdtempSync(join(tmpdir(), "vitalsfix-cli-"));
  dirs.push(dir);
  for (const [name, pages] of Object.entries({ before, after })) {
    mkdirSync(join(dir, name));
    for (const [page, r] of Object.entries(pages)) writeFileSync(join(dir, name, page + ".json"), JSON.stringify(r));
  }
  return dir;
}

describe("vitalsfix compare with folders", () => {
  it("compares the pages two several-page audits share", () => {
    const dir = folders({ home: report(60, 4000), blog: report(80, 2600), old: report(90, 1000) }, { home: report(85, 2400), blog: report(81, 2550), new: report(99, 800) });
    const { out, code } = run(["compare", "before", "after"], dir);
    expect(code).toBe(0);
    expect(out).toMatch(/home\s+60 ->\s+85 \+25/);
    expect(out).toMatch(/blog\s+80 ->\s+81 \+1/);
    expect(out).toContain("Only in the first folder: old");
    expect(out).toContain("Only in the second folder: new");
    expect(out).toContain("No page got slower.");
  });

  it("fails when any page got slower", () => {
    const dir = folders({ home: report(90, 2000), blog: report(90, 2000) }, { home: report(95, 1800), blog: report(70, 3500) });
    const { out, code } = run(["compare", "before", "after", "--json"], dir);
    expect(code).toBe(1);
    const json = JSON.parse(out);
    expect(json.pages.map((p: { page: string; regressed: boolean }) => [p.page, p.regressed])).toEqual([["blog", true], ["home", false]]);
  });

  it("prints Markdown for a pull request comment, and still fails when a page got slower", () => {
    const dir = folders({ home: report(90, 2000), blog: report(90, 2000) }, { home: report(95, 1800), blog: report(70, 3500) });
    const { out, code } = run(["compare", "before", "after", "--markdown"], dir);
    expect(code).toBe(1);
    expect(out).toContain("### vitalsfix: 2 pages compared");
    expect(out).toMatch(/\| blog \| 90 \| 🟠 70 \| -20 \| ❌ slower \|/);
    expect(out).toContain("| LCP | 2.0 s | 1.8 s | ✅ -200 ms |");
  });

  it("says 1 page, not 1 pages", () => {
    const dir = folders({ home: report(90, 2000) }, { home: report(90, 2000) });
    expect(run(["compare", "before", "after"], dir).out).toContain("1 page compared");
    expect(run(["compare", "before", "after", "--markdown"], dir).out).toContain("### vitalsfix: 1 page compared");
  });

  it("won't compare a folder with a single report", () => {
    const dir = folders({ home: report(90, 2000) }, {});
    const { out, code } = run(["compare", "before", "before/home.json"], dir);
    expect(code).toBe(2);
    expect(out).toContain("not one of each");
  });
});

describe("vitalsfix audit arguments", () => {
  it("asks for a folder, not a file, when given several pages", () => {
    const { out, code } = run(["audit", "http://127.0.0.1:9/", "http://127.0.0.1:9/a", "--out", "x.json"], tmpdir());
    expect(code).toBe(2);
    expect(out).toContain("--out is a folder");
  });

  it("checks every address before measuring", () => {
    const { out, code } = run(["audit", "http://127.0.0.1:9/", "report.json"], tmpdir());
    expect(code).toBe(2);
    expect(out).toContain('"report.json" is not a web address');
    expect(out).not.toContain("Measuring");
  });

  it("takes JSON or Markdown, not both", () => {
    const { out, code } = run(["audit", "http://127.0.0.1:9/", "--json", "--markdown"], tmpdir());
    expect(code).toBe(2);
    expect(out).toContain("Choose --json or --markdown");
  });

  it("needs the site's address for paths in a pages file, and --sitemap for --limit", () => {
    const dir = mkdtempSync(join(tmpdir(), "vitalsfix-cli-"));
    dirs.push(dir);
    writeFileSync(join(dir, "pages.txt"), "/\n/blog/\n");
    expect(run(["audit", "--pages", "pages.txt"], dir).out).toContain('"/" in the pages file is a path');
    expect(run(["audit", "--pages", "missing.txt"], dir).out).toContain("Could not read the pages file missing.txt");
    expect(run(["audit", "http://127.0.0.1:9/", "--limit", "3"], dir).out).toContain("--limit is for --sitemap");
    expect(run(["audit", "http://127.0.0.1:9/", "--only", "/docs/"], dir).out).toContain("--only and --skip are for --sitemap");
  });
});

describe("vitalsfix audit addresses", () => {
  it("explains an address with no http:// that isn't a local server", () => {
    const dir = mkdtempSync(join(tmpdir(), "vitalsfix-cli-"));
    dirs.push(dir);
    const { out, code } = run(["audit", "example.com"], dir);
    expect(code).toBe(2);
    expect(out).toContain('"example.com" needs http:// or https:// in front, e.g. https://example.com');
  });

  it("gives the command to start the production build when nothing answers on a local port", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vitalsfix-cli-"));
    dirs.push(dir);
    writeFileSync(join(dir, "package.json"), JSON.stringify({ dependencies: { astro: "5" } }));
    const closed = createServer();
    await new Promise<void>((done) => closed.listen(0, "127.0.0.1", done));
    const port = (closed.address() as AddressInfo).port;
    await new Promise((done) => closed.close(done));
    const { out, code } = run(["audit", `127.0.0.1:${port}`], dir);
    expect(code).toBe(2);
    expect(out).toContain(`Nothing is answering at http://127.0.0.1:${port}. Is the server running, on this port?`);
    expect(out).toContain("Start the Astro production build first (not the dev server):\n  npm run build && npx astro preview");
    expect(out).not.toContain("Measuring");
  });
});

describe("vitalsfix recipe names", () => {
  it("opens the recipe for a check id and says which one it is", () => {
    // the note goes to stderr, so `vitalsfix recipe x > fix.md` saves only the recipe
    const result = spawnSync("node", [CLI, "recipe", "image-delivery-insight", "--framework", "html"], { cwd: tmpdir(), encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } });
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('"image-delivery-insight" is covered by the images recipe.');
    expect(result.stdout).toMatch(/^# /);
    expect(result.stdout).toContain("## For plain HTML");
  });

  it("suggests a close name for a typo", () => {
    const { out, code } = run(["recipe", "imgaes"], tmpdir());
    expect(code).toBe(2);
    expect(out).toContain('No recipe called "imgaes". Did you mean images?');
  });
});

describe("vitalsfix compare with the wrong file", () => {
  it("says which file is not a report", () => {
    const dir = folders({ home: report(90, 2000) }, { home: {} as Report });
    const { out, code } = run(["compare", "before/home.json", "after/home.json"], dir);
    expect(code).toBe(2);
    expect(out).toContain("after/home.json is not a vitalsfix report");
  });
});

describe("asking for help", () => {
  it("shows it after a command too", () => {
    const { out, code } = run(["audit", "--help"], tmpdir());
    expect(code).toBe(0);
    expect(out).toContain("vitalsfix audit <url> [more urls]");
  });
});

describe("a mistyped option", () => {
  it("names the right one", () => {
    const { out, code } = run(["audit", "http://localhost:3000", "--budgte", "90"], tmpdir());
    expect(code).toBe(2);
    expect(out).toContain("Unknown option --budgte. Did you mean --budget?");
    expect(run(["audit", "http://localhost:3000", "--zebra"], tmpdir()).out).toBe("Unknown option --zebra. Run vitalsfix help to see the options.\n");
  });
});

describe("a mistyped or missing command", () => {
  it("says what to type", () => {
    expect(run(["audti", "http://localhost:3000"], tmpdir()).out).toContain('Unknown command "audti". Did you mean audit?');
    expect(run(["http://localhost:3000"], tmpdir()).out).toBe("To measure a page: vitalsfix audit http://localhost:3000\n");
    expect(run(["localhost:3000"], tmpdir())).toMatchObject({ code: 2, out: "To measure a page: vitalsfix audit localhost:3000\n" });
  });
});

describe("a recipe name of two words", () => {
  it("works without the dash", () => {
    const { out, code } = run(["recipe", "layout", "shift"], tmpdir());
    expect(code).toBe(0);
    expect(out).toMatch(/^# Recipe: layout-shift/);
  });
});

describe("a mistyped framework", () => {
  it("gets the closest one", () => {
    expect(run(["recipe", "images", "--framework", "nxt"], tmpdir()).out).toMatch(/Unknown framework "nxt". Did you mean (next|nuxt)\?/);
  });
});

describe("--out that can't be written", () => {
  it("is refused before measuring", () => {
    const dir = folders({ home: report(90, 2000) }, {});
    const one = run(["audit", "http://127.0.0.1:9/", "--out", "before"], dir);
    expect(one.code).toBe(2);
    expect(one.out).toContain("before is a folder. For one page, --out is a file, e.g. before/before.json");
    writeFileSync(join(dir, "taken"), "");
    expect(run(["audit", "http://127.0.0.1:9/", "http://127.0.0.1:9/a", "--out", "taken"], dir).out).toContain("taken is a file. With several pages");
  });
});

describe("compare with one report", () => {
  it("uses the last audit as the second", () => {
    const dir = folders({ home: report(60, 4000) }, {});
    mkdirSync(join(dir, ".vitalsfix", "last"), { recursive: true });
    writeFileSync(join(dir, ".vitalsfix", "last.json"), JSON.stringify(report(85, 2400)));
    writeFileSync(join(dir, ".vitalsfix", "last", "home.json"), JSON.stringify(report(75, 2400)));
    expect(run(["compare", "before/home.json"], dir).out).toContain("Score 60 -> 85 +25");
    expect(run(["compare", "before"], dir).out).toMatch(/home\s+60 ->\s+75 \+15/);
  });
});

describe("a look saved under a name without .json", () => {
  it("is read as a file, not as an address", () => {
    const dir = folders({}, {});
    const look = { url: "http://x/", screens: [{ screen: "phone", height: 100, boxes: { "#a": [0, 0, 10, 10] }, broken: [] }] };
    writeFileSync(join(dir, "look-before"), JSON.stringify(look));
    writeFileSync(join(dir, "look-after"), JSON.stringify(look));
    const { out, code } = run(["look", "look-before", "look-after"], dir);
    expect(code).toBe(0);
    expect(out).toContain("Phone: every text and picture has the same place, size and color");
  });
});

describe("a pages file with nothing in it", () => {
  it("is named, instead of auditing only the site's address", () => {
    const dir = folders({}, {});
    writeFileSync(join(dir, "pages.txt"), "# to do\n\n");
    const { out, code } = run(["audit", "http://127.0.0.1:9/", "--pages", "pages.txt"], dir);
    expect(code).toBe(2);
    expect(out).toContain("pages.txt lists no pages");
  });
});
