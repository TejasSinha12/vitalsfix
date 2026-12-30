# Recipe: modern-javascript

**Fixes:** `legacy-javascript-insight` (polyfills and old-browser code sent to modern browsers),
`duplicated-javascript-insight` (the same library in the bundle more than once), `unminified-javascript` and
`unminified-css`.

These are build settings, not page code: one change in the build config usually fixes them for every page.

## Legacy JavaScript
The audit lists the files and the signals it found (`Array.prototype.includes` polyfill, `@babel/plugin-transform-
classes`, ...). Every browser in use today supports modern JavaScript, so this code is pure extra weight.
1. **Set a modern browser target.** Add to package.json: `"browserslist": ["defaults and fully supports es6-module"]`,
   or `build.target: "es2020"` in Vite.
2. **Stop polyfilling everything:** remove `import "core-js"` / `import "@babel/polyfill"` at the entry, or set
   `useBuiltIns: "usage"` in `@babel/preset-env` so only what's needed is added.
3. **If old browsers really matter** to the user, ship two builds (`@vitejs/plugin-legacy` does this) so modern
   browsers still get the small one. Ask the user before dropping support.

## Duplicated JavaScript
The audit names the module that appears twice, e.g. `node_modules/lodash`. Usually two packages depend on different
versions, or the same code is in two bundles.
1. `npm ls <package>` to see who pulls in each copy. Update the packages so they agree on one version, or add an
   `overrides` (npm) / `resolutions` (yarn) / `pnpm.overrides` entry to force one version, then run the tests.
2. Replace whole-library imports with per-function imports (`lodash-es`, `date-fns`) so the bundler can share and
   drop what isn't used.
3. If two entry points each bundle the same library, let the bundler split it into a shared chunk (default in Vite,
   webpack's `splitChunks`).

## Unminified files
Production builds minify by default. Unminified files usually mean the audit is running against a dev server (measure
`build` + `preview` instead), or a file is copied as-is from `public/` / `static/` (minify it, or import it so the
bundler handles it).

## By framework
- **Next.js:** modern browsers are the default target; remove custom Babel config (`.babelrc`) if nothing needs it, so
  SWC is used. Check `browserslist` in package.json isn't set to old browsers.
- **Vite / Astro / SvelteKit / Nuxt:** `build.target` (Vite's default is already modern). `@vitejs/plugin-legacy`
  adds the legacy build; remove it if the user doesn't need old browsers.
- **webpack / Create React App:** set `browserslist` production targets, and `useBuiltIns: "usage"` for core-js.
- **Gatsby:** Gatsby compiles for the `browserslist` in package.json (default `>0.25%, not dead`). Narrow it to
  the browsers you support to drop old-browser code.
- **React Router / Remix / TanStack Start:** built with Vite, so `build.target` in vite.config (already modern by default).

- **WordPress:** themes and plugins come prebuilt, so you can't change their build. Look for plugins that load their
  own copy of a library WordPress already has (a second jQuery), and for the same library loaded by two plugins.
- **Plain HTML:** use the `.min.js` / `.min.css` builds of libraries, and their modern (ES module) builds where they
  have one. A theme's own Sass build often writes expanded CSS: ask for compressed output
  (`style: "compressed"` in `sass.compile`, `outputStyle: 'compressed'` in the older `sass.renderSync` that Start
  Bootstrap's `scripts/render-scss.js` uses). On Creative that took the CSS from 245 KB to 203 KB (31 KB to 29 KB
  gzipped); the first paint didn't move, so do it, but expect more from importing less (`unused-code` recipe).
- **VuePress:** 2.x with Vite builds for modern browsers. 1.x builds for old ones: set `evergreen: true` in
  `.vuepress/config.js`.
- **VitePress:** set Vite options under `vite` in `.vitepress/config` (`vite: { build: { target } }`); the default
  target is already modern. Old-browser code usually comes from a dependency of a theme component.
- **Docusaurus:** `browserslist.production` in package.json decides how much old-browser code is added (the
  starter has `>0.5%, not dead, not op_mini all`). Narrow it if your visitors use recent browsers.
- **Hugo:** `hugo --minify` minifies HTML, CSS, JS and SVG in the build. Bundle scripts with `js.Build` (esbuild)
  and `"minify" true`, with a modern `"target"` such as `"es2020"`, instead of copying ready-made files from
  `static/`.
- **Jekyll:** Sass files that Jekyll builds (a `.scss` file with front matter, like minima's `assets/main.scss`)
  come out unminified unless `_config.yml` has `sass:` with `style: compressed` (minima's CSS: 9.8 KB to 7.2 KB,
  checked on Jekyll 4.4). Jekyll doesn't bundle or minify JavaScript: minify scripts before they go in `assets/`.
- **Angular:** the browsers `ng build` writes for are in `.browserslistrc` (none in a new project: modern ones only). Delete old
  entries such as `IE 11` or `> 0.5%`.
- **Analog:** `build.target` in vite.config. New projects have `['es2020']`; delete `build.target` for Vite's newer default.

## Don't
- Don't drop support for browsers the user's visitors use. If unsure, ask, or keep a legacy build.
- Don't force one version of a package with `overrides` without running the tests.

## Check
Re-audit. The bundle should be smaller and these checks gone. Then run the project's tests and click through the page.
