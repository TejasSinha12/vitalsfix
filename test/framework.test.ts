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

describe("Zola, whose older config.toml looks like Hugo's", () => {
  const config = 'base_url = "https://example.com"\ntheme = "even"\n';
  it("is found with a theme, and Hugo still is", () => {
    const zola = detectFramework(project({ "config.toml": config, "content/_index.md": "", "themes/even/theme.toml": "" }));
    expect(zola?.id).toBe("zola");
    expect(detectFramework(project({ "zola.toml": config }))?.id).toBe("zola");
    expect(detectFramework(project({ "config.toml": 'baseURL = "https://example.com"', "content/_index.md": "", "themes/even/theme.toml": "" }))?.id).toBe("hugo");
  });

  it("is served from the folder its config names", () => {
    expect(productionServe(frameworkById("zola")!, project({ "zola.toml": config }))!.command).toBe("zola build && npx serve public");
    expect(productionServe(frameworkById("zola")!, project({ "zola.toml": config + 'output_dir = "dist/"' }))!.command).toBe("zola build && npx serve dist");
  });
});

describe("Pelican", () => {
  it("is built with the settings for the published site, from and to the folders they name", () => {
    const quickstart = project({ "pelicanconf.py": 'SITENAME = "x"\nPATH = "content"\n', "publishconf.py": "from pelicanconf import *\n", "content/a.md": "" });
    expect(detectFramework(quickstart)?.id).toBe("pelican");
    expect(productionServe(frameworkById("pelican")!, quickstart)!.command).toBe("pelican content -s publishconf.py && npx serve output");
    const own = project({ "pelicanconf.py": "PATH = 'posts'\nOUTPUT_PATH = 'docs/'\n" });
    expect(productionServe(frameworkById("pelican")!, own)!.command).toBe("pelican posts && npx serve docs");
  });
});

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

  it("finds Gatsby and React Router (and Remix, which it replaced) before Vite, which they use", () => {
    expect(detectFramework(project({ "package.json": pkg({ gatsby: "5", react: "18" }) }))).toEqual({ id: "gatsby", name: "Gatsby", labels: ["Gatsby", "React"] });
    expect(detectFramework(project({ "package.json": pkg({ "@react-router/node": "7", react: "19" }, { "@react-router/dev": "7", vite: "7" }) }))!.id).toBe("react-router");
    expect(detectFramework(project({ "package.json": pkg({ "@remix-run/react": "2" }, { "@remix-run/dev": "2", vite: "5" }) }))!.id).toBe("react-router");
    // React Router used as a plain library in a Vite app is still a Vite app
    expect(detectFramework(project({ "package.json": pkg({ "react-router": "7", react: "19" }, { vite: "7" }) }))!.id).toBe("vite");
  });

  it("finds Analog before Angular and Vite, and serves its files when it builds no server", () => {
    const files = { "package.json": pkg({ "@angular/core": "22", "@analogjs/router": "3" }, { "@analogjs/platform": "3", vite: "8" }), "angular.json": "{}" };
    expect(detectFramework(project(files))).toEqual({ id: "analog", name: "Analog", labels: ["Analog"] });
    const command = (config: string) => productionServe(frameworkById("analog")!, project({ ...files, "vite.config.ts": config }))!.command;
    expect(command("plugins: [analog({ prerender: { routes: ['/'] } }), angular(), nitro()]")).toBe("npm run build && node dist/analog/server/index.mjs");
    expect(command("plugins: [\n    analog({\n      static: true,\n    }),\n  ]")).toBe("npm run build && npx serve dist/analog/public");
    expect(command("plugins: [\n    analog({ static: true, prerender: {} }),\n  ]")).toBe("npm run build && npx serve dist/analog/public");
    expect(command("plugins: [\n    analog({\n      // static: true,\n    }),\n  ]")).toContain("server/index.mjs");
  });

  it("finds TanStack Start before Vite, with the UI library the project uses", () => {
    const start = (deps: Record<string, string>) => detectFramework(project({ "package.json": pkg(deps, { vite: "8" }) }));
    const react = start({ "@tanstack/react-start": "1.170.3", "@tanstack/react-router": "1.172.1", react: "19" });
    expect(react).toEqual({ id: "tanstack-start", name: "TanStack Start", labels: ["TanStack Start", "React"] });
    expect(start({ "@tanstack/solid-start": "1", "solid-js": "1" })?.labels).toEqual(["TanStack Start"]);
    // TanStack Router alone is a library in a Vite app
    expect(start({ "@tanstack/react-router": "1", react: "19" })?.id).toBe("vite");
    expect(frameworkById("TanStack Start")?.id).toBe("tanstack-start");
    expect(productionServe(react!)).toEqual({ command: "npm run build && npx vite preview", url: "http://localhost:4173" });
  });

  it("finds Hugo from its config, even with a package.json for Tailwind, and gives it the plain HTML fixes too", () => {
    const hugo = { id: "hugo", name: "Hugo", labels: ["Hugo", "plain HTML"] };
    // like the Hugo docs site: hugo.toml plus a package.json with only Tailwind and Alpine
    expect(detectFramework(project({ "hugo.toml": "title = 'x'", "package.json": pkg({ alpinejs: "3" }, { tailwindcss: "4", vite: "7" }) }))).toEqual(hugo);
    expect(detectFramework(project({ "config/_default/hugo.yaml": "title: x" }))).toEqual(hugo);
    // older sites: config.toml next to content/ and a theme
    expect(detectFramework(project({ "config.toml": "", "content/_index.md": "", "themes/ananke/theme.toml": "" }))).toEqual(hugo);
    // a config.toml alone is not enough
    expect(detectFramework(project({ "config.toml": "", "index.html": "" }))!.id).toBe("html");
  });

  it("finds Jekyll from its config with a Gemfile, its folders or a theme, even with a package.json, and gives it the plain HTML fixes too", () => {
    const jekyll = { id: "jekyll", name: "Jekyll", labels: ["Jekyll", "plain HTML"] };
    // like `jekyll new`: _config.yml and a Gemfile with jekyll, plus a package.json for a CSS build
    expect(detectFramework(project({ "_config.yml": "title: x", Gemfile: 'gem "jekyll", "~> 4.4.1"', "package.json": pkg({}, { vite: "7", postcss: "8" }) }))).toEqual(jekyll);
    expect(detectFramework(project({ "_config.yml": "", Gemfile: "gem 'github-pages', group: :jekyll_plugins" }))).toEqual(jekyll);
    // a theme repo like beautiful-jekyll, whose Gemfile only says `gemspec`
    expect(detectFramework(project({ "_config.yml": "", Gemfile: "gemspec", "_layouts/base.html": "", "index.html": "" }))).toEqual(jekyll);
    // a GitHub Pages site that is only Markdown and a theme
    expect(detectFramework(project({ "_config.yml": "remote_theme: pages-themes/cayman@v0.2.0", "index.md": "# Hi" }))).toEqual(jekyll);
    // a _config.yml alone is not enough (other tools use the name)
    expect(detectFramework(project({ "_config.yml": "title: x", "index.html": "" }))!.id).toBe("html");
  });

  it("finds Eleventy, even when it also uses Vite, and gives it the plain HTML fixes too", () => {
    const framework = detectFramework(project({ "package.json": pkg({}, { "@11ty/eleventy": "^3.1.8", "@11ty/eleventy-plugin-vite": "6", vite: "7" }) }));
    expect(framework).toEqual({ id: "eleventy", name: "Eleventy", labels: ["Eleventy", "plain HTML"] });
  });

  it("finds Docusaurus and gives it the React fixes", () => {
    const framework = detectFramework(project({ "package.json": pkg({ "@docusaurus/core": "3.10.2", "@docusaurus/preset-classic": "3.10.2", react: "^19.0.0" }) }));
    expect(framework).toEqual({ id: "docusaurus", name: "Docusaurus", labels: ["Docusaurus", "React"] });
  });

  it("finds VitePress before Vite, and gives it the Vue fixes but not the single-page app ones", () => {
    const framework = detectFramework(project({ "package.json": pkg({ vue: "^3.5.25" }, { vitepress: "2.0.0-alpha.12", vite: "7.1.10" }) }));
    expect(framework).toEqual({ id: "vitepress", name: "VitePress", labels: ["VitePress", "Vue"] });
  });

  it("finds MkDocs from mkdocs.yml, and gives it the plain HTML fixes too", () => {
    // like HTTPX: the docs config next to a Python package
    const mkdocs = { id: "mkdocs", name: "MkDocs", labels: ["MkDocs", "plain HTML"] };
    expect(detectFramework(project({ "mkdocs.yml": "site_name: HTTPX", "requirements.txt": "mkdocs==1.6.1\nmkdocs-material==9.6.18" }))).toEqual(mkdocs);
    // a web app that keeps its docs in MkDocs is still that app; a package.json with no framework is not
    expect(detectFramework(project({ "mkdocs.yml": "", "package.json": pkg({ next: "16" }) }))!.id).toBe("next");
    expect(detectFramework(project({ "mkdocs.yml": "", "package.json": pkg({}, { prettier: "3" }) }))!.id).toBe("mkdocs");
  });

  it("finds Zensical from its own config, or from mkdocs.yml in a project that requires it", () => {
    const zensical = { id: "zensical", name: "Zensical", labels: ["Zensical", "MkDocs", "plain HTML"] };
    expect(detectFramework(project({ "zensical.toml": "[project]" }))).toEqual(zensical);
    // like Typer: mkdocs.yml stayed, the docs requirements name zensical
    expect(detectFramework(project({ "mkdocs.yml": "site_name: Typer", "pyproject.toml": 'docs = [\n  "zensical>=0.0.42",\n]' }))).toEqual(zensical);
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

  // the shape of Start Bootstrap's templates: Pug and Sass in src/, built into dist/, only Bootstrap in package.json
  it("finds a plain HTML site whose pages are built into dist/", () => {
    const agency = project({
      "package.json": JSON.stringify({ scripts: { build: "npm run clean && npm run build:pug" }, dependencies: { bootstrap: "5.2.3" } }),
      "src/pug/index.pug": "html", "dist/index.html": "<!doctype html>",
    });
    expect(detectFramework(agency)!.id).toBe("html");
    expect(detectFramework(project({ "_site/index.html": "" }))!.id).toBe("html");
    // a folder that isn't a build output doesn't count
    expect(detectFramework(project({ "package.json": pkg({ express: "5" }), "public/index.html": "" }))).toBeNull();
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
    for (const id of ["next", "nuxt", "astro", "sveltekit", "vite", "cra", "gatsby", "react-router"]) {
      const serve = productionServe(frameworkById(id)!);
      expect(serve?.command, id).toMatch(/^npm run build && /);
      expect(serve?.command, id).not.toMatch(/\bdev\b/);
      expect(serve?.url, id).toMatch(/^http:\/\/localhost:\d+$/);
    }
    expect(productionServe(frameworkById("astro")!)?.url).toBe("http://localhost:4321");
    // CRA builds to build/, and its app routes need the single-page fallback
    expect(productionServe(frameworkById("cra")!)?.command).toContain("serve -s build");
  });

  it("uses Gatsby's own server and React Router's start script", () => {
    expect(productionServe(frameworkById("gatsby")!)).toEqual({ command: "npm run build && npx gatsby serve", url: "http://localhost:9000" });
    expect(productionServe(frameworkById("react-router")!)?.command).toBe("npm run build && npm start");
  });

  it("builds Hugo minified and serves its public folder, not hugo server", () => {
    expect(productionServe(frameworkById("hugo")!)).toEqual({ command: "hugo --gc --minify && npx serve public", url: "http://localhost:3000" });
  });

  it("tells Hexo from Jekyll, whose config looks the same", () => {
    const files = { "_config.yml": "title: x\ntheme: landscape\npublic_dir: public # the default\n", "package.json": pkg({ hexo: "^8.0.0" }), "source/_posts/hi.md": "" };
    expect(detectFramework(project(files))).toEqual({ id: "hexo", name: "Hexo", labels: ["Hexo", "plain HTML"] });
    const command = (config: string) => productionServe(frameworkById("hexo")!, project({ ...files, "_config.yml": config }))!.command;
    expect(command(files["_config.yml"])).toBe("npx hexo generate && npx serve public");
    expect(command("public_dir: docs\n")).toBe("npx hexo generate && npx serve docs");
  });

  it("builds Jekyll for production and serves its _site folder, not jekyll serve", () => {
    expect(productionServe(frameworkById("jekyll")!)).toEqual({
      command: "JEKYLL_ENV=production bundle exec jekyll build && npx serve _site",
      url: "http://localhost:3000",
    });
  });

  it("finds Angular from its package, also next to Vite, and not AngularJS", () => {
    const angular = { id: "angular", name: "Angular", labels: ["Angular"] };
    expect(detectFramework(project({ "package.json": pkg({ "@angular/core": "^22.3.0" }, { vitest: "5", vite: "8" }) }))).toEqual(angular);
    expect(frameworkById("Angular")).toEqual(angular);
    expect(detectFramework(project({ "package.json": pkg({ angular: "1.8" }), "index.html": "" }))!.id).toBe("html");
  });

  it("serves the folder an Angular project builds to, or its own server", () => {
    const serve = (options: object, more: Record<string, string> = {}, builder = "@angular/build:application") =>
      productionServe(frameworkById("angular")!, project({ "angular.json": JSON.stringify({ projects: { ui: { projectType: "library" }, shop: { projectType: "application", architect: { build: { builder, options } } } } }), ...more }));
    // what `ng new` writes, without and with --ssr (Angular 22.3)
    expect(serve({ browser: "src/main.ts" })).toEqual({ command: "npm run build && npx serve -s dist/shop/browser", url: "http://localhost:3000" });
    const ssr = { server: "src/main.server.ts", outputMode: "server", ssr: { entry: "src/server.ts" } };
    const routes = (mode: string) => ({ "src/app/app.routes.server.ts": `export const serverRoutes = [{ path: '**', renderMode: RenderMode.${mode} }];` });
    expect(serve(ssr, routes("Prerender"))!.command).toBe("npm run build && npx serve dist/shop/browser");
    expect(serve(ssr, routes("Server"))).toEqual({ command: "npm run build && NG_ALLOWED_HOSTS=localhost node dist/shop/server/server.mjs", url: "http://localhost:4000" });
    expect(serve({ ...ssr, outputMode: "static", ssr: true })!.command).toBe("npm run build && npx serve dist/shop/browser");
    // the older builder has no browser/ folder; outputPath can be a folder or two
    expect(serve({ outputPath: "dist/old" }, {}, "@angular-devkit/build-angular:browser")!.command).toBe("npm run build && npx serve -s dist/old");
    expect(serve({ outputPath: { base: "docs", browser: "" } })!.command).toBe("npm run build && npx serve -s docs");
    expect(serve({}, { "pnpm-lock.yaml": "" })!.command).toBe("pnpm run build && npx serve -s dist/shop/browser");
    // Nx has a project.json per app instead
    expect(productionServe(frameworkById("angular")!, project({ "nx.json": "{}" }))).toBeNull();
  });

  it("finds Quarto from _quarto.yml, and serves the folder it renders to", () => {
    const quarto = { id: "quarto", name: "Quarto", labels: ["Quarto", "plain HTML"] };
    expect(detectFramework(project({ "_quarto.yml": "project:\n  type: website\n", "index.html": "" }))).toEqual(quarto);
    // the docs of a Python package
    expect(detectFramework(project({ "docs/_quarto.yml": "", "pyproject.toml": "" }))).toEqual(quarto);
    // an app that keeps its docs in Quarto is still the app
    expect(detectFramework(project({ "docs/_quarto.yml": "", "package.json": pkg({ next: "16" }) }))!.id).toBe("next");
    const command = (files: Record<string, string>) => productionServe(frameworkById("Quarto")!, project(files))?.command;
    expect(command({ "_quarto.yml": "project:\n  type: website\n" })).toBe("quarto render && npx serve _site");
    expect(command({ "_quarto.yml": "project:\n  type: book\n" })).toBe("quarto render && npx serve _book");
    expect(command({ "docs/_quarto.yml": "project:\n  type: website\n  output-dir: ../public # for the host\n" })).toBe("quarto render docs && npx serve public");
  });

  it("finds Docsify from its script in index.html, and serves that folder", () => {
    const page = '<div id="app"></div><script src="//cdn.jsdelivr.net/npm/docsify@5/dist/docsify.min.js"></script>';
    const docsify = { id: "docsify", name: "Docsify", labels: ["Docsify", "plain HTML"] };
    expect(detectFramework(project({ "index.html": page, "README.md": "" }))).toEqual(docsify);
    expect(detectFramework(project({ "docs/index.html": page, "package.json": pkg({ express: "5" }) }))).toEqual(docsify);
    // docs next to an app or a site of its own
    expect(detectFramework(project({ "docs/index.html": page, "package.json": pkg({ vite: "8" }) }))!.id).toBe("vite");
    expect(detectFramework(project({ "docs/index.html": page, "index.html": "<h1>Shop</h1>" }))!.id).toBe("html");
    const command = (files: Record<string, string>) => productionServe(frameworkById("Docsify")!, project(files))?.command;
    expect(command({ "index.html": page })).toBe("npx serve .");
    expect(command({ "docs/index.html": page })).toBe("npx serve docs");
  });

  it("finds mdBook from book.toml, and serves the folder it builds to", () => {
    const mdbook = { id: "mdbook", name: "mdBook", labels: ["mdBook", "plain HTML"] };
    expect(detectFramework(project({ "book.toml": '[book]\ntitle = "Guide"\n' }))).toEqual(mdbook);
    expect(detectFramework(project({ "docs/book.toml": "", "Cargo.toml": "" }))).toEqual(mdbook);
    expect(detectFramework(project({ "docs/book.toml": "", "package.json": '{"dependencies":{"next":"16"}}' }))?.id).toBe("next");
    const command = (files: Record<string, string>) => productionServe(frameworkById("mdBook")!, project(files))?.command;
    expect(command({ "book.toml": "" })).toBe("mdbook build && npx serve book");
    expect(command({ "docs/book.toml": '[build]\nbuild-dir = "out"\n' })).toBe("mdbook build docs && npx serve docs/out");
  });

  it("finds Sphinx from conf.py, in the folders projects keep it in, and builds it to where `make html` does", () => {
    const sphinx = { id: "sphinx", name: "Sphinx", labels: ["Sphinx", "plain HTML"] };
    const conf = 'extensions = [\n    "sphinx.ext.autodoc",\n]\nhtml_theme = "sphinx_rtd_theme"\n';
    expect(detectFramework(project({ "docs/conf.py": conf, "pyproject.toml": "" }))).toEqual(sphinx);
    expect(detectFramework(project({ "source/conf.py": conf }))).toEqual(sphinx);
    // a conf.py of something else, a web app with Sphinx docs, and a project that moved to MkDocs are not Sphinx
    expect(detectFramework(project({ "conf.py": "DEBUG = True" }))).toBeNull();
    expect(detectFramework(project({ "docs/conf.py": conf, "package.json": pkg({ next: "16" }) }))!.id).toBe("next");
    expect(detectFramework(project({ "docs/conf.py": conf, "index.html": "" }))!.id).toBe("html");
    expect(detectFramework(project({ "docs/conf.py": conf, "mkdocs.yml": "" }))!.id).toBe("mkdocs");

    const command = (files: Record<string, string>) => productionServe(frameworkById("sphinx")!, project(files))?.command;
    expect(command({ "docs/conf.py": conf })).toBe("sphinx-build -b html docs docs/_build/html && npx serve docs/_build/html");
    expect(command({ "source/conf.py": conf })).toBe("sphinx-build -b html source build/html && npx serve build/html");
    expect(command({ "docs/source/conf.py": conf })).toBe("sphinx-build -b html docs/source docs/build/html && npx serve docs/build/html");
    expect(command({ "conf.py": conf })).toBe("sphinx-build -b html . _build/html && npx serve _build/html");
  });

  it("builds MkDocs and Zensical and serves the folder their config names", () => {
    const mkdocs = frameworkById("mkdocs")!;
    expect(productionServe(mkdocs)).toEqual({ command: "mkdocs build && npx serve site", url: "http://localhost:3000" });
    expect(productionServe(mkdocs, project({ "mkdocs.yml": "site_name: x\nsite_dir: 'public/docs/' # served\n" }))?.command).toBe("mkdocs build && npx serve public/docs");
    expect(productionServe(frameworkById("zensical")!, project({ "zensical.toml": '[project]\nsite_dir = "out"' }))?.command).toBe("zensical build && npx serve out");
  });

  it("builds Eleventy and serves its _site folder", () => {
    expect(productionServe(frameworkById("eleventy")!)).toEqual({ command: "npx @11ty/eleventy && npx serve _site", url: "http://localhost:3000" });
  });

  it("serves a Docusaurus build with a server that compresses, not docusaurus serve", () => {
    expect(productionServe(frameworkById("docusaurus")!)).toEqual({ command: "npm run build && npx serve build", url: "http://localhost:3000" });
  });

  it("finds VuePress before Vue apps, and builds it from the folder its .vuepress/ is in", () => {
    const files = { "package.json": pkg({ vue: "3" }, { vuepress: "2.0.0-rc.33", "@vuepress/bundler-vite": "2.0.0-rc.33", vite: "8" }) };
    const vuepress = { id: "vuepress", name: "VuePress", labels: ["VuePress", "Vue"] };
    expect(detectFramework(project(files))).toEqual(vuepress);
    expect(productionServe(vuepress, project({ ...files, "docs/.vuepress/config.ts": "" }))!.command).toBe("npx vuepress build docs && npx serve docs/.vuepress/dist");
    expect(productionServe(vuepress, project({ ...files, ".vuepress/config.js": "" }))!.command).toBe("npx vuepress build . && npx serve .vuepress/dist");
  });

  it("builds VitePress from the project or from its docs/ folder", () => {
    const vitepress = frameworkById("vitepress")!;
    expect(productionServe(vitepress)).toEqual({ command: "npx vitepress build && npx vitepress preview", url: "http://localhost:4173" });
    expect(productionServe(vitepress, project({ ".vitepress/config.ts": "export default {}" }))?.command).toBe("npx vitepress build && npx vitepress preview");
    expect(productionServe(vitepress, project({ "docs/.vitepress/config.ts": "export default {}" }))?.command).toBe("npx vitepress build docs && npx vitepress preview docs");
  });

  it("serves plain HTML as files and leaves WordPress to its own server", () => {
    expect(productionServe(frameworkById("html")!)?.command).toBe("npx serve .");
    // pages built into a folder: build them, then serve that folder
    const agency = project({ "package.json": JSON.stringify({ scripts: { build: "node scripts/build-pug.js" } }), "dist/index.html": "" });
    expect(productionServe(frameworkById("html")!, agency)).toEqual({ command: "npm run build && npx serve dist", url: "http://localhost:3000" });
    expect(productionServe(frameworkById("html")!, project({ "build/index.html": "" }))?.command).toBe("npx serve build");
    expect(productionServe(frameworkById("html")!, project({ "index.html": "", "dist/index.html": "" }))?.command).toBe("npx serve .");
    expect(productionServe(frameworkById("wordpress")!)).toBeNull();
  });
});

describe("a framework by its written name", () => {
  it("is understood like its id", () => {
    const id = (name: string) => frameworkById(name)?.id;
    expect(["Next.js", "nextjs", "Create React App", "SvelteKit", "React Router", "Hugo", "WordPress"].map(id)).toEqual(["next", "next", "cra", "sveltekit", "react-router", "hugo", "wordpress"]);
    expect(id("zebra")).toBeUndefined();
  });
});

describe("the build command in a pnpm, Yarn or Bun project", () => {
  it("uses the project's own package manager", () => {
    const dir = mkdtempSync(join(tmpdir(), "vitalsfix-pm-"));
    try {
      expect(productionServe(frameworkById("next")!, dir)?.command).toBe("npm run build && npx next start");
      writeFileSync(join(dir, "yarn.lock"), "");
      expect(productionServe(frameworkById("react-router")!, dir)?.command).toBe("yarn run build && yarn start");
      writeFileSync(join(dir, "pnpm-lock.yaml"), "");
      expect(productionServe(frameworkById("next")!, dir)?.command).toBe("pnpm run build && npx next start");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("productionServe, for projects with settings of their own", () => {
  const command = (files: Record<string, string>) => {
    const dir = project(files);
    return productionServe(detectFramework(dir)!, dir)!.command;
  };

  it("copies the files a Next.js standalone server needs next to it", () => {
    const config = 'export default {\n  output: "standalone",\n};';
    const next = (files: Record<string, string>) => productionServe(frameworkById("next")!, project(files))?.command;
    expect(next({ "next.config.ts": config, "package-lock.json": "{}" })).toBe("npm run build && cp -r .next/static .next/standalone/.next/ && node .next/standalone/server.js");
    expect(next({ "next.config.ts": config, "pnpm-lock.yaml": "", "public/a.txt": "" })).toBe("pnpm run build && cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/ && node .next/standalone/server.js");
    // an app inside a larger repository: server.js is in a folder that depends on that repository
    expect(next({ "next.config.ts": config })).toBe("npm run build && npx next start");
  });

  it("serves the files of a Next.js static export, which next start refuses", () => {
    const next = (config: string) => command({ "package.json": pkg({ next: "16" }), "next.config.mjs": config });
    expect(next('export default {\n  output: "export",\n};')).toBe("npm run build && npx serve out");
    expect(next("export default { output: 'export', distDir: 'build' }")).toBe("npm run build && npx serve build");
    expect(next("export default {\n  // output: 'export',\n}")).toBe("npm run build && npx next start");
  });

  it("serves the folder that Eleventy, Hugo and Jekyll sites write to", () => {
    const eleventy = (name: string, config: string) => command({ "package.json": pkg({ "@11ty/eleventy": "3" }), [name]: config });
    expect(eleventy(".eleventy.js", 'module.exports = () => ({\n  dir: {\n    input: "src",\n    output: "./dist/",\n  },\n});')).toBe("npx @11ty/eleventy && npx serve dist");
    expect(eleventy("eleventy.config.js", 'export default function (c) {\n  c.setOutputDirectory("www");\n}')).toBe("npx @11ty/eleventy && npx serve www");
    expect(eleventy("eleventy.config.js", 'export default function (c) {\n  // c.setOutputDirectory("www");\n}')).toBe("npx @11ty/eleventy && npx serve _site");
    expect(command({ "hugo.toml": 'title = "x"\npublishDir = "docs" # for GitHub Pages' })).toBe("hugo --gc --minify && npx serve docs");
    expect(command({ "config/_default/hugo.yaml": "title: x\npublishdir: ./docs/\n" })).toBe("hugo --gc --minify && npx serve docs");
    expect(command({ "hugo.toml": 'title = "x"' })).toBe("hugo --gc --minify && npx serve public");
    expect(command({ "_config.yml": "theme: minima\ndestination: ./docs\n" })).toBe("JEKYLL_ENV=production bundle exec jekyll build && npx serve docs");
  });

  it("serves a React Router app without a server (ssr: false) as files", () => {
    const app = (config: string) => command({ "package.json": pkg({}, { "@react-router/dev": "7" }), "react-router.config.ts": config });
    expect(app("export default {\n  ssr: false,\n} satisfies Config;")).toBe("npm run build && npx serve -s build/client");
    expect(app("export default {\n  // ssr: false,\n  ssr: true,\n} satisfies Config;")).toBe("npm run build && npm start");
  });
});
