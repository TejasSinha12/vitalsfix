#!/usr/bin/env node
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { isBareLocalAddress, pageAddress, pageProblem } from "./address.js";
import { checkBudget, parseBudget, type Budget } from "./budget.js";
import { CHECKS, compare, runSpreadOf, toReport, type Report } from "./findings.js";
import { builderNamed, builderOf } from "./builder.js";
import { detectFramework, FRAMEWORK_IDS, frameworkById, productionServe, type Framework } from "./framework.js";
import { defaultTargets, init } from "./init.js";
import { measureRuns, medianRun } from "./lighthouse.js";
import { compareLooks, lookLines, looksDifferent, pageLookLines, sameIgnored, takeLook, type Look } from "./look.js";
import { ABOUT, findRecipe, recipeFor } from "./recipes.js";
import { requestsOf } from "./prefetch.js";
import { checkPageHtml, fetchHtml } from "./rendering.js";
import { matchingPages, readPageList, samePageOnce, samplePages, sitemapPages, toOrigin } from "./pagelist.js";
import { closest } from "./typo.js";
import { sharedFindings, slowestPage, uniqueSlugs } from "./pages.js";
import { comparisonMarkdown, foldersMarkdown, lookMarkdown, pagesMarkdown, reportMarkdown } from "./markdown.js";
import { bold, dim, printBudget, printComparison, printFoldersSummary, printPagesSummary, printReport } from "./report.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RECIPES = join(ROOT, "recipes");

const HELP = `vitalsfix: make any website fast, and prove it

Usage
  vitalsfix init                        Set up your AI agent in this project (Claude Code, plus Cursor or Codex
                                        when the project uses them)
      --claude --cursor --codex   choose which agents to set up
      --global         install the Claude Code skill for all your projects (~/.claude/skills)
  vitalsfix audit <url> [more urls]     Measure pages and list what makes them slow. With several pages, also
                                        a table of all of them and the problems they share
      --pages <file>   also audit the pages listed in a file, one per line (full addresses, or paths like
                       /blog/ joined to the address given)
      --sitemap <url>  audit pages from the site's sitemap.xml (production addresses are measured on the
                       sitemap's own host, e.g. your local build), spread over the site's sections.
                       The site's address is enough when the sitemap is in a usual place
      --limit <n>      at most n pages from --sitemap (default 10)
      --only <paths> / --skip <paths>   only the sitemap's pages under these paths, or all but them: --only /docs/
                       or --skip "/tags/,*/print/" (* stands for anything)
      --runs <n>       measure n times and keep the median (default 1; use 3 before and after a fix)
      --desktop        measure as a desktop instead of a phone
      --dark           measure the version for visitors whose device is in dark mode (default: light)
      --throttled      slow the connection down for real instead of calculating the times (slower, and closer to
                       what visitors see on pages that JavaScript draws)
      --block <address> don't load what has this in its address, to see what it costs: --block googletagmanager.com
                       (several with commas; * stands for anything)
      --out <file>     also save the report as JSON (always saved to .vitalsfix/last.json). With several
                       pages, a folder: one report per page, named after its path (home.json, blog.json)
      --json           print JSON instead of the summary
      --markdown       print Markdown instead, for a pull request comment or a GitHub Actions job summary
      --framework <id> the project's framework, if not detected from the page or this folder
                       (${FRAMEWORK_IDS.join(", ")})
      --budget <limits> exit with code 1 when the page is over budget, for CI: a minimum score ("90") or
                       limits like "score=90,lcp=2500,cls=0.1,tbt=200,weight=1.5mb" (times in ms, or "2.5s").
                       Also for one kind of file ("js=300kb,css=50kb,images=1mb,fonts=100kb") and "requests=50"
  vitalsfix compare <before.json> <after.json>
                                        Show what changed between two saved reports (exit code 1 if slower).
                                        Two folders from a several-page audit are compared page by page.
                                        With only the first, it is compared with the last audit
      --json / --markdown   print JSON or Markdown instead of the summary
  vitalsfix look <url> [--out <file>]   Note where every text and picture is on a phone and a desktop, before a fix
                                        (saved to .vitalsfix/look.json unless --out says where)
  vitalsfix look <before> <after>       Say what moved, changed size or color, or is gone (exit code 1 if anything). Each one is
                                        a saved look or an address
      --dark           note the version for visitors in dark mode. Comparing uses the version that was saved
      --ignore <css>   leave out a part that changes by itself (an ad, today's date), e.g. ".ad-slot". Can be given several
                       times. Comparing leaves out what was left out when it was saved
      --pages / --sitemap / --limit / --only / --skip   note several pages, chosen as in audit, in the folder .vitalsfix/look (or
                       --out). Compare them all with: vitalsfix look .vitalsfix/look <url>
      --json / --markdown   print JSON instead of the summary, or Markdown when comparing
  vitalsfix recipe [name]               Show how to fix a problem (no name lists the recipes). Also takes a check
                                        id from the audit's JSON (image-delivery-insight) or a metric (lcp, inp)
      --framework <id> show the fixes for this framework (detected from this folder when left out)
      --all            show the fixes for every framework

Examples
  vitalsfix init
  vitalsfix audit http://localhost:3000 --runs 3 --out .vitalsfix/before.json
  vitalsfix audit http://localhost:3000 --runs 3 --budget score=90,lcp=2.5s
  vitalsfix audit http://localhost:3000/ http://localhost:3000/blog/ --runs 3 --out .vitalsfix/before
  vitalsfix audit --sitemap http://localhost:4321/sitemap-index.xml --limit 5
  vitalsfix recipe images
  vitalsfix look .vitalsfix/look.json http://localhost:3000
  vitalsfix compare .vitalsfix/before.json .vitalsfix/after.json
`;

async function save(report: Report, out?: string) {
  await mkdir(".vitalsfix", { recursive: true });
  const text = JSON.stringify(report, null, 2) + "\n";
  await writeFile(join(".vitalsfix", "last.json"), text);
  if (out) {
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, text);
  }
}

async function audit(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      runs: { type: "string" },
      desktop: { type: "boolean" },
      throttled: { type: "boolean" },
      dark: { type: "boolean" },
      block: { type: "string", multiple: true },
      out: { type: "string" },
      json: { type: "boolean" },
      markdown: { type: "boolean" },
      framework: { type: "string" },
      budget: { type: "string" },
      pages: { type: "string" },
      sitemap: { type: "string" },
      limit: { type: "string" },
      only: { type: "string" },
      skip: { type: "string" },
    },
  });
  if (values.json && values.markdown) throw new UsageError("Choose --json or --markdown, not both");
  const quiet = values.json || values.markdown;
  const urls = await pagesToAudit(positionals.map(address), { ...values, sitemap: values.sitemap && address(values.sitemap) });
  if (!urls.length) throw new UsageError("Give the page to measure, e.g. vitalsfix audit http://localhost:3000");
  for (const url of urls) address(url);
  const runs = values.runs ? Number(values.runs) : 1;
  if (!Number.isInteger(runs) || runs < 1 || runs > 9) throw new UsageError("--runs takes a number from 1 to 9");
  if (values.out && urls.length > 1 && /\.json$/i.test(values.out)) {
    throw new UsageError(`With several pages, --out is a folder (one report per page), not ${values.out}`);
  }
  // found out now, not after minutes of measuring
  if (values.out && urls.length === 1 && (await isFolder(values.out))) throw new UsageError(`${values.out} is a folder. For one page, --out is a file, e.g. ${join(values.out, "before.json")}`);
  if (values.out && urls.length > 1 && !(await isFolder(values.out)) && existsSync(values.out)) throw new UsageError(`${values.out} is a file. With several pages, --out is a folder (one report per page)`);
  let budget: Budget | undefined;
  try {
    budget = values.budget === undefined ? undefined : parseBudget(values.budget);
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  const block = (values.block ?? []).flatMap((b) => b.split(",")).map((b) => b.trim()).filter(Boolean);
  if (values.block && !block.length) throw new UsageError("--block takes a part of an address, e.g. --block googletagmanager.com");
  const device = values.desktop ? "desktop" : "mobile";
  const framework = pickFramework(values.framework);
  // before Chrome starts: a server that isn't running gets a plain message and the command to start it
  const typed = new Set(positionals.map(address));
  const failed: { url: string; message: string }[] = [];
  for (const url of urls) {
    const problem = await pageProblem(url);
    if (!problem) continue;
    // a page typed wrong is corrected and tried again; a dead link in a sitemap of ten pages shouldn't stop the other nine
    if (problem.down || typed.has(url) || urls.length === 1) throw new UsageError(problem.message + (problem.down ? startHint(url, framework) : ""));
    failed.push({ url, message: problem.message });
    console.error(`Left out: ${problem.message}`);
  }
  const reports: Report[] = [];
  for (const [i, url] of urls.entries()) {
    if (failed.some((f) => f.url === url)) continue;
    const page = urls.length > 1 ? ` [${i + 1}/${urls.length}]` : "";
    if (!quiet) console.error(`Measuring ${url} (${device}, ${runs} run${runs > 1 ? "s" : ""}${values.throttled ? ", throttled" : ""}${values.dark ? ", dark mode" : ""})${page}...`);
    let results: Awaited<ReturnType<typeof measureRuns>>;
    try {
      results = await measureRuns(url, runs, { desktop: values.desktop, throttled: values.throttled, dark: values.dark, block });
    } catch (error) {
      // one page of ten that can't be measured shouldn't throw away the other nine
      if (urls.length === 1) throw error;
      failed.push({ url, message: (error as Error).message });
      console.error(`Could not measure ${url}: ${(error as Error).message}`);
      continue;
    }
    const lhr = medianRun(results);
    const report = toReport(lhr, device);
    if (values.throttled) report.throttled = true;
    if (values.dark) report.dark = true;
    if (block.length) report.blocked = block;
    const spread = runSpreadOf(results);
    if (spread) report.runs = spread;
    // the page's own files say more than the folder the audit is run in, which may be another project's; pages.github.com moves on to docs.github.com
    const own = values.framework ? framework : await frameworkOfPage(report.url || url, requestsOf(lhr).map((r) => r.url), framework);
    if (own) {
      report.framework = own.name;
      if (detectFramework(process.cwd())?.id !== own.id) report.frameworkFlag = own.id;
    }
    await checkPageHtml(report, url, requestsOf(lhr), { desktop: values.desktop, dark: values.dark, block });
    reports.push(report);
  }
  if (!reports.length) throw new UsageError("None of the pages could be measured.");
  const misses = reports.map((r) => (budget ? checkBudget(r, budget) : []));
  const withBudget = (r: Report, i: number) => (budget ? { ...r, budget: { ...budget, passed: !misses[i].length, misses: misses[i] } } : r);
  if (budget && misses.some((m) => m.length)) process.exitCode = 1;

  if (urls.length === 1) {
    await save(reports[0], values.out);
    if (values.json) console.log(JSON.stringify(withBudget(reports[0], 0), null, 2));
    else if (values.markdown) console.log(reportMarkdown(reports[0], budget ? misses[0] : undefined));
    else printReport(reports[0]);
    if (budget && !quiet) printBudget(misses[0]);
    return;
  }

  // exit code 2 also when a page is over budget: the audit is not complete
  if (failed.length) process.exitCode = 2;
  // named before the failed ones are left out, so a page has the same name in an audit where another one failed
  const names = uniqueSlugs(urls);
  const slugs = names.filter((_, i) => !failed.some((f) => f.url === urls[i]));
  await savePages(reports, slugs, values.out);
  const shared = sharedFindings(reports, slugs);
  const slowest = slowestPage(reports);
  if (values.json) {
    console.log(JSON.stringify({ pages: reports.map((r, i) => ({ page: slugs[i], ...withBudget(r, i) })), shared, ...(failed.length ? { failed } : {}) }, null, 2));
    return;
  }
  if (values.markdown) {
    console.log(pagesMarkdown(reports, slugs, shared, budget ? misses : undefined));
    if (failed.length) console.log(`⚠️ **Could not be measured:** ${failed.map((f) => f.url).join(", ")}\n`);
    return;
  }
  for (const [i, report] of reports.entries()) {
    printReport(report);
    if (budget) printBudget(misses[i]);
  }
  printPagesSummary(reports, slugs, shared, slowest);
  if (failed.length) console.log(`Could not be measured: ${failed.map((f) => f.url).join(", ")}\n`);
  const saved = values.out ?? join(".vitalsfix", "last");
  console.log(dim(`Reports saved one per page in ${saved}/ (${slugs.map((s) => s + ".json").join(", ")})\n`));
}

/** The addresses on the command line, then those from --pages and --sitemap, each page once. */
async function pagesToAudit(positionals: string[], values: { pages?: string; sitemap?: string; limit?: string; only?: string; skip?: string }, doing = "auditing") {
  const urls = [...positionals];
  if (values.limit !== undefined && !values.sitemap) throw new UsageError("--limit is for --sitemap");
  if ((values.only !== undefined || values.skip !== undefined) && !values.sitemap) throw new UsageError("--only and --skip are for --sitemap");
  const limit = values.limit === undefined ? 10 : Number(values.limit);
  if (!Number.isInteger(limit) || limit < 1) throw new UsageError("--limit takes a number of pages, e.g. --limit 5");
  if (values.pages) {
    let text: string;
    try {
      text = await readFile(values.pages, "utf8");
    } catch {
      throw new UsageError(`Could not read the pages file ${values.pages}`);
    }
    let listed: string[];
    try {
      listed = readPageList(text, positionals[0]);
    } catch (error) {
      throw new UsageError((error as Error).message);
    }
    if (!listed.length) throw new UsageError(`${values.pages} lists no pages. Write one per line, e.g. /blog/`);
    urls.push(...listed);
  }
  if (values.sitemap) {
    const all = await sitemapPages(values.sitemap).catch((error: Error) => {
      throw new UsageError(error.message);
    });
    const kept = values.only === undefined ? all : matchingPages(all, values.only);
    const skipped = new Set(values.skip === undefined ? [] : matchingPages(kept, values.skip));
    const found = kept.filter((url) => !skipped.has(url));
    if (!found.length) throw new UsageError(`None of the sitemap's ${all.length} page${all.length === 1 ? "" : "s"} is left with ${[values.only && `--only ${values.only}`, values.skip && `--skip ${values.skip}`].filter(Boolean).join(" ")}. The first one is ${new URL(all[0]).pathname}`);
    const picked = samplePages(found, limit);
    console.error(`Sitemap: ${found.length} page${found.length === 1 ? "" : "s"}, ${doing} ${picked.length}${picked.length < found.length ? " spread over the site's sections (change with --limit)" : ""}`);
    urls.push(...picked);
  }
  return samePageOnce(urls);
}

/** Several pages: one report per page, named after its path, in .vitalsfix/last/ and in the --out folder. */
async function savePages(reports: Report[], slugs: string[], out?: string) {
  const last = join(".vitalsfix", "last");
  const names = slugs.map((s) => s + ".json");
  for (const folder of [last, ...(out ? [out] : [])]) {
    await mkdir(folder, { recursive: true });
    const old = (await readdir(folder)).filter((f) => f.endsWith(".json") && !names.includes(f));
    // "the last audit" has only its own pages, or compare takes a page from another day for the new one. A folder the user named is theirs
    if (folder === last) for (const file of old) await rm(join(last, file));
    else if (old.length) console.error(`Also in ${folder}, from an earlier time: ${old.join(", ")}. Delete them if they are not part of this check.`);
    for (const [i, report] of reports.entries()) await writeFile(join(folder, slugs[i] + ".json"), JSON.stringify(report, null, 2) + "\n");
  }
}

/** For a local page: how to start the project's production build, when the framework says. */
function startHint(url: string, framework: Framework | null): string {
  if (!/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(url)) return "";
  const serve = framework && productionServe(framework, process.cwd());
  if (!serve) return "\nStart the site's production build first (not the dev server), then run the audit again.";
  return `\nStart the ${framework.name} production build first (not the dev server):\n  ${serve.command}\n  npx vitalsfix audit ${serve.url}`;
}

/** A page address from the command line ("localhost:3000" becomes http://localhost:3000), or a usage error. */
function address(text: string): string {
  try {
    return pageAddress(text);
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
}

/** The framework a page's files show or its HTML names, else the folder's. MkDocs and Zensical write almost the same files, so there the folder knows best. */
async function frameworkOfPage(page: string, files: string[], folder: Framework | null): Promise<Framework | null> {
  const id = builderOf(page, files) ?? builderNamed((await fetchHtml(page)) ?? "");
  const docs = ["mkdocs", "zensical"];
  if (!id || (folder && docs.includes(folder.id) && docs.includes(id))) return folder;
  return frameworkById(id) ?? folder;
}

/** The framework named with --framework, or the one detected in the current folder. */
function pickFramework(id?: string): Framework | null {
  if (!id) return detectFramework(process.cwd());
  const framework = frameworkById(id);
  const close = framework ? undefined : closest(id, FRAMEWORK_IDS);
  if (!framework) throw new UsageError(`Unknown framework "${id}".${close ? ` Did you mean ${close}?` : ""} Use one of: ${FRAMEWORK_IDS.join(", ")}`);
  return framework;
}

async function load(file: string): Promise<Report> {
  let saved: Report | null;
  try {
    saved = JSON.parse(await readFile(file, "utf8")) as Report | null;
  } catch {
    throw new UsageError(`Could not read the report ${file}. Save one with: vitalsfix audit <url> --out ${file}`);
  }
  if (typeof saved?.score !== "number" || !saved.metrics || !Array.isArray(saved.findings)) {
    throw new UsageError(`${file} is not a vitalsfix report. Save one with: vitalsfix audit <url> --out <file>`);
  }
  return saved;
}

async function compareCommand(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { json: { type: "boolean" }, markdown: { type: "boolean" } } });
  if (values.json && values.markdown) throw new UsageError("Choose --json or --markdown, not both");
  if (positionals.length < 1 || positionals.length > 2) throw new UsageError("Give two saved reports: vitalsfix compare before.json after.json");
  const before = positionals[0];
  // the last audit is always saved, so after a fix the report from before it is enough
  const after = positionals[1] ?? join(".vitalsfix", (await isFolder(before)) ? "last" : "last.json");
  const folders = [await isFolder(before), await isFolder(after)];
  if (folders[0] !== folders[1]) throw new UsageError("Compare two reports, or two folders of reports, not one of each");
  if (folders[0]) return compareFolders(before, after, values.json, values.markdown);
  const result = compare(await load(before), await load(after));
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else if (values.markdown) console.log(comparisonMarkdown(result));
  else printComparison(result);
  if (result.regressed) process.exitCode = 1;
}

async function isFolder(path: string) {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

/** Two folders saved by a several-page audit: compare the reports with the same name, page by page. */
async function compareFolders(before: string, after: string, json?: boolean, markdown?: boolean) {
  const list = async (dir: string) => (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  const [was, now] = [await list(before), await list(after)];
  const both = was.filter((f) => now.includes(f));
  if (!both.length) throw new UsageError(`${before} and ${after} have no reports with the same name to compare`);
  const pages = [];
  for (const file of both) pages.push({ page: file.slice(0, -5), ...compare(await load(join(before, file)), await load(join(after, file))) });
  const onlyBefore = was.filter((f) => !now.includes(f)).map((f) => f.slice(0, -5));
  const onlyAfter = now.filter((f) => !was.includes(f)).map((f) => f.slice(0, -5));
  if (pages.some((p) => p.regressed)) process.exitCode = 1;
  if (json) return console.log(JSON.stringify({ pages, onlyBefore, onlyAfter }, null, 2));
  if (markdown) return console.log(foldersMarkdown(pages, onlyBefore, onlyAfter));
  for (const page of pages) {
    console.log(bold(`\n${page.page}`));
    printComparison(page);
  }
  printFoldersSummary(pages, onlyBefore, onlyAfter);
}

/** One page: save where everything is. Two: compare them, each a saved look or an address to load now. */
async function look(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { out: { type: "string" }, json: { type: "boolean" }, markdown: { type: "boolean" }, dark: { type: "boolean" }, ignore: { type: "string", multiple: true }, pages: { type: "string" }, sitemap: { type: "string" }, limit: { type: "string" }, only: { type: "string" }, skip: { type: "string" } },
  });
  if (values.json && values.markdown) throw new UsageError("Choose --json or --markdown, not both");
  const ignore = values.ignore?.map((s) => s.trim()).filter(Boolean);
  if (ignore && !ignore.length) throw new UsageError("--ignore takes a CSS selector, e.g. --ignore .ad-slot");
  const listed = values.pages !== undefined || values.sitemap !== undefined;
  if (values.markdown && (listed || positionals.length === 1)) throw new UsageError("--markdown is for comparing: vitalsfix look <before> <after> --markdown");
  if (listed || values.limit !== undefined || values.only !== undefined || values.skip !== undefined) {
    if (positionals.length > 1 || (positionals[0] && (await isFolder(positionals[0])))) {
      throw new UsageError("--pages and --sitemap are for noting pages. To compare, give the folder and the address: vitalsfix look .vitalsfix/look http://localhost:3000");
    }
    return lookAtPages(await pagesToAudit(positionals.map(address), { ...values, sitemap: values.sitemap && address(values.sitemap) }, "noting"), values.out, values.json, values.dark, ignore);
  }
  if (positionals.length < 1 || positionals.length > 2) {
    throw new UsageError("Give a page to note, or two to compare: vitalsfix look .vitalsfix/look.json http://localhost:3000\nFor several pages: vitalsfix look --sitemap http://localhost:3000, or --pages pages.txt");
  }
  if (positionals.length === 2 && values.out) throw new UsageError("--out is for noting one page, not for comparing two");
  if (await isFolder(positionals[0])) {
    if (positionals.length === 1) throw new UsageError(`Give the address to compare with too: vitalsfix look ${positionals[0]} http://localhost:3000`);
    return compareLookFolder(positionals[0], positionals[1], values.json, values.markdown, values.dark, ignore);
  }
  if (positionals[1] && (await isFolder(positionals[1]))) throw new UsageError("Compare two pages, or a folder with a folder or an address, not a page with a folder");
  const isSaved = (from: string) => !/^https?:/i.test(from) && (/\.json$/i.test(from) || existsSync(from));
  // a page is compared with a saved look in the version that was saved
  const saved = await Promise.all(positionals.filter(isSaved).map(readLook));
  const dark = values.dark ?? saved.some((l) => l.dark);
  if (saved.some((l) => !l.dark !== !dark)) throw new UsageError(DARK_AND_LIGHT);
  const leftOut = ignore ?? saved[0]?.ignore;
  if (saved.some((l) => !sameIgnored(l, { ...l, ignore: leftOut }))) throw new UsageError(OTHER_IGNORED);
  const read = async (from: string): Promise<Look> => {
    // a saved look can have any name: --out takes one without .json too
    if (isSaved(from)) return readLook(from);
    const url = address(from);
    await mustAnswer(url);
    if (!values.json) console.error(`Looking at ${url} (phone and desktop${dark ? ", dark mode" : ""})...`);
    return takeLook(url, dark, leftOut);
  };
  const before = await read(positionals[0]);
  if (positionals.length === 1) {
    const out = values.out ?? join(".vitalsfix", "look.json");
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, JSON.stringify(before, null, 2) + "\n");
    if (values.json) return console.log(JSON.stringify(before, null, 2));
    console.log(`Saved to ${out}: ${before.screens.map((s) => `${Object.keys(s.boxes).length} texts and pictures on a ${s.screen}`).join(", ")}.`);
    console.log(`After the fix: vitalsfix look ${out} ${before.url}`);
    return;
  }
  const after = await read(positionals[1]);
  const diffs = compareLooks(before, after);
  if (diffs.some(looksDifferent)) process.exitCode = 1;
  if (values.json) return console.log(JSON.stringify(diffs, null, 2));
  if (values.markdown) return console.log(lookMarkdown([{ page: after.url, diffs }]));
  console.log(lookLines(diffs).join("\n"));
  console.log(dim(NOT_CHECKED));
}

const DARK_AND_LIGHT = "One of these looks was saved in dark mode and one in light mode, so every color differs. Note both in the same mode (with or without --dark)";

const OTHER_IGNORED = "These looks were saved with other --ignore parts left out, so what only one of them has would count as gone. Note both with the same --ignore";

const NOT_CHECKED = "Not checked: how sharp the pictures are, and menus or pop-ups that open. See those in the browser.";

async function readLook(file: string): Promise<Look> {
  try {
    const saved = JSON.parse(await readFile(file, "utf8")) as Look;
    if (Array.isArray(saved.screens)) return saved;
  } catch {
    // said below
  }
  throw new UsageError(`Could not read the look ${file}. Save one with: vitalsfix look <url> --out ${file}`);
}

/** Stops with a plain message when nothing usable answers at the address. */
async function mustAnswer(url: string) {
  const problem = await pageProblem(url);
  if (problem) throw new UsageError(problem.message + (problem.down ? startHint(url, pickFramework()) : ""));
}

/**
 * Look at pages, two at a time: nothing is timed here, so they can't disturb each other as in an audit. One that fails
 * is named and left out, and the exit code is 2.
 */
async function lookAll(urls: string[], json?: boolean, dark?: boolean, ignore?: string[]): Promise<(Look | undefined)[]> {
  const looks: (Look | undefined)[] = urls.map(() => undefined);
  const waiting = [...urls.entries()];
  const lookAt = async ([i, url]: [number, string]) => {
    if (!json) console.error(`Looking at ${url} (phone and desktop) [${i + 1}/${urls.length}]...`);
    try {
      const problem = await pageProblem(url);
      if (problem) throw new Error(problem.message);
      looks[i] = await takeLook(url, dark, ignore);
    } catch (error) {
      console.error(`Could not look at ${url}: ${(error as Error).message}`);
      process.exitCode = 2;
    }
  };
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) await lookAt(next);
  };
  await Promise.all([worker(), worker()]);
  return looks;
}

/** Note several pages, one file per page, in a folder that can be compared with the site later. */
async function lookAtPages(urls: string[], out = join(".vitalsfix", "look"), json?: boolean, dark?: boolean, ignore?: string[]) {
  if (existsSync(out) && !(await isFolder(out))) throw new UsageError(`${out} is a file. For several pages, --out is a folder (one look per page)`);
  await mustAnswer(urls[0]);
  const looks = await lookAll(urls, json, dark, ignore);
  const slugs = uniqueSlugs(urls);
  const saved = looks.flatMap((look, i) => (look ? [{ page: slugs[i], look }] : []));
  if (!saved.length) throw new UsageError("None of the pages could be looked at.");
  await mkdir(out, { recursive: true });
  // pages noted here earlier would be compared too, with a build from another day
  const old = (await readdir(out)).filter((f) => f.endsWith(".json") && !saved.some((s) => s.page + ".json" === f));
  for (const { page, look } of saved) await writeFile(join(out, page + ".json"), JSON.stringify(look, null, 2) + "\n");
  if (json) return console.log(JSON.stringify({ pages: saved.map(({ page, look }) => ({ page, ...look })) }, null, 2));
  console.log(`Saved ${saved.length} page${saved.length === 1 ? "" : "s"} to ${out}/ (${saved.map((s) => s.page + ".json").join(", ")}).`);
  if (old.length) console.log(`Also in that folder, from an earlier time: ${old.join(", ")}. Delete them if they are not part of this check.`);
  console.log(`After the fix: vitalsfix look ${out} ${new URL(urls[0]).origin}`);
}

/** A folder of saved looks against another folder, or against the same pages at an address. */
async function compareLookFolder(before: string, after: string, json?: boolean, markdown?: boolean, asked?: boolean, ignore?: string[]) {
  const names = async (dir: string) => (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  const files = await names(before);
  if (!files.length) throw new UsageError(`${before} has no saved looks. Save them with: vitalsfix look --sitemap <url> --out ${before}`);
  const was: Look[] = [];
  for (const file of files) was.push(await readLook(join(before, file)));
  const dark = asked ?? was.some((look) => look.dark);
  if (was.some((look) => !look.dark !== !dark)) throw new UsageError(DARK_AND_LIGHT);
  const leftOut = ignore ?? was[0].ignore;
  if (was.some((look) => !sameIgnored(look, { ...look, ignore: leftOut }))) throw new UsageError(OTHER_IGNORED);
  let now: (Look | undefined)[];
  if (await isFolder(after)) {
    const there = await names(after);
    now = [];
    for (const file of files) now.push(there.includes(file) ? await readLook(join(after, file)) : undefined);
    if (now.every((look) => !look)) throw new UsageError(`${before} and ${after} have no looks with the same name to compare`);
    if (now.some((look) => look && !look.dark !== !dark)) throw new UsageError(DARK_AND_LIGHT);
    if (now.some((look) => look && !sameIgnored(look, was[0]))) throw new UsageError(OTHER_IGNORED);
  } else {
    const origin = address(after);
    await mustAnswer(origin);
    now = await lookAll(was.map((look) => toOrigin(look.url, origin)), json, dark, leftOut);
  }
  const pages = was.flatMap((look, i) => (now[i] ? [{ page: files[i].slice(0, -5), diffs: compareLooks(look, now[i]) }] : []));
  const missing = files.filter((_, i) => !now[i]).map((f) => f.slice(0, -5));
  if (!pages.length) throw new UsageError("None of the pages could be compared.");
  // a page that is missing leaves the check incomplete, which matters more than a difference
  if (missing.length) process.exitCode = 2;
  else if (pages.some((p) => p.diffs.some(looksDifferent))) process.exitCode = 1;
  if (json) return console.log(JSON.stringify({ pages, missing }, null, 2));
  if (markdown) return console.log(lookMarkdown(pages, missing));
  console.log(pageLookLines(pages).join("\n"));
  if (missing.length) console.log(`Not compared: ${missing.join(", ")}`);
  console.log(dim(NOT_CHECKED));
}

async function recipe(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { framework: { type: "string" }, all: { type: "boolean" } },
  });
  const names = (await readdir(RECIPES)).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).sort();
  if (!positionals[0]) {
    console.log("Recipes:\n" + names.map((n) => `  ${n.padEnd(Math.max(...names.map((name) => name.length)))}  ${dim(ABOUT[n] ?? "")}`.trimEnd()).join("\n") + "\n\nShow one with: vitalsfix recipe <name>");
    return;
  }
  const asked = positionals.join(" ");
  const found = findRecipe(asked, names, CHECKS);
  if (!found.name) {
    const close = found.suggestions.length ? `Did you mean ${found.suggestions.join(" or ")}? ` : "";
    throw new UsageError(`No recipe called "${asked}". ${close}There are: ${names.join(", ")}`);
  }
  const name = found.name;
  if (found.via) console.error(dim(`"${asked}" is covered by the ${name} recipe.\n`));
  const text = await readFile(join(RECIPES, name + ".md"), "utf8");
  const framework = values.all ? null : pickFramework(values.framework);
  console.log(framework ? recipeFor(text, framework, name) : text);
}

async function initCommand(args: string[]) {
  const { values } = parseArgs({
    args,
    options: { claude: { type: "boolean" }, cursor: { type: "boolean" }, codex: { type: "boolean" }, global: { type: "boolean" } },
  });
  const project = process.cwd();
  const chosen = values.claude || values.cursor || values.codex;
  const targets = chosen ? { claude: values.claude, cursor: values.cursor, codex: values.codex } : defaultTargets(project);
  if (values.global) {
    if (values.cursor || values.codex) throw new UsageError("--global is for the Claude Code skill only. Cursor rules and AGENTS.md belong to a project.");
    Object.assign(targets, { claude: true, cursor: false, codex: false });
  }
  const steps = await init(project, ROOT, { ...targets, globalSkills: values.global ? join(homedir(), ".claude", "skills") : undefined });
  for (const step of steps) console.log(`  ${step.result.padEnd(9)} ${step.file}  (${step.what})`);
  const framework = detectFramework(project);
  const serve = framework && productionServe(framework, project);
  console.log("");
  if (framework) console.log(`Framework: ${framework.name}. Recipes will show its fixes.`);
  else console.log("No framework found in this folder. Add --framework <id> to audit and recipe if you use one.");
  if (serve) console.log(`Measure the production build, not the dev server:\n  ${serve.command}\n  npx vitalsfix audit ${serve.url}`);
  console.log(`\nDone. Start your production build, then ask your agent: "make this site faster".`);
  if (!chosen && !values.global) console.log("Using Cursor or Codex too? Run: npx vitalsfix init --cursor --codex");
}

class UsageError extends Error {}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === "help" || command === "--help" || command === "-h") return console.log(HELP);
  if (command === "--version" || command === "-v") {
    const pkg = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
    return console.log(pkg.version);
  }
  if (rest.includes("--help") || rest.includes("-h")) return console.log(HELP);
  if (command === "init") return initCommand(rest);
  if (command === "audit") return audit(rest);
  if (command === "compare") return compareCommand(rest);
  if (command === "look") return look(rest);
  if (command === "recipe") return recipe(rest);
  if (/^https?:\/\//i.test(command) || isBareLocalAddress(command)) throw new UsageError(`To measure a page: vitalsfix audit ${command}`);
  const close = closest(command, ["init", "audit", "compare", "look", "recipe", "help"]);
  throw new UsageError(`Unknown command "${command}".${close ? ` Did you mean ${close}?` : ""} Run vitalsfix help to see the commands.`);
}

/** Node's message for an option that doesn't exist talks about "--" and positional arguments; say what to type. */
function optionProblem(error: unknown): UsageError | undefined {
  const { code, message } = error as { code?: string; message: string };
  if (code !== "ERR_PARSE_ARGS_UNKNOWN_OPTION") return undefined;
  const typed = /'(-[^']*)'/.exec(message)?.[1] ?? "";
  const known = [...new Set([...HELP.matchAll(/--([a-z]+)/g)].map((m) => m[1]))];
  const close = closest(typed.replace(/^-+/, ""), known);
  return new UsageError(`Unknown option ${typed}.${close && "--" + close !== typed ? ` Did you mean --${close}?` : ""} Run vitalsfix help to see the options.`);
}

main().catch((thrown: unknown) => {
  const error = optionProblem(thrown) ?? thrown;
  console.error(error instanceof UsageError ? error.message : `vitalsfix failed: ${(error as Error).message}`);
  process.exitCode = 2;
});
