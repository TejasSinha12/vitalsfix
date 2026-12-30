# Recipe: main-thread

**Fixes:** `bootup-time` (JavaScript takes long to run), `mainthread-work-breakdown` (the browser is busy),
`forced-reflow-insight` (scripts force layout again and again), `inp-breakdown-insight` (slow response to taps and
clicks, the INP Core Web Vital) and `viewport-insight` (no mobile viewport tag).

The browser has one main thread. While JavaScript runs on it for more than 50 ms at a time (a "long task"), the page
can't respond to taps, scroll smoothly or paint. That shows up as Total Blocking Time (TBT) in the lab and as INP for
real visitors.

## Find it
- `bootup-time` lists the scripts that take the longest to run. Usually it's one big bundle or a third party (for
  third parties, use the `third-parties` recipe).
- `inp-breakdown-insight` splits the slowest interaction into input delay (the thread was busy with something else),
  processing (your event handler is slow) and presentation delay (rendering the result is slow).
- `forced-reflow-insight` points at the function and line that reads layout (`offsetHeight`,
  `getBoundingClientRect()`, `scrollTop`) right after changing styles, which forces the browser to lay out the page
  again.

## Fix, in this order
1. **Send less JavaScript** to start with: split by route and load heavy parts (editors, charts, maps, modals) only
   when needed with dynamic `import()`. See the `unused-code` recipe.
2. **Break up long tasks.** In a long loop or a big handler, give the browser a chance to respond:
   `await scheduler.yield()` (with a fallback `await new Promise(r => setTimeout(r, 0))`) every few milliseconds.
3. **Make event handlers do the visible part first,** then the rest after the next paint: update the UI, then
   `requestAnimationFrame(() => setTimeout(rest, 0))` for analytics, saving and other work.
4. **Batch layout reads and writes.** Read all the sizes first, then write all the styles. Never read a size inside a
   loop that also changes styles. Use `ResizeObserver` / `IntersectionObserver` instead of measuring on scroll.
5. **Move heavy computing to a Web Worker** (parsing big JSON, search indexes, image processing).
6. **Add the viewport tag** if it's missing: `<meta name="viewport" content="width=device-width, initial-scale=1">`.
   Without it, mobile browsers may wait before treating a tap as a click.

## By framework
- **React / Next.js / TanStack Start:** less hydration work: keep components server-only where they don't need state (Server
  Components in the App Router); `next/dynamic` or `React.lazy` for heavy components; `useTransition` /
  `startTransition` for updates that can wait (filtering a big list); memoise expensive renders.
- **Vue / Nuxt:** `defineAsyncComponent`, `<LazyMyComponent>` in Nuxt, `<ClientOnly>` only where needed; `shallowRef`
  for big data.
- **Astro:** use `client:visible` or `client:idle` instead of `client:load` for islands that don't need to work
  immediately, or no `client:` directive at all for static parts.
- **Svelte / SvelteKit:** dynamic `import()` in `onMount` for heavy widgets.

- **Vite / plain HTML:** dynamic `import()` for heavy modules; look for the biggest scripts with
  `npx vite-bundle-visualizer`, or the Performance panel in Chrome DevTools.
- **WordPress:** each plugin can add its own scripts; sliders, page builders and jQuery plugins are the usual cost.
  Load them only on pages that use them.
- **Angular / Analog:** `@defer` for heavy components, `ChangeDetectionStrategy.OnPush`, and no `zone.js` (new projects since Angular 21 are
  without it). With `@angular/ssr`, `provideClientHydration(withIncrementalHydration())` and `@defer (hydrate on viewport)` leave parts
  of the page as HTML until they are needed.

## Don't
- Don't remove features to save time. Load them later instead.
- Don't wrap everything in `setTimeout`: work the user is waiting for should still happen right away.

## Check
Re-audit. Blocking time (TBT) should drop. For INP, test the interaction the audit named, or use Lighthouse's
timespan mode in Chrome DevTools while clicking it.
