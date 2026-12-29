import type { LaunchedChrome, Options } from "chrome-launcher";
import { describe, expect, it } from "vitest";
import { withPage } from "../src/browser.js";
import { LoadError, launchChrome, measureRuns, type LighthouseResult } from "../src/lighthouse.js";

const fakeChrome = { port: 9222 } as LaunchedChrome;

describe("launchChrome", () => {
  it("tries again when Chrome is slow to start the first time", async () => {
    let calls = 0;
    const chrome = await launchChrome(async () => {
      calls++;
      if (calls === 1) throw new Error("waiting for dynamic debugging port in chrome-err.log");
      return fakeChrome;
    });
    expect(chrome).toBe(fakeChrome);
    expect(calls).toBe(2);
  });

  it("waits longer than chrome-launcher's default for the debugging port", async () => {
    let seen: Options | undefined;
    await launchChrome(async (opts) => {
      seen = opts;
      return fakeChrome;
    });
    expect(seen?.maxConnectionRetries).toBeGreaterThan(50);
    expect(seen?.chromeFlags).toContain("--headless=new");
  });

  it("shows pages in their light version, whatever the computer is set to, unless the dark one is asked for", async () => {
    const scheme = await withPage({}, (page) => page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches));
    expect(scheme).toBe(false);
    const asked = await withPage({ dark: true }, (page) => page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches));
    expect(asked).toBe(true);
  }, 60_000);

  it("gives up with a clear message after the last try", async () => {
    await expect(launchChrome(async () => Promise.reject(new Error("no Chrome")), 2)).rejects.toThrow(
      "Chrome did not start (tried 2 times): no Chrome",
    );
  });
});

describe("measureRuns", () => {
  const result = { lighthouseVersion: "13.0.0" } as LighthouseResult;
  const noFcp = () => new LoadError("Lighthouse could not load http://127.0.0.1/: The page did not paint any content.", "NO_FCP");

  it("tries a run once more when the page did not paint (NO_FCP), keeping the other runs", async () => {
    let calls = 0;
    const results = await measureRuns("http://127.0.0.1/", 3, {}, async () => {
      calls++;
      if (calls === 2) throw noFcp();
      return result;
    });
    expect(results).toHaveLength(3);
    expect(calls).toBe(4);
  });

  it("stops when the same run fails to paint twice", async () => {
    await expect(measureRuns("http://127.0.0.1/", 3, {}, async () => Promise.reject(noFcp()))).rejects.toThrow("did not paint");
  });

  it("does not try again for other errors", async () => {
    let calls = 0;
    const fail = async () => {
      calls++;
      throw new LoadError("Lighthouse could not load http://127.0.0.1/: 404", "ERRORED_DOCUMENT_REQUEST");
    };
    await expect(measureRuns("http://127.0.0.1/", 3, {}, fail)).rejects.toThrow("404");
    expect(calls).toBe(1);
  });
});
