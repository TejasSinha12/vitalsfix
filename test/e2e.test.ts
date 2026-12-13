import type { Server } from "node:http";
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
