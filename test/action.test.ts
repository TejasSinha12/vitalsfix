import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import type { Report } from "../src/findings.js";
import { auditArgs, budgetErrors, lowestScore, splitArgs, untilAnswers } from "../src/action.js";

describe("the GitHub Action", () => {
  it("turns its inputs into an audit", () => {
    expect(auditArgs({ VITALSFIX_URL: "http://localhost:3000", VITALSFIX_RUNS: "3", VITALSFIX_BUDGET: "", VITALSFIX_ARGS: "" }, "/tmp/x")).toEqual({
      args: ["audit", "http://localhost:3000", "--runs", "3", "--out", "/tmp/x/report.json", "--markdown"], out: "/tmp/x/report.json", url: "http://localhost:3000", budget: "",
    });
    const { args } = auditArgs({ VITALSFIX_URL: "http://a/", VITALSFIX_BUDGET: "score=90,lcp=2.5s", VITALSFIX_ARGS: "--desktop --throttled" }, "/tmp/x");
    expect(args.slice(-4)).toEqual(["--budget", "score=90,lcp=2.5s", "--desktop", "--throttled"]);
  });

  it("saves a folder when there are several pages, however they are given", () => {
    expect(auditArgs({ VITALSFIX_URL: "http://a/\n  http://a/blog/\n" }, "/t")).toMatchObject({ out: "/t/report", url: "http://a/" });
    expect(auditArgs({ VITALSFIX_URL: "http://a/", VITALSFIX_ARGS: "--sitemap http://a/ --limit 3" }, "/t").out).toBe("/t/report");
    expect(auditArgs({ VITALSFIX_URL: "http://a http://a/" }, "/t").out).toBe("/t/report.json");
    expect(() => auditArgs({ VITALSFIX_URL: " " }, "/t")).toThrow("url: http://localhost:3000");
  });

  it("takes one limit per line", () => {
    expect(auditArgs({ VITALSFIX_URL: "http://a/", VITALSFIX_BUDGET: "score=90\n  lcp=2.5s,\n\njs=300kb\n" }, "/t").args.slice(-2)).toEqual(["--budget", "score=90,lcp=2.5s,js=300kb"]);
    expect(auditArgs({ VITALSFIX_URL: "http://a/", VITALSFIX_BUDGET: "\n" }, "/t").args).not.toContain("--budget");
  });

  it("keeps quoted options together", () => {
    expect(splitArgs(`--framework "plain html" --out='a b' --dark`)).toEqual(["--framework", "plain html", "--out=a b", "--dark"]);
    expect(splitArgs("")).toEqual([]);
  });

  it("waits for a server that needs a moment, and says so when none comes", async () => {
    const server = createServer((_, res) => res.end("ok"));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as { port: number };
    await new Promise<void>((done) => server.close(() => done()));
    setTimeout(() => server.listen(port, "127.0.0.1"), 400);
    await untilAnswers(`http://127.0.0.1:${port}/`, 5);
    await new Promise<void>((done) => server.close(() => done()));
    await expect(untilAnswers(`http://127.0.0.1:${port}/`, 0.2)).rejects.toThrow("Start the site's server first");
  });

  it("reports the lowest score, without pages that have none", () => {
    expect(lowestScore([{ score: 98 }, { score: 71 }, { score: 0, noScore: true }])).toBe(71);
    expect(lowestScore([{ score: 0, noScore: true }])).toBeUndefined();
  });

  it("says at the top of the job which page is over which limit", () => {
    const page = (url: string, score: number, lcp: number) => ({ url, score, metrics: { lcp }, findings: [] }) as unknown as Report;
    expect(budgetErrors([page("http://a/", 95, 1900), page("http://a/100%25/", 71, 4100)], "score=90,lcp=2.5s")).toEqual([
      "::error title=Over the speed budget::http://a/100%2525/: Score 71, needs at least 90; Largest paint (LCP) 4.1 s, limit 2.5 s",
    ]);
    expect(budgetErrors([page("http://a/", 10, 1)], "")).toEqual([]);
  });

  it("has every input it reads in action.yml", () => {
    const yml = readFileSync("action.yml", "utf8");
    const inputs = [...yml.split("\noutputs:")[0].matchAll(/^  ([\w-]+):$/gm)].map((m) => m[1]);
    expect(inputs).toEqual(["url", "serve", "wait", "runs", "budget", "args", "working-directory"]);
    for (const name of inputs) expect(yml, name).toContain(`\${{ inputs.${name} }}`);
    for (const [name] of readFileSync("src/action.ts", "utf8").matchAll(/VITALSFIX_[A-Z]+/g)) expect(yml, name).toContain(`${name}:`);
  });
});
