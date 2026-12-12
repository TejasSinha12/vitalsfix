import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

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
  // Eleventy writes static HTML, so the plain HTML fixes apply too; checked before Vite, which some Eleventy sites use
  { id: "eleventy", name: "Eleventy", packages: ["@11ty/eleventy"], labels: ["Eleventy", "plain HTML"] },
  // a static docs site: every page is prerendered to HTML at build time, then Vue takes over. Not given the Vite
  // labels, whose bullets are written for single-page apps that draw everything with JavaScript
  { id: "vitepress", name: "VitePress", packages: ["vitepress"], labels: ["VitePress", "Vue"] },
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
  const names = ["hugo.toml", "hugo.yaml", "hugo.yml", "hugo.json"];
  if (names.some((n) => existsSync(join(dir, n)) || existsSync(join(dir, "config", "_default", n)))) return true;
  const oldConfig = ["config.toml", "config.yaml", "config.yml"].some((n) => existsSync(join(dir, n)));
  return oldConfig && existsSync(join(dir, "content")) && (existsSync(join(dir, "layouts")) || existsSync(join(dir, "themes")));
}

const HUGO: Framework = { id: "hugo", name: "Hugo", labels: ["Hugo", "plain HTML"] };

const UI_LIBRARIES: Record<string, string> = { react: "React", vue: "Vue", svelte: "Svelte" };

function readJson(file: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Every label a framework id stands for, for --framework given by hand. */
export function frameworkById(id: string): Framework | null {
  const known = FRAMEWORKS.find((f) => f.id === id);
  if (known) return { id: known.id, name: known.name, labels: known.labels };
  if (id === "hugo") return HUGO;
  if (id === "wordpress") return { id, name: "WordPress", labels: ["WordPress"] };
  if (id === "html") return { id, name: "plain HTML", labels: ["plain HTML"] };
  return null;
}

export const FRAMEWORK_IDS = [...FRAMEWORKS.map((f) => f.id), "hugo", "wordpress", "html"];

/**
 * Work out which framework the project in `dir` uses, from a Hugo config, package.json dependencies, or WordPress /
 * plain HTML files. Returns null when there is nothing to go on.
 */
export function detectFramework(dir: string): Framework | null {
  if (isHugo(dir)) return HUGO;
  const pkg = readJson(join(dir, "package.json"));
  if (pkg) {
    const deps = { ...(pkg.dependencies as object), ...(pkg.devDependencies as object) } as Record<string, string>;
    const found = FRAMEWORKS.find((f) => f.packages.some((p) => p in deps));
    const ui = Object.entries(UI_LIBRARIES).filter(([p]) => p in deps).map(([, label]) => label);
    // a plain Vite app is described by its UI library in recipes ("Vite / React / Vue"); meta-frameworks by name
    if (found) return { id: found.id, name: found.name, labels: found.id === "vite" ? [...found.labels, ...ui] : found.labels };
  }
  if (existsSync(join(dir, "wp-config.php")) || existsSync(join(dir, "wp-content")) ||
    (existsSync(join(dir, "style.css")) && existsSync(join(dir, "functions.php")))) {
    return { id: "wordpress", name: "WordPress", labels: ["WordPress"] };
  }
  if (existsSync(join(dir, "index.html"))) return { id: "html", name: "plain HTML", labels: ["plain HTML"] };
  return null;
}

/** How to build and serve each framework for measuring, and where it listens by default. */
const PRODUCTION: Record<string, { command: string; url: string }> = {
  next: { command: "npm run build && npx next start", url: "http://localhost:3000" },
  nuxt: { command: "npm run build && node .output/server/index.mjs", url: "http://localhost:3000" },
  astro: { command: "npm run build && npx astro preview", url: "http://localhost:4321" },
  sveltekit: { command: "npm run build && npx vite preview", url: "http://localhost:4173" },
  vite: { command: "npm run build && npx vite preview", url: "http://localhost:4173" },
  cra: { command: "npm run build && npx serve -s build", url: "http://localhost:3000" },
  gatsby: { command: "npm run build && npx gatsby serve", url: "http://localhost:9000" },
  "react-router": { command: "npm run build && npm start", url: "http://localhost:3000" },
  eleventy: { command: "npx @11ty/eleventy && npx serve _site", url: "http://localhost:3000" },
  // `docusaurus serve` sends files with no compression and no cache header (checked), so its numbers look worse
  // than any real host's; `serve` compresses
  docusaurus: { command: "npm run build && npx serve build", url: "http://localhost:3000" },
  vitepress: { command: "npx vitepress build && npx vitepress preview", url: "http://localhost:4173" },
  // `hugo server` is a dev server (live reload, no minifying); --minify is what most Hugo hosts' build commands use
  hugo: { command: "hugo --gc --minify && npx serve public", url: "http://localhost:3000" },
  html: { command: "npx serve .", url: "http://localhost:3000" },
};

/**
 * The command that builds and serves a production version of the project, and the page to measure. Dev servers are
 * slow on purpose, so measuring one gives meaningless numbers. Null for WordPress, which runs on its own server.
 * Given the project folder, a VitePress site kept in docs/ (where `vitepress init` suggests) is built from there.
 */
export function productionServe(framework: Framework, dir?: string): { command: string; url: string } | null {
  const serve = PRODUCTION[framework.id];
  if (!serve) return null;
  if (framework.id === "vitepress" && dir && !existsSync(join(dir, ".vitepress")) && existsSync(join(dir, "docs", ".vitepress"))) {
    return { ...serve, command: "npx vitepress build docs && npx vitepress preview docs" };
  }
  return serve;
}
