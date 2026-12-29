import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pageLookLines, compareLooks, type Look } from "../src/look.js";

const at = (y: number, path = "/"): Look => ({ url: `http://127.0.0.1:5300${path}`, screens: [{ screen: "phone", height: 900, boxes: { '"Title"': [0, y, 300, 40] }, broken: [] }] });

function cli(cwd: string, ...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((done) =>
    execFile("node", [new URL("../dist/cli.js", import.meta.url).pathname, "look", ...args], { cwd, encoding: "utf8" }, (error, stdout, stderr) => done({ code: (error?.code as unknown as number) ?? 0, stdout, stderr })));
}

describe("pageLookLines", () => {
  it("shows only the pages that look different, then how many", () => {
    const same = { page: "home", diffs: compareLooks(at(10), at(10)) };
    const moved = { page: "blog", diffs: compareLooks(at(10), at(60)) };
    expect(pageLookLines([same, moved])).toEqual(["blog", "  Phone: looks different", '    moved: "Title" 50 px down', "", "1 of 2 pages looks different"]);
    expect(pageLookLines([same, same])).toEqual(["All 2 pages look the same: every text and picture has the same place, size and color"]);
  });
});

describe("vitalsfix look with several pages", () => {
  it("compares two folders by page name, and exits with 2 when a page is missing", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "vitalsfix-looks-"));
    const save = (folder: string, name: string, look: Look) => {
      mkdirSync(join(cwd, folder), { recursive: true });
      writeFileSync(join(cwd, folder, name), JSON.stringify(look));
    };
    try {
      for (const name of ["home.json", "blog.json"]) save("before", name, at(10));
      save("after", "home.json", at(10));
      const incomplete = await cli(cwd, "before", "after");
      expect(incomplete).toMatchObject({ code: 2 });
      expect(incomplete.stdout).toContain("Not compared: blog");
      save("after", "blog.json", at(60));
      expect(await cli(cwd, "before", "after")).toMatchObject({ code: 1 });
      expect((await cli(cwd, "before")).stderr).toContain("Give the address to compare with too");
      expect((await cli(cwd, "before", "before/home.json")).code).toBe(2);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("doesn't compare a dark look with a light one", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "vitalsfix-looks-"));
    try {
      writeFileSync(join(cwd, "light.json"), JSON.stringify(at(10)));
      writeFileSync(join(cwd, "dark.json"), JSON.stringify({ ...at(10), dark: true }));
      expect(await cli(cwd, "light.json", "dark.json")).toMatchObject({ code: 2, stdout: "", stderr: expect.stringContaining("saved in dark mode and one in light mode") });
      expect(await cli(cwd, "light.json", "http://127.0.0.1:9/", "--dark")).toMatchObject({ code: 2, stderr: expect.stringContaining("Note both in the same mode") });
      expect(await cli(cwd, "dark.json", "dark.json")).toMatchObject({ code: 0 });
      for (const [folder, dark] of [["a", true], ["b", false]] as const) {
        mkdirSync(join(cwd, folder));
        writeFileSync(join(cwd, folder, "home.json"), JSON.stringify({ ...at(10), ...(dark ? { dark } : {}) }));
      }
      expect(await cli(cwd, "a", "b")).toMatchObject({ code: 2, stderr: expect.stringContaining("Note both in the same mode") });
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("notes the sitemap's pages, then finds the one that changed on a build at another address", async () => {
    let fixed = false;
    const serve = async () => {
      const server = createServer((req, res) => {
        if (req.url === "/sitemap.xml") return void res.writeHead(200, { "content-type": "application/xml" }).end("<urlset><url><loc>https://example.com/</loc></url><url><loc>https://example.com/blog/</loc></url></urlset>");
        if (req.url !== "/" && req.url !== "/blog/") return void res.writeHead(404).end();
        const color = fixed && req.url === "/blog/" ? "#f00" : "#000";
        res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><meta name="viewport" content="width=device-width"><h1 style="color:${color}">Page ${req.url}</h1>`);
      });
      await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
      return { server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
    };
    const [one, two] = [await serve(), await serve()];
    const cwd = mkdtempSync(join(tmpdir(), "vitalsfix-looks-"));
    try {
      const noted = await cli(cwd, "--sitemap", one.url);
      expect(noted.stdout).toContain("Saved 2 pages to .vitalsfix/look/ (home.json, blog.json)");
      expect(readdirSync(join(cwd, ".vitalsfix/look")).sort()).toEqual(["blog.json", "home.json"]);
      fixed = true;
      const compared = await cli(cwd, ".vitalsfix/look", two.url);
      expect(compared.code).toBe(1);
      expect(compared.stdout).toContain('other color or weight: "Page /blog/" text #000000 -> #ff0000');
      expect(compared.stdout).toContain("1 of 2 pages looks different");
    } finally {
      rmSync(cwd, { recursive: true, force: true });
      for (const { server } of [one, two]) await new Promise<void>((done) => server.close(() => done()));
    }
  }, 90_000);
});
