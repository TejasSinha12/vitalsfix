import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toReport } from "../src/findings.js";
import { measure } from "../src/lighthouse.js";
import { requestsOf } from "../src/prefetch.js";
import { checkPageHtml } from "../src/rendering.js";
// @ts-expect-error plain JS test helper
import { serve } from "./fixtures/serve.mjs";

// Runs real Lighthouse in headless Chrome against the slow test site. Needs Chrome; skip with VITALSFIX_SKIP_E2E=1.
describe.skipIf(process.env.VITALSFIX_SKIP_E2E)("end to end on the slow test site", () => {
  let server: Server;
  let url: string;
  beforeAll(async () => {
    server = await serve(0);
    const address = server.address() as { port: number };
    url = `http://127.0.0.1:${address.port}/`;
  });
  afterAll(() => new Promise<void>((done) => server.close(() => done())));

  it("measures the page and finds its oversized images and blocking files", async () => {
    const lhr = await measure(url);
    const report = toReport(lhr);
    expect(report.score).toBeLessThan(90);
    // measured in the same run, for hydration.ts
    expect(lhr.audits["errors-in-console"]).toBeDefined();
    const checks = report.findings.map((f) => f.check);
    expect(checks).toContain("image-delivery-insight");
    expect(checks).toContain("render-blocking-insight");
    // the hero image is in the HTML the server sends
    await checkPageHtml(report, url, requestsOf(lhr));
    expect(report.lcp?.inHtml).toBe(true);
    // the page prefetches app.html in its head, and Chrome downloads it while the page loads
    const prefetch = report.findings.find((f) => f.check === "early-prefetch");
    expect(prefetch?.items[0].url).toBe(new URL("/app.html", url).href);
    // it preloads two fonts, and only the regular one draws text (the italic one has none to draw)
    const preload = report.findings.find((f) => f.check === "unused-preload");
    expect(preload?.items.map((i) => i.url)).toEqual([new URL("/blocky-italic.ttf", url).href]);
    expect(preload?.items[0].note).toContain("no text on this page uses this font");
  }, 120_000);
});

describe.skipIf(process.env.VITALSFIX_SKIP_E2E)("a page that JavaScript draws, measured with a slowed connection", () => {
  it("counts the wait for the script, which takes over a second on slow 4G", async () => {
    // random letters, so 250 KB stay 250 KB: 1.4 s at the 1,475 kbit/s Chrome is slowed to
    const letters = Array.from({ length: 250_000 }, (_, i) => String.fromCharCode(97 + ((i * 7919 + (i >> 3)) % 26))).join("");
    const server = createServer((req, res) => {
      if (req.url === "/app.js") return void res.writeHead(200, { "content-type": "text/javascript" }).end(`"${letters}";document.body.innerHTML = "<h1>Drawn by JavaScript</h1>"`);
      res.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><title>x</title><body><script type="module" src="/app.js"></script>');
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const report = toReport(await measure(`http://127.0.0.1:${(server.address() as { port: number }).port}/`, { throttled: true }));
      expect(report.metrics.fcp).toBeGreaterThan(1400);
    } finally {
      server.close();
    }
  }, 120_000);
});

describe.skipIf(process.env.VITALSFIX_SKIP_E2E)("a page that can't be measured among others", () => {
  it("doesn't throw away the other pages' reports", async () => {
    let asked = 0;
    // /broken answers the check before the audit, then drops every connection
    const server = createServer((req, res) => {
      if (req.url === "/broken" && ++asked > 1) return void req.socket.destroy();
      if (req.url === "/gone") return void res.writeHead(404).end();
      res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>x</title><h1>Hello</h1>");
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const dir = await mkdtemp(join(tmpdir(), "vitalsfix-failed-"));
    // from an audit of other pages, which compare would take for this one's
    await mkdir(join(dir, ".vitalsfix", "last"), { recursive: true });
    await writeFile(join(dir, ".vitalsfix", "last", "old.json"), "{}");
    try {
      await writeFile(join(dir, "pages.txt"), `${origin}/gone\n`);
      const child = spawn("node", [new URL("../dist/cli.js", import.meta.url).pathname, "audit", `${origin}/broken`, `${origin}/broken/`, "--pages", "pages.txt", "--json"], { cwd: dir });
      let out = "";
      child.stdout.on("data", (text) => (out += text));
      const code = await new Promise((done) => child.on("close", done));
      expect(code).toBe(2);
      const result = JSON.parse(out) as { pages: { page: string }[]; failed: { url: string }[] };
      expect(result.pages.map((p) => p.page)).toEqual(["broken-2"]);
      expect(result.failed.map((f) => f.url)).toEqual([`${origin}/gone`, `${origin}/broken`]);
      expect(await readdir(join(dir, ".vitalsfix", "last"))).toEqual(["broken-2.json"]);
    } finally {
      server.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
