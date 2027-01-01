import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { compareLooks, lookLines, looksDifferent, takeLook, type Look } from "../src/look.js";

type Boxes = Look["screens"][number]["boxes"];
const page = (boxes: Boxes, height = 4257, broken: string[] = []): Look => ({ url: "http://127.0.0.1:5300/", screens: [{ screen: "desktop", height, boxes, broken }] });

describe("compareLooks", () => {
  // Start Bootstrap's Grayscale: ipad.png (1650 px wide, no width in the HTML) replaced by an 800 px WebP
  const before = page({ "#about": [0, 940, 1335, 669], "image ipad": [145, 1347, 1044, 295], '"Shoreline"': [927, 1909, 372, 26] });
  it("names the picture that is drawn smaller, and what it moved", () => {
    const after = page({ "#about": [0, 940, 1335, 600], "image ipad": [267, 1347, 800, 226], '"Shoreline"': [927, 1840, 372, 26] }, 4188);
    expect(lookLines(compareLooks(before, after))).toEqual([
      "Desktop: looks different, the page is 69 px shorter",
      "  other size, from the top down: #about 1335x669 -> 1335x600, image ipad 1044x295 -> 800x226",
      '  moved: "Shoreline" 69 px up',
    ]);
  });

  it("allows a pixel of rounding, and a new element that moves nothing", () => {
    const after = page({ "#about": [0, 940, 1335, 670], "image ipad": [145, 1347, 1044, 296], '"Shoreline"': [927, 1910, 372, 26], "image bg-signup": [0, 3000, 1350, 500] }, 4258);
    const diffs = compareLooks(before, after);
    expect(diffs.map(looksDifferent)).toEqual([false]);
    expect(diffs[0].added).toEqual(["image bg-signup"]);
  });

  it("knows a picture under another file name, in the same place or in the same order", () => {
    const { "image ipad": box, ...rest } = before.screens[0].boxes;
    expect(compareLooks(before, page({ ...rest, "image tablet": box, "image new": [0, 3000, 1350, 500] })).map(looksDifferent)).toEqual([false]);
    const [smaller] = compareLooks(before, page({ ...rest, "image tablet": [267, 1347, 800, 226] }));
    expect(smaller).toMatchObject({ gone: [], added: [], resized: [{ name: "image ipad" }] });
  });

  it("knows an element whose id is made up anew on every load by its place", () => {
    const slider = (id: string, y = 500) => page({ "#about": [0, 940, 1335, 669], [id]: [0, y, 1335, 400] });
    expect(compareLooks(slider("#swiper-wrapper-10d8f2c81a"), slider("#swiper-wrapper-77b10c9e5f")).map((d) => [looksDifferent(d), d.added])).toEqual([[false, []]]);
    expect(compareLooks(slider("#swiper-wrapper-10d8f2c81a"), slider("#swiper-wrapper-77b10c9e5f", 560))[0].gone).toEqual(["#swiper-wrapper-10d8f2c81a"]);
  });

  it("says what is gone and which pictures stopped loading", () => {
    const { '"Shoreline"': _, ...rest } = before.screens[0].boxes;
    const lines = lookLines(compareLooks(before, page(rest, 4257, ["image ipad"])));
    expect(lines.slice(1)).toEqual(["  pictures that don't load: image ipad", '  not found any more: "Shoreline"']);
  });

  it("says when a text lost its color or weight, and lets rounding and old saved looks pass", () => {
    const styled = (color: number[], weight = "700") => {
      const look = page(before.screens[0].boxes);
      look.screens[0].styles = { '"Shoreline"': { color, background: [0, 0, 0, 0], weight } };
      return look;
    };
    const white = styled([255, 255, 255, 255]);
    expect(lookLines(compareLooks(white, styled([33, 37, 41, 255], "400")))).toEqual(["Desktop: looks different", '  other color or weight: "Shoreline" text #ffffff -> #212529, weight 700 -> 400']);
    expect(compareLooks(white, styled([254, 255, 253, 255])).map(looksDifferent)).toEqual([false]);
    expect(compareLooks(before, white).map(looksDifferent)).toEqual([false]);
  });
});

describe("gradients", () => {
  const css = (style: string) => `<!doctype html><style>${style}</style><header><h1>Hello there</h1></header><p id="n">Text here</p>`;
  let html = "";
  const at = async (style: string) => {
    html = css(style);
    const server = createServer((_req, res) => void res.writeHead(200, { "content-type": "text/html" }).end(html));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      return await takeLook(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
    } finally {
      await new Promise<void>((done) => server.close(() => done()));
    }
  };

  it("says when one lost its colors or is gone, and takes a rewritten one for the same", async () => {
    const before = await at("header { background: linear-gradient(to bottom, #fff 0%, hsl(0 100% 50%) 100%) } #n { background: radial-gradient(red, blue) }");
    expect(before.screens[0].styles!["<header> with a gradient"].gradients).toEqual([{ kind: "linear-gradient", colors: [[255, 255, 255, 255], [255, 0, 0, 255]] }]);
    // as a minifier writes it
    const same = await at("header{background:linear-gradient(#fff,red)}#n{background:radial-gradient(red,#00f)}");
    expect(compareLooks(before, same).map(looksDifferent)).toEqual([false, false]);
    const lost = lookLines(compareLooks(before, await at("header { background: linear-gradient(#fff, #000) }")));
    expect(lost.join("\n")).toContain("<header> with a gradient linear-gradient #ffffff #ff0000 -> linear-gradient #ffffff #000000, #n radial-gradient #ff0000 #0000ff -> none");
    expect(lookLines(compareLooks(before, await at(""))).join("\n")).toContain("not found any more: <header> with a gradient");
    // a look saved before gradients were noted
    const old = { ...before, gradients: undefined };
    expect(compareLooks(old, await at("header { background: linear-gradient(#fff, red) } #n { background: linear-gradient(red, blue) }")).map(looksDifferent)).toEqual([false, false]);
  }, 90_000);
});

describe("videos and form fields", () => {
  it("are noted by what they show", async () => {
    const html = `<!doctype html><meta name="viewport" content="width=device-width"><style>* { margin: 0 } input { width: 200px; height: 40px; color: #123456 }</style>
      <video poster="/tour.jpg" width="320" height="180"></video><input placeholder="Your email"><input type="submit" value="Send"><input type="hidden" name="token"><select name="country"><option>India</option></select>`;
    const server = createServer((req, res) => void (req.url === "/" ? res.writeHead(200, { "content-type": "text/html" }).end(html) : res.writeHead(404).end()));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const [phone] = (await takeLook(`http://127.0.0.1:${(server.address() as { port: number }).port}/`)).screens;
      expect(Object.keys(phone.boxes)).toEqual(["video tour", "field Your email", "field Send", "field country"]);
      expect(phone.boxes["video tour"].slice(2)).toEqual([320, 180]);
      expect(phone.styles!["field Your email"].color).toEqual([18, 52, 86, 255]);
    } finally {
      await new Promise<void>((done) => server.close(() => done()));
    }
  }, 60_000);
});

describe("vitalsfix look", () => {
  it("leaves out what --ignore names, also when comparing", async () => {
    let n = 0;
    const server = createServer((_req, res) => void res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><h1>Hello there</h1><div class="ad" style="height:90px"><p>Offer number ${++n}</p></div><p>The end</p>`));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const cwd = mkdtempSync(join(tmpdir(), "vitalsfix-ignore-"));
    const look = (...args: string[]) => new Promise<{ code: unknown; out: string }>((done) => execFile("node", [new URL("../dist/cli.js", import.meta.url).pathname, "look", ...args], { cwd, encoding: "utf8" }, (error, stdout, stderr) => done({ code: error?.code ?? 0, out: stdout + stderr })));
    try {
      const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
      await Promise.all([look(url, "--out", "all.json"), look(url, "--ignore", ".ad", "--out", "some.json")]);
      const saved = JSON.parse(readFileSync(join(cwd, "some.json"), "utf8")) as Look;
      expect([saved.ignore, Object.keys(saved.screens[0].boxes)]).toEqual([[".ad"], ['"Hello there"', '"The end"']]);
      const [all, some, mixed, bad] = await Promise.all([look("all.json", url), look("some.json", url), look("all.json", "some.json"), look(url, "--ignore", "..ad")]);
      expect([all.code, some.code]).toEqual([1, 0]);
      expect(mixed).toMatchObject({ code: 2, out: expect.stringContaining("other --ignore parts") });
      expect(bad.code).toBe(2);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
      await new Promise<void>((done) => server.close(() => done()));
    }
  }, 90_000);

  it("notes the dark version when asked, and compares it with the dark version", async () => {
    let color = "#eee";
    const server = createServer((_req, res) => void res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><style>@media (prefers-color-scheme: dark) { h1 { color: ${color} } }</style><h1>Hello there</h1>`));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const cwd = mkdtempSync(join(tmpdir(), "vitalsfix-dark-"));
    const look = (...args: string[]) => new Promise<{ code: unknown; stdout: string }>((done) => execFile("node", [new URL("../dist/cli.js", import.meta.url).pathname, "look", ...args], { cwd, encoding: "utf8" }, (error, stdout) => done({ code: error?.code ?? 0, stdout })));
    try {
      const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
      await Promise.all([look(url, "--dark", "--out", "dark.json"), look(url, "--out", "light.json")]);
      expect(JSON.parse(readFileSync(join(cwd, "dark.json"), "utf8")).dark).toBe(true);
      color = "#111";
      const [dark, light] = await Promise.all([look("dark.json", url), look("light.json", url)]);
      expect(dark).toMatchObject({ code: 1, stdout: expect.stringContaining('"Hello there" text #eeeeee -> #111111') });
      expect(light.code).toBe(0);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
      await new Promise<void>((done) => server.close(() => done()));
    }
  }, 90_000);

  it("notes a page, then finds the picture that got smaller, with exit code 1", async () => {
    const svg = (width: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width / 2}"/>`;
    let fixed = false;
    const server = createServer((req, res) => {
      if (req.url?.endsWith(".svg")) return void res.writeHead(200, { "content-type": "image/svg+xml" }).end(svg(req.url.includes("300w") ? 300 : 1200));
      res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><meta name="viewport" content="width=device-width"><h1 style="color:${fixed ? "#fff" : "oklch(0 0 0)"}">Hello there</h1>
        <img style="max-width:100%;display:block" loading="lazy" src="/${fixed ? "photo-300w.svg" : "photo.svg"}" alt=""><p>Below the photo</p>
        <b id="n">0</b><script>let n = 0; const t = setInterval(() => { n += 50; document.getElementById("n").textContent = n + " users"; if (n === 1500) clearInterval(t); }, 100)</script>`);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const cwd = mkdtempSync(join(tmpdir(), "vitalsfix-look-"));
    const cli = (...args: string[]) => promisify(execFile)("node", [new URL("../dist/cli.js", import.meta.url).pathname, "look", ...args], { cwd, encoding: "utf8" });
    try {
      const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
      expect((await cli(url)).stdout).toContain("Saved to .vitalsfix/look.json: 5 texts and pictures on a phone, 5 texts and pictures on a desktop.");
      // the number counts up for 3 seconds: noted when it has stopped
      expect(readFileSync(join(cwd, ".vitalsfix/look.json"), "utf8")).toContain('1500 users');
      expect((await cli(".vitalsfix/look.json", url)).stdout).toContain("Phone: every text and picture has the same place, size and color");
      fixed = true;
      const failed = await cli(".vitalsfix/look.json", url).then(() => undefined, (error: { code: number; stdout: string }) => error);
      expect(failed?.code).toBe(1);
      expect(failed?.stdout).toContain("image photo 1200x600 -> 300x150");
      expect(failed?.stdout).toContain('other color or weight: "Hello there" text #000000 -> #ffffff');
      expect(failed?.stdout).toContain('moved: "Below the photo" 450 px up');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
      await new Promise<void>((done) => server.close(() => done()));
    }
  }, 90_000);
});
