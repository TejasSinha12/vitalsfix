import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { defaultTargets, init, withSection } from "../src/init.js";

const SOURCE = fileURLToPath(new URL("..", import.meta.url));
const dirs: string[] = [];
function tmp() {
  const dir = mkdtempSync(join(tmpdir(), "vitalsfix-init-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("init", () => {
  it("installs the Claude Code skill, Cursor rule and AGENTS.md section", async () => {
    const project = tmp();
    const steps = await init(project, SOURCE, { claude: true, cursor: true, codex: true });
    expect(steps.map((s) => [s.file, s.result])).toEqual([
      [join(".claude", "skills", "vitalsfix", "SKILL.md"), "created"],
      [join(".cursor", "rules", "vitalsfix.mdc"), "created"],
      ["AGENTS.md", "created"],
    ]);
    expect(readFileSync(join(project, ".claude/skills/vitalsfix/SKILL.md"), "utf8")).toContain("name: vitalsfix");
    expect(readFileSync(join(project, "AGENTS.md"), "utf8")).toContain("npx vitalsfix audit");
  });

  it("changes nothing when run twice", async () => {
    const project = tmp();
    await init(project, SOURCE, { claude: true, codex: true });
    const again = await init(project, SOURCE, { claude: true, codex: true });
    expect(again.every((s) => s.result === "unchanged")).toBe(true);
  });

  it("keeps the rest of an existing AGENTS.md and adds .vitalsfix/ to .gitignore", async () => {
    const project = tmp();
    writeFileSync(join(project, "AGENTS.md"), "# Project rules\n\nUse pnpm.\n");
    writeFileSync(join(project, ".gitignore"), "node_modules/");
    await init(project, SOURCE, { codex: true });
    const agents = readFileSync(join(project, "AGENTS.md"), "utf8");
    expect(agents.startsWith("# Project rules\n\nUse pnpm.\n\n<!-- vitalsfix:start -->")).toBe(true);
    expect(readFileSync(join(project, ".gitignore"), "utf8")).toBe("node_modules/\n.vitalsfix/\n");
  });

  it("installs the skill for every project with a global skills folder", async () => {
    const project = tmp();
    const home = tmp();
    const [step] = await init(project, SOURCE, { claude: true, globalSkills: join(home, "skills") });
    expect(step.file).toBe(join(home, "skills", "vitalsfix", "SKILL.md"));
    expect(readFileSync(step.file, "utf8")).toContain("name: vitalsfix");
  });
});

describe("withSection", () => {
  it("replaces an older vitalsfix section in place", () => {
    const old = "# Rules\n\n<!-- vitalsfix:start -->\nold text\n<!-- vitalsfix:end -->\n\n## More rules\n";
    expect(withSection(old, "new text")).toBe("# Rules\n\n<!-- vitalsfix:start -->\nnew text\n<!-- vitalsfix:end -->\n\n## More rules\n");
  });
});

describe("defaultTargets", () => {
  it("always picks Claude Code, and Cursor or Codex only when the project uses them", () => {
    const project = tmp();
    expect(defaultTargets(project)).toEqual({ claude: true, cursor: false, codex: false });
    mkdirSync(join(project, ".cursor"));
    writeFileSync(join(project, "AGENTS.md"), "");
    expect(defaultTargets(project)).toEqual({ claude: true, cursor: true, codex: true });
  });
});

describe("a .gitignore that leaves the reports out in another way", () => {
  it("is not changed", async () => {
    for (const line of ["/.vitalsfix", "/.vitalsfix/", "**/.vitalsfix/", ".vitalsfix/*", ".vitalsfix"]) {
      const project = tmp();
      writeFileSync(join(project, ".gitignore"), line + "\n");
      await init(project, SOURCE, { claude: true });
      expect(readFileSync(join(project, ".gitignore"), "utf8")).toBe(line + "\n");
    }
  });
});
