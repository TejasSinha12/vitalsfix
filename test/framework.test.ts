import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { detectFramework, frameworkById, productionServe } from "../src/framework.js";

const dirs: string[] = [];
function project(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "vitalsfix-"));
  dirs.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}
const pkg = (deps: Record<string, string>, dev: Record<string, string> = {}) => JSON.stringify({ dependencies: deps, devDependencies: dev });
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("detectFramework", () => {
  it("finds Next.js", () => {
    expect(detectFramework(project({ "package.json": pkg({ next: "15", react: "19" }) }))).toEqual({
      id: "next", name: "Next.js", labels: ["Next.js"],
    });
  });

  it("prefers the meta-framework over Vite, which it is built on", () => {
    expect(detectFramework(project({ "package.json": pkg({ nuxt: "4", vue: "3" }, { vite: "7" }) }))!.id).toBe("nuxt");
    expect(detectFramework(project({ "package.json": pkg({}, { "@sveltejs/kit": "2", svelte: "5", vite: "7" }) }))!.id).toBe("sveltekit");
    expect(detectFramework(project({ "package.json": pkg({ astro: "5" }) }))!.id).toBe("astro");
  });

  it("finds a Vite app and its UI library from devDependencies", () => {
    expect(detectFramework(project({ "package.json": pkg({ vue: "3" }, { vite: "7" }) }))).toMatchObject({ id: "vite", labels: ["Vite", "Vue"] });
  });

  it("finds a Create React App project and gives it the React fixes", () => {
    const framework = detectFramework(project({ "package.json": pkg({ react: "^17.0.2", "react-scripts": "5.0.0" }) }));
    expect(framework?.id).toBe("cra");
    expect(framework?.name).toBe("Create React App");
    expect(framework?.labels).toContain("React");
  });

  it("finds Eleventy, even when it also uses Vite, and gives it the plain HTML fixes too", () => {
    const framework = detectFramework(project({ "package.json": pkg({}, { "@11ty/eleventy": "^3.1.8", "@11ty/eleventy-plugin-vite": "6", vite: "7" }) }));
    expect(framework).toEqual({ id: "eleventy", name: "Eleventy", labels: ["Eleventy", "plain HTML"] });
  });

  it("finds WordPress sites and themes", () => {
    expect(detectFramework(project({ "wp-config.php": "<?php" }))!.id).toBe("wordpress");
    expect(detectFramework(project({ "style.css": "/* Theme Name: x */", "functions.php": "<?php" }))!.id).toBe("wordpress");
  });

  it("falls back to plain HTML, then to nothing", () => {
    expect(detectFramework(project({ "index.html": "<!doctype html>" }))!.id).toBe("html");
    expect(detectFramework(project({ "package.json": pkg({ express: "5" }) }))).toBeNull();
    expect(detectFramework(project({ "package.json": "{ broken" }))).toBeNull();
  });
});

describe("frameworkById", () => {
  it("knows every framework the recipes cover, and nothing else", () => {
    expect(frameworkById("astro")!.name).toBe("Astro");
    expect(frameworkById("wordpress")!.labels).toEqual(["WordPress"]);
    expect(frameworkById("rails")).toBeNull();
  });
});

describe("productionServe", () => {
  it("gives a production build and server for each JavaScript framework", () => {
    for (const id of ["next", "nuxt", "astro", "sveltekit", "vite", "cra"]) {
      const serve = productionServe(frameworkById(id)!);
      expect(serve?.command, id).toMatch(/^npm run build && /);
      expect(serve?.command, id).not.toMatch(/\bdev\b/);
      expect(serve?.url, id).toMatch(/^http:\/\/localhost:\d+$/);
    }
    expect(productionServe(frameworkById("astro")!)?.url).toBe("http://localhost:4321");
    // CRA builds to build/, and its app routes need the single-page fallback
    expect(productionServe(frameworkById("cra")!)?.command).toContain("serve -s build");
  });

  it("builds Eleventy and serves its _site folder", () => {
    expect(productionServe(frameworkById("eleventy")!)).toEqual({ command: "npx @11ty/eleventy && npx serve _site", url: "http://localhost:3000" });
  });

  it("serves plain HTML as files and leaves WordPress to its own server", () => {
    expect(productionServe(frameworkById("html")!)?.command).toBe("npx serve .");
    expect(productionServe(frameworkById("wordpress")!)).toBeNull();
  });
});
