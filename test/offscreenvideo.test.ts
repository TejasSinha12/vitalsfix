import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { findVideos, needsVideoCheck, offscreenVideoFinding, type Video } from "../src/offscreenvideo.js";
import type { PageRequest } from "../src/prefetch.js";

const at = (file: string) => `http://127.0.0.1:5300/${file}`;
const video = (file: string, top: number, starts?: Video["starts"]): Video => ({ url: at(file), top, ...(starts ? { starts } : {}) });
const request = (file: string, transferSize: number): PageRequest => ({ url: at(file), resourceType: "Media", transferSize });
const MB = 1024 * 1024;

describe("offscreenVideoFinding", () => {
  it("lists videos that download before they are seen, with all the pieces they came in", () => {
    const finding = offscreenVideoFinding([video("tour.mp4", 3200, "autoplay"), video("talk.mp4", 2000, "preload")], [request("tour.mp4", 0.2 * MB), request("tour.mp4", 2.8 * MB), request("talk.mp4", 0.5 * MB)], "mobile")!;
    expect(finding).toMatchObject({ check: "offscreen-videos", recipe: "page-weight", detail: "2 videos, 3.5 MB while the page loads", impact: 500 });
    expect(finding.items).toEqual([
      { url: at("tour.mp4"), note: "2377 px below the first screen, plays by itself: start it when it comes into view", bytes: 3 * MB },
      { url: at("talk.mp4"), note: '1177 px below the first screen, has preload="auto": use preload="none" and a poster', bytes: 0.5 * MB },
    ]);
  });

  it("leaves out videos on the first screen, small ones, and ones that wait for the visitor", () => {
    const requests = [request("a.mp4", 3 * MB), request("b.mp4", 5000)];
    expect(offscreenVideoFinding([video("a.mp4", 100, "autoplay")], requests, "mobile")).toBeUndefined();
    expect(offscreenVideoFinding([video("a.mp4", 100), video("a.mp4", 3000, "autoplay")], requests, "mobile")).toBeUndefined();
    expect(offscreenVideoFinding([video("a.mp4", 3000)], requests, "mobile")).toBeUndefined();
    expect(offscreenVideoFinding([video("b.mp4", 3000, "autoplay")], requests, "mobile")).toBeUndefined();
    expect(needsVideoCheck(requests)).toBe(true);
    expect(needsVideoCheck([request("b.mp4", 5000), { url: at("x.png"), resourceType: "Image", transferSize: MB }])).toBe(false);
  });
});

describe("findVideos", () => {
  it("reads from a page in Chrome where each video is and whether it starts by itself", async () => {
    const page = `<!doctype html><title>x</title><style>video{display:block;width:300px;height:100px}p{height:2000px}</style>
      <video src="/hero.mp4" autoplay muted></video><p>text</p><video src="/loop.mp4#t=0.1" autoplay muted></video><video src="/talk.mp4" preload="auto"></video>
      <video src="/wait.mp4" preload="none"></video><video src="/plain.mp4"></video><video src="/hidden.mp4" autoplay muted style="display:none"></video><video></video>`;
    const server = createServer((req, res) => {
      if (req.url === "/") return res.writeHead(200, { "content-type": "text/html" }).end(page);
      res.writeHead(404).end();
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
      const found = (await findVideos(url)).map((v) => [v.url.replace(url, ""), v.starts, v.top > 1000]);
      expect(found).toEqual([["hero.mp4", "autoplay", false], ["loop.mp4", "autoplay", true], ["talk.mp4", "preload", true], ["wait.mp4", undefined, true], ["plain.mp4", undefined, true]]);
    } finally {
      server.close();
    }
  }, 60_000);
});
