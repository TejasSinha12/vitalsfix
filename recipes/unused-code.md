# Recipe: unused-code

**Fixes:** `unused-javascript` and `unused-css-rules` (code that's downloaded but never runs or applies on this page).

## Find it
The audit lists the files and how many bytes of each go unused. Big numbers usually mean:
- a whole library imported for one function (lodash, moment, icon packs, UI kits),
- one bundle for every page instead of a bundle per route,
- old CSS frameworks or theme CSS that this page doesn't use.

## Fix JavaScript
1. **Import only what you use:** `import debounce from "lodash/debounce"`, not `import _ from "lodash"`. Replace heavy
   libraries with small ones (`moment` with `date-fns` or `Intl`).
2. **Split by route and load on demand:** `import()` for things only some pages or interactions need, e.g.
   `const Chart = lazy(() => import("./Chart"))` in React, `defineAsyncComponent` in Vue, `next/dynamic` in Next.js.
3. **Remove dead code and unused dependencies.** `npx knip` finds unused files, exports and dependencies.
4. **Check the bundle:** `npx vite-bundle-visualizer`, `@next/bundle-analyzer`, or `npx source-map-explorer`.

## Fix CSS
- Tailwind: make sure `content` (v3) or source detection (v4) covers the project, so unused classes are dropped.
- Remove CSS for components that no longer exist. Split CSS per page or component where the framework supports it.
- `npx purgecss` can find unused selectors, but **check the results by hand**: classes added by JavaScript look
  unused to it.
- **Bootstrap built from Sass: import only the parts the site uses.** Replace `@import "bootstrap/scss/bootstrap"`
  with the import list from Bootstrap's own `scss/bootstrap.scss`, keeping `functions`, `variables`, `maps`,
  `mixins`, `utilities`, `root`, `reboot` and `utilities/api` (with the theme's variables still before them), and
  leaving out each component whose classes appear in no built page (`grep -rl "card\|modal\|dropdown" dist`):
  cards, modals, dropdowns, carousels, accordions, toasts and the rest. Bootstrap's JavaScript doesn't need the CSS
  of components the page doesn't have. On Start Bootstrap's [Creative](../examples/startbootstrap-creative.md),
  leaving out 20 of its 38 imports took the (compressed) CSS from 29 KB to 19 KB gzipped and the first paint from
  1.2 s to 1.05 s, measured twice. Check the page looks the same at phone and desktop sizes, with menus open:
  there, every element's position, size and colors were compared, and none changed.
- **CSS inlined in the page** (the audit says "CSS inlined in the page's <style> tag"): some builds, Gatsby by
  default, put all global CSS into every page's HTML, so unused rules are downloaded again on every page and never
  cached. Look first at font packages: `@fontsource/<font>` imports every language subset. On Gatsby's blog starter,
  `@font-face` rules were 34 KB of the 52 KB home page HTML; importing only the Latin file and removing a font the CSS
  never used made the HTML 18 KB and LCP 150 ms sooner ([example](../examples/gatsby-starter-blog.md)).

## By framework
- **Next.js:** `next/dynamic` for heavy client components; `experimental.optimizePackageImports` in next.config for
  big icon and UI packages; check with `@next/bundle-analyzer`. Code in Server Components sends no JavaScript at all.
- **Nuxt:** prefix components with `Lazy` (`<LazyChart />`) to load them on demand; check with `npx nuxi analyze`.
- **Astro:** pages ship no JavaScript unless a component has a `client:` directive. Remove directives from components
  that don't need to be interactive. Unused CSS usually comes from global stylesheets imported in a layout.
- **SvelteKit:** code is split per route already; load heavy libraries with `import()` inside `onMount`.
- **Vite / React / Vue:** `React.lazy` + `Suspense` or `defineAsyncComponent`; check with `npx vite-bundle-visualizer`.
- **Gatsby / React Router / Remix / TanStack Start:** code is split per page or route already. What every page pays for is imported in
  shared places: `gatsby-browser.js`, `wrapRootElement` and layouts (Gatsby), `app/root.tsx` (React Router), `src/routes/__root.tsx` (TanStack Start). Move big
  imports into the page that uses them, or load them with `React.lazy`.
- **WordPress:** plugins often load their scripts and styles on every page. Dequeue them on pages that don't use them
  (`wp_dequeue_script` / `wp_dequeue_style` in the theme's functions.php, with a page condition).
- **Docsify:** its plugins are on every page, used or not. Load a big one only for the Markdown that needs it: `hook.afterEach` can wait. A
  site with live demos loaded all of Babel (791 KB, 206 KB compressed) everywhere for 9 of its 52 pages. This took LCP on its home page from 8.8 to 7.6 s:
  ```js
  function (hook) {
    hook.afterEach((html, next) => {
      if (window.Babel || !html.includes("export default")) return next(html);
      const script = document.createElement("script");
      script.src = "libs/babel.min.js";
      script.onload = script.onerror = () => next(html);
      document.head.append(script);
    });
  },
  ```
  Comments (Gitalk, Disqus) are at the end of the page: start them from an `IntersectionObserver`.
- **Plain HTML:** load page-specific scripts only on the page that uses them, and drop libraries the page no longer
  calls (old jQuery plugins, sliders). A theme built with Sass (Start Bootstrap's templates: `src/scss/styles.scss`) can
  import only the Bootstrap parts it uses (see Fix CSS).
- **Hugo:** with Tailwind or PurgeCSS, turn on `build.buildStats` so Hugo writes the classes it used to
  `hugo_stats.json`, and point the CSS tool at that file. Load page-specific JavaScript only on the page types that
  use it (`{{ if eq .Section "docs" }}`), with `js.Build` per entry.
- **Angular:** routes written with `component:` are all in the main script. `loadComponent: () => import('./about/about').then((m) =>
  m.About)` gives each its own file (on a prerendered or server-rendered site with `withEnabledBlockingInitialNavigation()` in
  `provideRouter`, or the page is emptied while that file loads), and `@defer` does the same for a part of a page. A component's CSS file that
  `@import`s the global stylesheet carries a copy of all of it: use `styles` in angular.json for that.
- **Analog:** every page in `src/app/pages/` has its own file already. What is imported in `app.ts`, `app.config.ts` or a layout page is loaded
  everywhere: use `@defer` for the heavy parts, and register only what pages need.

## Don't
- Don't delete code you haven't confirmed is unused on every page and in every state (logged in, mobile menu open,
  error states).
- Don't remove polyfills the project's browser targets need.

## Check
Re-audit, then click through the main pages and states. The unused bytes should drop and nothing should look or
behave differently.
