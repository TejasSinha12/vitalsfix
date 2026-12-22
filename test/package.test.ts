import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHECKS, HINT_RECIPES } from "../src/findings.js";

// Packs vitalsfix as npm would publish it (after `npm run build`), unpacks it in a temporary folder and runs the
// CLI from there, so a file the package needs but `files` in package.json leaves out fails here, not for users.
const REPO = new URL("..", import.meta.url).pathname;
let dir: string;
let pkg: string;
const cli = (args: string[], cwd: string) =>
  execFileSync("node", [join(pkg, "dist", "cli.js"), ...args], { cwd, encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } });

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "vitalsfix-pack-"));
  // --dry-run=false: under `npm publish --dry-run`, prepublishOnly runs these tests with npm_config_dry_run=true set,
  // and npm pack would then write no file to unpack
  const args = ["pack", "--json", "--ignore-scripts", "--dry-run=false", "--pack-destination", dir];
  // npm 11 prints a list of packed packages, npm 12 an object keyed by package name
  const packed = JSON.parse(execFileSync("npm", args, { cwd: REPO, encoding: "utf8" }));
  const { filename } = Array.isArray(packed) ? packed[0] : Object.values(packed)[0] as { filename: string };
  execFileSync("tar", ["-xzf", join(dir, filename), "-C", dir]);
  pkg = join(dir, "package");
  // the published package gets its dependencies from npm install; borrow the repo's instead of downloading them
  symlinkSync(join(REPO, "node_modules"), join(pkg, "node_modules"), "dir");
}, 60_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("the npm package", () => {
  it("ships the CLI, every recipe, the skill and the agent rules, and no tests or sources", () => {
    const recipes = readdirSync(join(pkg, "recipes")).map((f) => f.replace(/\.md$/, ""));
    for (const name of new Set([...Object.values(CHECKS).map((c) => c.recipe), ...HINT_RECIPES])) expect(recipes).toContain(name);
    for (const file of ["dist/cli.js", "skills/vitalsfix/SKILL.md", "agents/AGENTS.md", "agents/cursor/vitalsfix.mdc", "README.md", "CHANGELOG.md", "LICENSE"]) {
      expect(existsSync(join(pkg, file)), file).toBe(true);
    }
    for (const left of ["test", "src", "examples", ".github", "tsconfig.json"]) expect(existsSync(join(pkg, left)), left).toBe(false);
    expect(readFileSync(join(pkg, "dist", "cli.js"), "utf8").startsWith("#!/usr/bin/env node\n")).toBe(true);
  });

  it("runs from where npm installs it: version, recipes and init", () => {
    expect(cli(["--version"], dir).trim()).toBe(JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")).version);
    expect(cli(["recipe", "images", "--all"], dir)).toContain("# ");
    const project = join(dir, "project");
    mkdirSync(project);
    writeFileSync(join(project, "package.json"), JSON.stringify({ dependencies: { astro: "^5.0.0" } }));
    const out = cli(["init", "--claude", "--cursor", "--codex"], project);
    expect(out).toContain("Framework: Astro");
    expect(readFileSync(join(project, ".claude", "skills", "vitalsfix", "SKILL.md"), "utf8")).toContain("name: vitalsfix");
    expect(existsSync(join(project, ".cursor", "rules", "vitalsfix.mdc"))).toBe(true);
    expect(readFileSync(join(project, "AGENTS.md"), "utf8")).toContain("vitalsfix");
  }, 30_000); // starts the CLI several times, which took over 5 seconds next to the Chrome tests
});
