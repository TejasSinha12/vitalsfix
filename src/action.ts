import { spawn, type ChildProcess } from "node:child_process";
import { appendFile, mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkBudget, parseBudget } from "./budget.js";
import type { Report } from "./findings.js";
import { samePageOnce } from "./pagelist.js";
import { missText } from "./report.js";

/**
 * What the GitHub Action (action.yml) runs: start the site's server, wait until it answers, audit, write the result to the job's
 * summary page, and stop the server again. The audit's own exit code is the action's, so over budget fails the job.
 */

type Env = Record<string, string | undefined>;

/** Split a line of options like a shell does, for quotes only: --framework "plain html". */
export function splitArgs(text: string): string[] {
  return [...text.matchAll(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g)].map(([word]) => word.replace(/"([^"]*)"|'([^']*)'/g, (_, a, b) => a ?? b));
}

/** The audit's command line from the action's inputs. `out` is a file for one page and a folder for several. */
export function auditArgs(env: Env, folder: string): { args: string[]; out: string; url: string; budget: string } {
  const urls = samePageOnce((env.VITALSFIX_URL ?? "").split(/\s+/).filter(Boolean));
  if (!urls.length) throw new Error("The action needs a page to measure, e.g. url: http://localhost:3000");
  // a multi-line value in the workflow file: one limit per line reads best there
  const budget = (env.VITALSFIX_BUDGET ?? "").split(/[\r\n,]+/).map((b) => b.trim()).filter(Boolean).join(",");
  const more = splitArgs(env.VITALSFIX_ARGS ?? "");
  // these can add pages, and then the audit writes a folder
  const several = urls.length > 1 || more.some((a) => /^--(?:sitemap|pages)(?:=|$)/.test(a));
  const out = join(folder, several ? "report" : "report.json");
  const args = ["audit", ...urls, "--runs", env.VITALSFIX_RUNS || "3", "--out", out, "--markdown"];
  if (budget) args.push("--budget", budget);
  return { args: [...args, ...more], out, url: urls[0], budget };
}

/** Wait until something answers at the address, whatever it says: a wrong page is the audit's to explain. */
export async function untilAnswers(url: string, seconds: number, server?: ChildProcess): Promise<void> {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    if (server && server.exitCode !== null) throw new Error(`The serve command stopped (exit code ${server.exitCode}) before ${url} answered. Its output is above.`);
    try {
      await (await fetch(url, { signal: AbortSignal.timeout(5000) })).body?.cancel();
      return;
    } catch {
      await new Promise((done) => setTimeout(done, 300));
    }
  }
  throw new Error(`Nothing answered at ${url} within ${seconds} seconds. ${server ? "Does the serve command use this port?" : "Start the site's server first, or give the action its command with serve:"}`);
}

/** The lowest score of the reports, or undefined when none has one. */
export function lowestScore(reports: Pick<Report, "score" | "noScore">[]): number | undefined {
  const scores = reports.filter((r) => !r.noScore).map((r) => r.score);
  return scores.length ? Math.min(...scores) : undefined;
}

/**
 * One line per page over budget, in the form GitHub shows at the top of the job and next to the pull request's checks. Without them a
 * failed job only says "Process completed with exit code 1" there, and the reason is a click away.
 */
export function budgetErrors(reports: Report[], budget: string | undefined): string[] {
  if (!budget) return [];
  const limits = parseBudget(budget);
  return reports.flatMap((report) => {
    const misses = checkBudget(report, limits).map((m) => missText(m));
    return misses.length ? [`::error title=Over the speed budget::${escaped(`${report.url}: ${misses.map((m) => `${m.label} ${m.text}`).join("; ")}`)}`] : [];
  });
}

/** GitHub reads a command up to the end of the line, so a line break in the text has to be written as a code. */
function escaped(text: string): string {
  return text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

async function readReports(out: string): Promise<Report[]> {
  const files = out.endsWith(".json") ? [out] : (await readdir(out)).filter((f) => f.endsWith(".json")).map((f) => join(out, f));
  return Promise.all(files.map(async (f) => JSON.parse(await readFile(f, "utf8")) as Report));
}

export async function runAction(env: Env = process.env): Promise<number> {
  const { args, out, url, budget } = auditArgs(env, await mkdtemp(join(env.RUNNER_TEMP ?? tmpdir(), "vitalsfix-")));
  // in a process group of its own: "npm run preview" starts others, and all of them have to stop at the end
  const server = env.VITALSFIX_SERVE ? spawn(env.VITALSFIX_SERVE, { shell: true, detached: true, stdio: ["ignore", "inherit", "inherit"] }) : undefined;
  try {
    await untilAnswers(/^https?:/i.test(url) ? url : `http://${url.replace(/^:/, "localhost:")}`, Number(env.VITALSFIX_WAIT) || 60, server);
    let markdown = "";
    const code = await new Promise<number>((done, failed) => {
      const audit = spawn(process.execPath, [fileURLToPath(new URL("cli.js", import.meta.url)), ...args], { stdio: ["ignore", "pipe", "inherit"] });
      audit.stdout.setEncoding("utf8").on("data", (text: string) => (markdown += text));
      audit.on("error", failed).on("close", (exit) => done(exit ?? 1));
    });
    console.log(markdown);
    if (env.GITHUB_STEP_SUMMARY && markdown) await appendFile(env.GITHUB_STEP_SUMMARY, markdown + "\n");
    // no report when the page could not be measured: the audit has said why
    const reports = await readReports(out).catch(() => []);
    for (const line of code ? budgetErrors(reports, budget) : []) console.log(line);
    if (env.GITHUB_OUTPUT && reports.length) await appendFile(env.GITHUB_OUTPUT, `score=${lowestScore(reports) ?? ""}\nreport=${out}\n`);
    return code;
  } finally {
    try {
      if (server?.pid) process.kill(-server.pid);
    } catch {
      // it has stopped by itself
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runAction().then(
    (code) => (process.exitCode = code),
    (error: Error) => {
      // GitHub shows a line that starts like this at the top of the job
      console.log(`::error title=vitalsfix::${escaped(error.message)}`);
      process.exitCode = 2;
    },
  );
}
