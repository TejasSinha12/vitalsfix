import type { LaunchedChrome, Options } from "chrome-launcher";
import { describe, expect, it } from "vitest";
import { launchChrome } from "../src/lighthouse.js";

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

  it("gives up with a clear message after the last try", async () => {
    await expect(launchChrome(async () => Promise.reject(new Error("no Chrome")), 2)).rejects.toThrow(
      "Chrome did not start (tried 2 times): no Chrome",
    );
  });
});
