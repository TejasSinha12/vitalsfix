import type { Page } from "puppeteer-core";
import { blockPatterns, launchChrome, type PageOptions } from "./lighthouse.js";

/** The screen Lighthouse measures with, so an extra load sees the same layout. */
export function screenOf(options: { desktop?: boolean }) {
  return options.desktop ? { width: 1350, height: 940 } : { width: 412, height: 823, deviceScaleFactor: 1.75, isMobile: true };
}

/** Run `work` on a new tab of a fresh headless Chrome, at the size Lighthouse uses, and close Chrome after it. */
export async function withPage<T>(options: PageOptions, work: (page: Page) => Promise<T>): Promise<T> {
  const { default: puppeteer } = await import("puppeteer-core");
  const chrome = await launchChrome(undefined, undefined, options.dark);
  try {
    const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${chrome.port}` });
    try {
      const page = await browser.newPage();
      await page.setViewport(screenOf(options));
      if (options.block?.length) {
        const network = await page.createCDPSession();
        await network.send("Network.enable");
        await network.send("Network.setBlockedURLs", { urls: blockPatterns(options.block) });
      }
      return await work(page);
    } finally {
      await browser.disconnect();
    }
  } finally {
    await chrome.kill();
  }
}
