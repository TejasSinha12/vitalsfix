import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { usesDocsify } from "./docsify.js";

export interface Framework {
  /** Short id used on the command line, e.g. "next". */
  id: string;
  /** How recipes name it, e.g. "Next.js". */
  name: string;
  /** Labels in a recipe's "By framework" list that apply to this project, e.g. ["Next.js", "React"]. */
  labels: string[];
}

/** Frameworks vitalsfix knows, in the order they are checked: meta-frameworks before the tools they're built on. */
export const FRAMEWORKS: { id: string; name: string; packages: string[]; labels: string[] }[] = [
  { id: "next", name: "Next.js", packages: ["next"], labels: ["Next.js"] },
  { id: "nuxt", name: "Nuxt", packages: ["nuxt"], labels: ["Nuxt"] },
  { id: "astro", name: "Astro", packages: ["astro"], labels: ["Astro"] },
  { id: "sveltekit", name: "SvelteKit", packages: ["@sveltejs/kit"], labels: ["SvelteKit", "Svelte"] },
  // prerenders every page as HTML, then React takes over; React fixes (React.lazy and so on) apply too
  { id: "gatsby", name: "Gatsby", packages: ["gatsby"], labels: ["Gatsby", "React"] },
  // a static docs site: every page is prerendered to HTML, then React takes over, like Gatsby
  { id: "docusaurus", name: "Docusaurus", packages: ["@docusaurus/core"], labels: ["Docusaurus", "React"] },
  // React Router v7 framework mode and Remix v2, which it replaced; both server-render and are built with Vite
  { id: "react-router", name: "React Router", packages: ["@react-router/dev", "@remix-run/dev", "@remix-run/react"], labels: ["React Router", "Remix", "React"] },
  // server-rendered React or Solid on Vite. Older projects have @tanstack/start
  { id: "tanstack-start", name: "TanStack Start", packages: ["@tanstack/react-start", "@tanstack/solid-start", "@tanstack/start"], labels: ["TanStack Start"] },
  // Eleventy writes static HTML, so the plain HTML fixes apply too; checked before Vite, which some Eleventy sites use
  { id: "eleventy", name: "Eleventy", packages: ["@11ty/eleventy"], labels: ["Eleventy", "plain HTML"] },
  // a blog written as static HTML; its _config.yml looks like Jekyll's, so its package is checked before that file
  { id: "hexo", name: "Hexo", packages: ["hexo"], labels: ["Hexo", "plain HTML"] },
  // a static docs site: every page is prerendered to HTML at build time, then Vue takes over. Not given the Vite
  // labels, whose bullets are written for single-page apps that draw everything with JavaScript
  { id: "vitepress", name: "VitePress", packages: ["vitepress"], labels: ["VitePress", "Vue"] },
  // the older of the two: 1.x runs on Webpack, 2.x on Vite, Webpack or Rspack, and all prerender every page
  { id: "vuepress", name: "VuePress", packages: ["vuepress", "vuepress-vite", "vuepress-webpack"], labels: ["VuePress", "Vue"] },
  // Angular on Vite and Nitro, with its own build: Angular's settings (angular.json, @angular/ssr) don't apply
  { id: "analog", name: "Analog", packages: ["@analogjs/platform"], labels: ["Analog"] },
  // before Vite, which some Angular projects have for their tests. AngularJS (1.x) is the package "angular"
  { id: "angular", name: "Angular", packages: ["@angular/core"], labels: ["Angular"] },
  { id: "vite", name: "Vite", packages: ["vite"], labels: ["Vite"] },
  // a client-rendered React app like a Vite one, so the React fixes apply; builds to build/, not dist/
  { id: "cra", name: "Create React App", packages: ["react-scripts"], labels: ["Create React App", "React"] },
];

/**
 * A Hugo site: its config file (hugo.toml since Hugo 0.110, or in config/_default/), or the older config.toml next
 * to the content/ and layouts/ or themes/ folders. Many Hugo sites have a package.json only for Tailwind or
 * PostCSS, so Hugo is checked first.
 */
function isHugo(dir: string): boolean {
  if (zolaConfig(dir)) return false;
  const names = ["hugo.toml", "hugo.yaml", "hugo.yml", "hugo.json"];
  if (names.some((n) => existsSync(join(dir, n)) || existsSync(join(dir, "config", "_default", n)))) return true;
  const oldConfig = ["config.toml", "config.yaml", "config.yml"].some((n) => existsSync(join(dir, n)));
  return oldConfig && existsSync(join(dir, "content")) && (existsSync(join(dir, "layouts")) || existsSync(join(dir, "themes")));
}

const ZOLA: Framework = { id: "zola", name: "Zola", labels: ["Zola", "plain HTML"] };

/**
 * A Zola site's config: zola.toml, or the config.toml it had before, which older Hugo sites use too, also with content/ and themes/
 * next to it. Zola's has to set base_url, a name Hugo doesn't know (there it is baseURL).
 */
function zolaConfig(dir: string): string | undefined {
  const named = readText(join(dir, "zola.toml"));
  if (named) return named;
  const old = readText(join(dir, "config.toml"));
  return /^\s*base_url\s*=/m.test(old) && existsSync(join(dir, "content")) ? old : undefined;
}

const HUGO: Framework = { id: "hugo", name: "Hugo", labels: ["Hugo", "plain HTML"] };

/**
 * A Jekyll site: _config.yml (or .toml) with a Gemfile that uses Jekyll or the github-pages gem, Jekyll's own folders
 * (_layouts, _includes, _posts), or a theme set in the config (a GitHub Pages site can be only Markdown and a config).
 * Checked before package.json: Jekyll sites often have one only for a CSS or JavaScript build. A Hexo site also has a
 * _config.yml that sets a theme, and is known by its package.
 */
function isJekyll(dir: string): boolean {
  const pkg = readJson(join(dir, "package.json"));
  if (pkg && "hexo" in { ...(pkg.dependencies as object), ...(pkg.devDependencies as object) }) return false;
  const config = ["_config.yml", "_config.yaml", "_config.toml"].map((n) => join(dir, n)).find((f) => existsSync(f));
  if (!config) return false;
  if (/["'](jekyll|github-pages)["']/.test(readText(join(dir, "Gemfile")))) return true;
  if (["_layouts", "_includes", "_posts"].some((d) => existsSync(join(dir, d)))) return true;
  return /^\s*(remote_)?theme\s*[:=]/m.test(readFileSync(config, "utf8"));
}

const JEKYLL: Framework = { id: "jekyll", name: "Jekyll", labels: ["Jekyll", "plain HTML"] };

const MKDOCS: Framework = { id: "mkdocs", name: "MkDocs", labels: ["MkDocs", "plain HTML"] };

/** Zensical, by the makers of Material for MkDocs, builds the same kind of site and reads mkdocs.yml too. */
const ZENSICAL: Framework = { id: "zensical", name: "Zensical", labels: ["Zensical", "MkDocs", "plain HTML"] };

const MKDOCS_CONFIGS = ["mkdocs.yml", "mkdocs.yaml"];

/**
 * A Python docs site: zensical.toml, or mkdocs.yml, which both tools read. With mkdocs.yml, it is Zensical when the
 * config or the project's Python requirements name it (Typer kept its mkdocs.yml when it moved to Zensical).
 */
function pythonDocs(dir: string): Framework | null {
  if (existsSync(join(dir, "zensical.toml"))) return ZENSICAL;
  const config = MKDOCS_CONFIGS.find((n) => existsSync(join(dir, n)));
  if (!config) return null;
  const says = [config, "pyproject.toml", "requirements.txt", "requirements-docs.txt", "docs/requirements.txt"];
  return says.some((n) => /\bzensical\b/.test(readText(join(dir, n)))) ? ZENSICAL : MKDOCS;
}

/** The folder MkDocs or Zensical writes the site to: `site`, unless the config says otherwise with site_dir. */
function siteDir(dir: string): string {
  for (const name of ["zensical.toml", ...MKDOCS_CONFIGS]) {
    const set = /^\s*site_dir\s*[:=]\s*["']?([^"'#\n]+)/m.exec(readText(join(dir, name)))?.[1].trim();
    if (set) return set.replace(/\/$/, "");
  }
  return "site";
}

const SPHINX: Framework = { id: "sphinx", name: "Sphinx", labels: ["Sphinx", "plain HTML"] };

/** Where projects keep Sphinx's conf.py: `sphinx-quickstart` asks, and docs/ is what Read the Docs suggests. */
const SPHINX_FOLDERS = [".", "docs", "doc", "docs/source", "doc/source", "source"];

/** The folder with Sphinx's conf.py, or undefined. Other tools have a conf.py too, so it must set one of Sphinx's own options. */
function sphinxFolder(dir: string): string | undefined {
  return SPHINX_FOLDERS.find((f) => /^\s*(extensions|html_theme|master_doc|root_doc)\s*(:[^=\n]+)?=/m.test(readText(join(dir, f, "conf.py"))));
}

const PELICAN: Framework = { id: "pelican", name: "Pelican", labels: ["Pelican", "plain HTML"] };

/**
 * How to build and serve a Pelican site, which `pelican-quickstart` gives two settings files: pelicanconf.py for writing, and
 * publishconf.py, which reads the first one and adds what only the published site has (its address, analytics).
 */
function pelicanServe(dir: string): { command: string; url: string } {
  const texts = ["publishconf.py", "pelicanconf.py"].map((n) => readText(join(dir, n)));
  const set = (name: string, or: string) => texts.map((t) => new RegExp(`^${name}\\s*=\\s*["']([^"']+)["']`, "m").exec(t)?.[1].replace(/\/$/, "")).find(Boolean) ?? or;
  return { command: `pelican ${set("PATH", "content")}${texts[0] ? " -s publishconf.py" : ""} && npx serve ${set("OUTPUT_PATH", "output")}`, url: "http://localhost:3000" };
}

const MDBOOK: Framework = { id: "mdbook", name: "mdBook", labels: ["mdBook", "plain HTML"] };

/** Where projects keep mdBook's book.toml: a book of its own, or the docs of a Rust project. */
const MDBOOK_FOLDERS = [".", "docs", "book", "guide", "doc"];

const mdbookFolder = (dir: string): string | undefined => MDBOOK_FOLDERS.find((f) => existsSync(join(dir, f, "book.toml")));

function readText(file: string): string {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

const QUARTO: Framework = { id: "quarto", name: "Quarto", labels: ["Quarto", "plain HTML"] };

/** Where projects keep Quarto's _quarto.yml: a site of its own, or the docs of a Python or R package. */
const QUARTO_FOLDERS = [".", "docs", "website", "site", "doc"];

/** The folder with Quarto's _quarto.yml, or undefined. */
function quartoFolder(dir: string): string | undefined {
  return QUARTO_FOLDERS.find((f) => ["_quarto.yml", "_quarto.yaml"].some((n) => existsSync(join(dir, f, n))));
}

/** The folder Quarto writes the site to: output-dir if it is set, else _site for a website and _book for a book. */
function quartoOutput(dir: string): string {
  const config = readText(join(dir, "_quarto.yml")) || readText(join(dir, "_quarto.yaml"));
  const set = /^\s*output-dir\s*:\s*["']?([^"'#\s]+)/m.exec(config)?.[1].replace(/\/$/, "");
  return set ?? (/^\s*type\s*:\s*["']?book\b/m.test(config) ? "_book" : "_site");
}

const DOCSIFY: Framework = { id: "docsify", name: "Docsify", labels: ["Docsify", "plain HTML"] };

/** The folder with a Docsify site's index.html, or undefined: docs/ is what `docsify init ./docs` makes. */
function docsifyFolder(dir: string): string | undefined {
  return [".", "docs"].find((f) => usesDocsify(readText(join(dir, f, "index.html"))));
}

interface AngularBuild {
  builder?: string;
  options?: { outputPath?: string | { base?: string; browser?: string }; outputMode?: string; server?: unknown; ssr?: unknown };
}

/**
 * How to serve what `ng build` writes, from angular.json's first application. Its folder is dist/<name>/browser since
 * Angular 17 and dist/<name> with the older builder. With a server entry point the pages come from Node, except when
 * every route is prerendered: then they are files. With neither, one index.html answers every address (`serve -s`).
 * Null without an angular.json: Nx projects have none, and build elsewhere.
 */
function angularServe(dir: string): { command: string; url: string } | null {
  const projects = readJson(join(dir, "angular.json"))?.projects as Record<string, { projectType?: string; architect?: { build?: AngularBuild }; targets?: { build?: AngularBuild } }> | undefined;
  const app = Object.entries(projects ?? {}).find(([, p]) => p.projectType !== "library");
  if (!app) return null;
  const [name, project] = app;
  const build = project.architect?.build ?? project.targets?.build ?? {};
  const { outputPath = join("dist", name), outputMode, server, ssr } = build.options ?? {};
  const base = typeof outputPath === "string" ? outputPath : outputPath.base ?? join("dist", name);
  const inBrowser = typeof outputPath === "string" ? "browser" : outputPath.browser ?? "browser";
  const folder = /:browser(-esbuild)?$/.test(build.builder ?? "") ? base : join(base, inBrowser);
  const files = { command: `npm run build && npx serve ${folder}`, url: "http://localhost:3000" };
  if (!server) return { ...files, command: files.command.replace("npx serve", "npx serve -s") };
  if (outputMode === "static") return files;
  const routes = readText(join(dir, "src", "app", "app.routes.server.ts"));
  if (!ssr || (/RenderMode\.Prerender/.test(routes) && !/RenderMode\.(Server|Client)/.test(routes))) return files;
  // without NG_ALLOWED_HOSTS it answers "URL with hostname "localhost" is not allowed" (checked on Angular 22.3)
  return { command: `npm run build && NG_ALLOWED_HOSTS=localhost node ${join(base, "server", "server.mjs")}`, url: "http://localhost:4000" };
}

const UI_LIBRARIES: Record<string, string> = { react: "React", vue: "Vue", svelte: "Svelte" };

function readJson(file: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Every label a framework id stands for, for --framework given by hand. */
export function frameworkById(given: string): Framework | null {
  // "Next.js", "nextjs" and "Create React App" as people write them, next to the ids
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]|\.?js$/g, "");
  const named = FRAMEWORKS.find((f) => plain(f.name) === plain(given) || plain(f.id) === plain(given));
  const id = named?.id ?? given.toLowerCase();
  const known = FRAMEWORKS.find((f) => f.id === id);
  if (known) return { id: known.id, name: known.name, labels: known.labels };
  if (id === "hugo") return HUGO;
  if (id === "zola") return ZOLA;
  if (id === "jekyll") return JEKYLL;
  if (id === "mkdocs") return MKDOCS;
  if (id === "zensical") return ZENSICAL;
  if (id === "sphinx") return SPHINX;
  if (id === "pelican") return PELICAN;
  if (id === "mdbook") return MDBOOK;
  if (id === "quarto") return QUARTO;
  if (id === "docsify") return DOCSIFY;
  if (id === "wordpress") return { id, name: "WordPress", labels: ["WordPress"] };
  if (id === "html") return { id, name: "plain HTML", labels: ["plain HTML"] };
  return null;
}

export const FRAMEWORK_IDS = [...FRAMEWORKS.map((f) => f.id), "hugo", "zola", "jekyll", "mkdocs", "zensical", "sphinx", "pelican", "mdbook", "quarto", "docsify", "wordpress", "html"];

/**
 * Work out which framework the project in `dir` uses, from a Hugo or Jekyll config, package.json dependencies, an
 * MkDocs or Zensical config (after package.json: a Next.js app can keep its docs in MkDocs), WordPress / plain HTML files,
 * Sphinx's conf.py, mdBook's book.toml, Quarto's _quarto.yml or a Docsify page in docs/ (last: a site of plain HTML can keep docs in one of them). Returns null when there is nothing to go on.
 */
export function detectFramework(dir: string): Framework | null {
  if (zolaConfig(dir)) return ZOLA;
  if (isHugo(dir)) return HUGO;
  if (isJekyll(dir)) return JEKYLL;
  const pkg = readJson(join(dir, "package.json"));
  if (pkg) {
    const deps = { ...(pkg.dependencies as object), ...(pkg.devDependencies as object) } as Record<string, string>;
    const found = FRAMEWORKS.find((f) => f.packages.some((p) => p in deps));
    const ui = Object.entries(UI_LIBRARIES).filter(([p]) => p in deps).map(([, label]) => label);
    // a plain Vite app is described by its UI library in recipes ("Vite / React / Vue"); meta-frameworks by name
    if (found) return { id: found.id, name: found.name, labels: found.id === "vite" || found.id === "tanstack-start" ? [...found.labels, ...ui] : found.labels };
  }
  // in the project folder itself it is the site; Quarto's output can put an index.html next to it (output-dir: .)
  if (quartoFolder(dir) === ".") return QUARTO;
  if (docsifyFolder(dir) === ".") return DOCSIFY;
  if (existsSync(join(dir, "pelicanconf.py"))) return PELICAN;
  const docs = pythonDocs(dir);
  if (docs) return docs;
  if (existsSync(join(dir, "wp-config.php")) || existsSync(join(dir, "wp-content")) ||
    (existsSync(join(dir, "style.css")) && existsSync(join(dir, "functions.php")))) {
    return { id: "wordpress", name: "WordPress", labels: ["WordPress"] };
  }
  if (existsSync(join(dir, "index.html")) || builtHtmlFolder(dir)) return { id: "html", name: "plain HTML", labels: ["plain HTML"] };
  return sphinxFolder(dir) ? SPHINX : mdbookFolder(dir) ? MDBOOK : quartoFolder(dir) ? QUARTO : docsifyFolder(dir) ? DOCSIFY : null;
}

/** Build folders that hold a static site's finished HTML. */
const BUILD_FOLDERS = ["dist", "build", "_site", "out"];

/**
 * The folder a plain HTML site is built into, when its pages are made by a build step (Pug, Nunjucks, Sass) instead
 * of written by hand: Start Bootstrap's templates build `src/pug` into `dist/index.html`, with only Bootstrap in
 * package.json. Undefined when there is an index.html in the project folder itself, or no built one.
 */
export function builtHtmlFolder(dir: string): string | undefined {
  if (existsSync(join(dir, "index.html"))) return undefined;
  return BUILD_FOLDERS.find((f) => existsSync(join(dir, f, "index.html")));
}

/** How to build and serve each framework for measuring, and where it listens by default. */
const PRODUCTION: Record<string, { command: string; url: string }> = {
  next: { command: "npm run build && npx next start", url: "http://localhost:3000" },
  nuxt: { command: "npm run build && node .output/server/index.mjs", url: "http://localhost:3000" },
  astro: { command: "npm run build && npx astro preview", url: "http://localhost:4321" },
  sveltekit: { command: "npm run build && npx vite preview", url: "http://localhost:4173" },
  vite: { command: "npm run build && npx vite preview", url: "http://localhost:4173" },
  // the folder has the project's name in it: see angularServe
  angular: { command: "npm run build && npx serve -s dist/<project>/browser", url: "http://localhost:3000" },
  analog: { command: "npm run build && node dist/analog/server/index.mjs", url: "http://localhost:3000" },
  cra: { command: "npm run build && npx serve -s build", url: "http://localhost:3000" },
  gatsby: { command: "npm run build && npx gatsby serve", url: "http://localhost:9000" },
  "react-router": { command: "npm run build && npm start", url: "http://localhost:3000" },
  // also runs the server of a build made for Cloudflare or another Nitro host (checked on 1.170)
  "tanstack-start": { command: "npm run build && npx vite preview", url: "http://localhost:4173" },
  eleventy: { command: "npx @11ty/eleventy && npx serve _site", url: "http://localhost:3000" },
  // `docusaurus serve` sends files with no compression and no cache header (checked), so its numbers look worse
  // than any real host's; `serve` compresses
  docusaurus: { command: "npm run build && npx serve build", url: "http://localhost:3000" },
  vitepress: { command: "npx vitepress build && npx vitepress preview", url: "http://localhost:4173" },
  // VuePress has no preview command, and `vuepress dev` is a dev server
  vuepress: { command: "npx vuepress build docs && npx serve docs/.vuepress/dist", url: "http://localhost:3000" },
  // `hugo server` is a dev server (live reload, no minifying); --minify is what most Hugo hosts' build commands use
  hugo: { command: "hugo --gc --minify && npx serve public", url: "http://localhost:3000" },
  // `zola serve` adds a live-reload script to every page
  zola: { command: "zola build && npx serve public", url: "http://localhost:3000" },
  // `jekyll serve` is WEBrick: no compression and no-store on every file (checked on Jekyll 4.4). JEKYLL_ENV=production
  // is what GitHub Pages and most themes build with (it turns on analytics and minified includes in many themes)
  jekyll: { command: "JEKYLL_ENV=production bundle exec jekyll build && npx serve _site", url: "http://localhost:3000" },
  // `hexo server` compresses nothing unless asked to
  hexo: { command: "npx hexo generate && npx serve public", url: "http://localhost:3000" },
  // `mkdocs serve` and `zensical serve` compress nothing and add a live-reload script (checked on 1.6.1 and 0.1.3)
  mkdocs: { command: "mkdocs build && npx serve site", url: "http://localhost:3000" },
  zensical: { command: "zensical build && npx serve site", url: "http://localhost:3000" },
  // -b html writes page.html files, as Read the Docs and most hosts serve them
  sphinx: { command: "sphinx-build -b html docs docs/_build/html && npx serve docs/_build/html", url: "http://localhost:3000" },
  // `pelican --listen` is Python's own web server, which compresses nothing
  pelican: { command: "pelican content -s publishconf.py && npx serve output", url: "http://localhost:3000" },
  // `mdbook serve` adds a live-reload script
  mdbook: { command: "mdbook build && npx serve book", url: "http://localhost:3000" },
  // `quarto preview` adds a live-reload script and compresses nothing (checked on 1.11.10)
  quarto: { command: "quarto render && npx serve _site", url: "http://localhost:3000" },
  // nothing to build; `docsify serve` compresses nothing and adds a live-reload script (checked on docsify-cli 5.0)
  docsify: { command: "npx serve docs", url: "http://localhost:3000" },
  html: { command: "npx serve .", url: "http://localhost:3000" },
};

/**
 * The command that builds and serves a production version of the project, and the page to measure. Dev servers are
 * slow on purpose, so measuring one gives meaningless numbers. Null for WordPress, which runs on its own server.
 * Given the project folder, a VitePress site kept in docs/ (where `vitepress init` suggests) is built from there, and
 * a plain HTML site whose pages are built into dist/ (or build/, _site/, out/) is built, then served from that folder.
 */
export function productionServe(framework: Framework, dir?: string): { command: string; url: string } | null {
  const serve = productionCommand(framework, dir);
  if (!serve || !dir) return serve;
  const run = packageManager(dir);
  return run === "npm" ? serve : { ...serve, command: serve.command.replace(/\bnpm run /g, `${run} run `).replace(/\bnpm start\b/g, `${run} start`) };
}

const LOCK_FILES = ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"];

/** Which package manager the project uses, from its lock file: `npm run build` in a pnpm project can fail. */
export function packageManager(dir: string): "npm" | "pnpm" | "yarn" | "bun" {
  const has = (...files: string[]) => files.some((f) => existsSync(join(dir, f)));
  return has("pnpm-lock.yaml") ? "pnpm" : has("yarn.lock") ? "yarn" : has("bun.lock", "bun.lockb") ? "bun" : "npm";
}

/** "./docs/" as "docs". */
const tidy = (folder: string) => folder.replace(/^\.\//, "").replace(/\/$/, "") || ".";

/** The first of these config files the folder has. */
function configText(dir: string, names: string[]): string {
  return names.map((n) => readText(join(dir, n))).find(Boolean) ?? "";
}

function productionCommand(framework: Framework, dir?: string): { command: string; url: string } | null {
  const serve = PRODUCTION[framework.id];
  if (!serve) return null;
  if (dir && framework.id === "next") {
    const config = configText(dir, ["next.config.ts", "next.config.mts", "next.config.mjs", "next.config.js", "next.config.cjs"]);
    // `next start` refuses such a project: "does not work with output: export"
    if (/(?:^|[{,])\s*output\s*:\s*["'`]export["'`]/m.test(config)) {
      return { ...serve, command: `npm run build && npx serve ${/(?:^|[{,])\s*distDir\s*:\s*["'`]([^"'`]+)["'`]/m.exec(config)?.[1] ?? "out"}` };
    }
    // `next start` warns that it doesn't work with this one. Its own server has no CSS, JavaScript or public/ files until they are
    // copied next to it (checked on Next.js 16.5: 404 for the stylesheet), and a page without them would measure as fast. Without a
    // lock file here the app is part of a larger repository, and server.js is in a subfolder with the app's path
    if (/(?:^|[{,])\s*output\s*:\s*["'`]standalone["'`]/m.test(config) && LOCK_FILES.some((f) => existsSync(join(dir, f)))) {
      const out = tidy(/(?:^|[{,])\s*distDir\s*:\s*["'`]([^"'`]+)["'`]/m.exec(config)?.[1] ?? ".next");
      const pub = existsSync(join(dir, "public")) ? `cp -r public ${out}/standalone/ && ` : "";
      return { ...serve, command: `npm run build && ${pub}cp -r ${out}/static ${out}/standalone/${out}/ && node ${out}/standalone/server.js` };
    }
  }
  if (dir && framework.id === "react-router") {
    const config = configText(dir, ["react-router.config.ts", "react-router.config.mts", "react-router.config.js", "react-router.config.mjs"]);
    // with ssr: false the build leaves only files, and `npm start` has no server to run
    if (/(?:^|[{,])\s*ssr\s*:\s*false\b/m.test(config)) {
      const out = tidy(/(?:^|[{,])\s*buildDirectory\s*:\s*["'`]([^"'`]+)["'`]/m.exec(config)?.[1] ?? "build");
      return { ...serve, command: `npm run build && npx serve -s ${join(out, "client")}` };
    }
  }
  if (dir && framework.id === "eleventy") {
    const config = configText(dir, [".eleventy.js", "eleventy.config.js", "eleventy.config.mjs", "eleventy.config.cjs", "eleventy.config.ts"]);
    const out = /^(?!\s*\/\/).*?\bsetOutputDirectory\(\s*["'`]([^"'`]+)["'`]/m.exec(config)?.[1] ?? /(?:^|[{,])\s*output\s*:\s*["'`]([^"'`]+)["'`]/m.exec(config)?.[1];
    return out ? { ...serve, command: serve.command.replace(/_site$/, tidy(out)) } : serve;
  }
  if (dir && framework.id === "hugo") {
    const config = configText(dir, ["hugo", "config"].flatMap((n) => ["toml", "yaml", "yml", "json"].flatMap((e) => [`${n}.${e}`, `config/_default/${n}.${e}`])));
    const out = /^\s*"?publishDir"?\s*[:=]\s*["']?([^"'#,\s]+)/im.exec(config)?.[1];
    return out ? { ...serve, command: serve.command.replace(/public$/, tidy(out)) } : serve;
  }
  if (dir && framework.id === "jekyll") {
    const out = /^destination\s*[:=]\s*["']?([^"'#\s]+)/m.exec(configText(dir, ["_config.yml", "_config.yaml", "_config.toml"]))?.[1];
    return out ? { ...serve, command: serve.command.replace(/_site$/, tidy(out)) } : serve;
  }
  const built = framework.id === "html" && dir ? builtHtmlFolder(dir) : undefined;
  if (built) {
    const scripts = readJson(join(dir!, "package.json"))?.scripts as Record<string, string> | undefined;
    return { ...serve, command: `${scripts?.build ? "npm run build && " : ""}npx serve ${built}` };
  }
  if (dir && (framework.id === "mkdocs" || framework.id === "zensical")) {
    return { ...serve, command: serve.command.replace(/site$/, siteDir(dir)) };
  }
  if (dir && framework.id === "angular") return angularServe(dir);
  // `static: true` in analog({ ... }) builds no server, only files
  if (dir && framework.id === "analog" && ["vite.config.ts", "vite.config.mts", "vite.config.js"].some((n) => /^\s*(?:analog\(\{\s*)?static\s*:\s*true/m.test(readText(join(dir, n))))) {
    return { ...serve, command: "npm run build && npx serve dist/analog/public" };
  }
  if (dir && framework.id === "zola") {
    const out = /^\s*output_dir\s*=\s*["']([^"']+)["']/m.exec(zolaConfig(dir) ?? "")?.[1].replace(/\/$/, "");
    return out ? { ...serve, command: serve.command.replace(/public$/, out) } : serve;
  }
  if (dir && framework.id === "hexo") {
    const out = /^public_dir\s*:\s*["']?([^"'#\s]+)/m.exec(readText(join(dir, "_config.yml")))?.[1];
    return out ? { ...serve, command: serve.command.replace(/public$/, out) } : serve;
  }
  if (dir && framework.id === "sphinx") {
    const source = sphinxFolder(dir) ?? "docs";
    // the folders `make html` uses: _build/ next to conf.py, or build/ beside a separate source/ folder
    const out = /(^|\/)source$/.test(source) ? join(source, "..", "build", "html") : join(source, "_build", "html");
    return { ...serve, command: `sphinx-build -b html ${source} ${out} && npx serve ${out}` };
  }
  if (dir && framework.id === "pelican") return pelicanServe(dir);
  if (dir && framework.id === "mdbook") {
    const folder = mdbookFolder(dir) ?? ".";
    const out = join(folder, /^\s*build-dir\s*=\s*["']([^"']+)["']/m.exec(readText(join(dir, folder, "book.toml")))?.[1] ?? "book");
    return { ...serve, command: `mdbook build${folder === "." ? "" : ` ${folder}`} && npx serve ${out}` };
  }
  if (dir && framework.id === "quarto") {
    const folder = quartoFolder(dir) ?? ".";
    return { ...serve, command: `quarto render${folder === "." ? "" : ` ${folder}`} && npx serve ${join(folder, quartoOutput(join(dir, folder)))}` };
  }
  if (dir && framework.id === "docsify") return { ...serve, command: `npx serve ${docsifyFolder(dir) ?? "docs"}` };
  if (framework.id === "vuepress" && dir) {
    // the folder with .vuepress/ in it: docs/ in its guide, but src/, website/ and the project itself are used too
    const source = ["docs", "src", "website", "site", "."].find((name) => existsSync(join(dir, name, ".vuepress"))) ?? "docs";
    return { ...serve, command: `npx vuepress build ${source} && npx serve ${join(source, ".vuepress/dist")}` };
  }
  if (framework.id === "vitepress" && dir && !existsSync(join(dir, ".vitepress")) && existsSync(join(dir, "docs", ".vitepress"))) {
    return { ...serve, command: "npx vitepress build docs && npx vitepress preview docs" };
  }
  return serve;
}
