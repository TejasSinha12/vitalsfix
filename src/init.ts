import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

export interface InitOptions {
  claude?: boolean;
  cursor?: boolean;
  codex?: boolean;
  /** Where the Claude Code skill goes when installing for every project, e.g. ~/.claude/skills. */
  globalSkills?: string;
}

export interface InitStep {
  file: string;
  result: "created" | "updated" | "unchanged";
  what: string;
}

const START = "<!-- vitalsfix:start -->";
const END = "<!-- vitalsfix:end -->";

/**
 * Which agents to set up when none were named: always Claude Code, plus Cursor and Codex when the project already
 * uses them (a .cursor folder, an AGENTS.md file).
 */
export function defaultTargets(project: string): InitOptions {
  return { claude: true, cursor: existsSync(join(project, ".cursor")), codex: existsSync(join(project, "AGENTS.md")) };
}

async function readOrNull(file: string) {
  try {
    return await readFile(file, "utf8");
  } catch {
    return null;
  }
}

async function put(file: string, text: string, what: string, project: string): Promise<InitStep> {
  const old = await readOrNull(file);
  const shown = file.startsWith(project) ? relative(project, file) : file;
  if (old === text) return { file: shown, result: "unchanged", what };
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
  return { file: shown, result: old === null ? "created" : "updated", what };
}

/** Put the vitalsfix section into AGENTS.md between markers, so running init again updates it instead of adding twice. */
export function withSection(existing: string | null, section: string): string {
  const block = `${START}\n${section.trim()}\n${END}\n`;
  if (existing === null || existing.trim() === "") return block;
  const start = existing.indexOf(START);
  const end = existing.indexOf(END);
  if (start !== -1 && end > start) return existing.slice(0, start) + block + existing.slice(end + END.length).replace(/^\n/, "");
  return existing.replace(/\n*$/, "\n\n") + block;
}

/** Install the vitalsfix agent instructions into a project. `source` is the vitalsfix package folder. */
export async function init(project: string, source: string, options: InitOptions): Promise<InitStep[]> {
  const steps: InitStep[] = [];
  if (options.claude) {
    const skill = await readFile(join(source, "skills", "vitalsfix", "SKILL.md"), "utf8");
    const target = join(options.globalSkills ?? join(project, ".claude", "skills"), "vitalsfix", "SKILL.md");
    steps.push(await put(target, skill, "Claude Code skill", project));
  }
  if (options.cursor) {
    const rule = await readFile(join(source, "agents", "cursor", "vitalsfix.mdc"), "utf8");
    steps.push(await put(join(project, ".cursor", "rules", "vitalsfix.mdc"), rule, "Cursor rule", project));
  }
  if (options.codex) {
    const section = await readFile(join(source, "agents", "AGENTS.md"), "utf8");
    const file = join(project, "AGENTS.md");
    steps.push(await put(file, withSection(await readOrNull(file), section), "AGENTS.md section for Codex and others", project));
  }
  // reports are local measurements, not something to commit
  const gitignore = join(project, ".gitignore");
  const ignored = await readOrNull(gitignore);
  if (ignored !== null || existsSync(join(project, ".git"))) {
    // "/.vitalsfix", "**/.vitalsfix/" and ".vitalsfix/*" leave the reports out too
    const covered = (ignored ?? "").split("\n").some((l) => /^(\/|\*\*\/)?\.vitalsfix(\/\*{0,2})?$/.test(l.trim()));
    if (!covered) {
      const text = (ignored ?? "").replace(/\n*$/, ignored ? "\n" : "") + ".vitalsfix/\n";
      steps.push(await put(gitignore, text, "keep .vitalsfix/ reports out of git", project));
    }
  }
  return steps;
}
