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

## Don't
- Don't delete code you haven't confirmed is unused on every page and in every state (logged in, mobile menu open,
  error states).
- Don't remove polyfills the project's browser targets need.

## Check
Re-audit, then click through the main pages and states. The unused bytes should drop and nothing should look or
behave differently.
