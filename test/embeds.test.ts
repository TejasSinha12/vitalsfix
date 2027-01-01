import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { type Embed, findEmbeds, mayHaveEmbeds, offscreenEmbedFinding } from "../src/embeds.js";

const KB = 1024;
const embed = (url: string, top: number, kb: number, lazy = false): Embed => ({ url, top, lazy, bytes: kb * KB });

describe("offscreenEmbedFinding", () => {
  it("lists embeds nobody has scrolled to, and says which ones loading=lazy can hold back", () => {
    const finding = offscreenEmbedFinding([embed("https://maps.example/a", 1823, 600), embed("https://video.example/b", 4823, 900)], "mobile")!;
    expect(finding).toMatchObject({ check: "offscreen-embeds", recipe: "third-parties", detail: "2 embeds, 1.5 MB while the page loads" });
    expect(finding.items).toEqual([
      { url: "https://video.example/b", note: '4000 px below the first screen: add loading="lazy"', bytes: 900 * KB },
      { url: "https://maps.example/a", note: '1000 px below the first screen, where loading="lazy" still loads it: load it on a click, or when it comes into view', bytes: 600 * KB },
    ]);
  });

  it("leaves out what is on the first screen, small, or lazy already", () => {
    expect(offscreenEmbedFinding([embed("https://a/", 300, 900), embed("https://b/", 4000, 20), embed("https://c/", 1900, 900, true)], "mobile")).toBeUndefined();
  });

  it("needs a look only when the page has an iframe", () => {
    expect(mayHaveEmbeds("<p>text</p>")).toBe(false);
    expect(mayHaveEmbeds('<IFRAME src="/a"></iframe>')).toBe(true);
  });
});

describe("findEmbeds", () => {
  it("counts what each embed downloads, also from another site and with a frame inside it", async () => {
    const filler = (kb: number) => `/*${"x".repeat(kb * KB)}*/`;
    let other = "";
    const pages: Record<string, () => string> = {
      "/": () => `<!doctype html><title>x</title><script src="/20.js"></script><iframe src="/same" width=300 height=100></iframe>
        <div style="height:2000px"></div><iframe src="${other}/other" width=300 height=100></iframe><iframe src="/hidden" style="display:none"></iframe>`,
      "/same": () => '<script src="/60.js"></script>',
      "/other": () => '<script src="/70.js"></script><iframe src="/inner"></iframe>',
      "/inner": () => '<script src="/30.js"></script>',
      "/hidden": () => '<script src="/90.js"></script>',
    };
    const server = createServer((req, res) => {
      const kb = /^\/(\d+)\.js$/.exec(req.url!)?.[1];
      if (kb) return res.writeHead(200, { "content-type": "text/javascript" }).end(filler(Number(kb)));
      res.writeHead(pages[req.url!] ? 200 : 404, { "content-type": "text/html" }).end(pages[req.url!]?.() ?? "");
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    // another host name on the same computer is another site to Chrome, with a process of its own
    other = `http://localhost:${port}`;
    try {
      const found = (await findEmbeds(`http://127.0.0.1:${port}/`)).map((e) => [new URL(e.url).pathname, Math.floor(e.bytes / KB), e.top > 1900, e.lazy]);
      expect(found).toEqual([["/same", 60, false, false], ["/other", 100, true, false]]);
    } finally {
      server.close();
    }
  }, 60_000);
});
