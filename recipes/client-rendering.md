# Recipe: client-rendering

**Fixes:** a slow LCP when the largest element is not in the HTML the server sends. The audit says so under
"LCP element": *not in the HTML the server sends: JavaScript draws it*.

In a client-rendered app (a single-page app), the server sends an almost empty page with a `<div id="root">` and a
script tag. Nothing appears until the browser has downloaded, parsed and run all of that JavaScript, and only then
can it start loading the hero image. On a mid-range phone that easily adds 1-3 seconds to LCP, and no amount of
image tuning removes it. The LCP breakdown usually shows most of the time as "waiting to start" or "drawing".

## Find it
- `vitalsfix audit` fetches the page's HTML (before any JavaScript runs) and looks for the LCP element in it: the
  image's file name, or the first words of its text.
- Check by hand: `curl -s http://localhost:3000/ | grep -c "your headline"` prints 0 when the text is not there.
- Measure with `--throttled`, before and after. Lighthouse normally calculates its times, and for a page that JavaScript
  draws they can leave out the wait for the scripts: three such apps got a first paint of 0.6-0.8 s calculated and
  1.7-3.1 s with a slowed connection. Prerendering the slowest of them then looked like a step back (LCP 0.6 s to 3.0 s
  calculated) while a visitor's wait went from 3.1 s to 0.7 s.

## Fix, in this order
1. **Make the first screen static HTML.** Prerender (build the page to HTML at build time) or server-render it, so
   the headline and hero image are in the HTML. The JavaScript then only makes it interactive ("hydration"). This is
   the lasting fix: LCP no longer depends on how fast the phone runs the app.
2. **If you can't prerender yet, make the JavaScript the first screen needs smaller**, so it finishes sooner. Load
   everything below the first screen, and heavy widgets on it (3D canvases, maps, charts), with lazy imports
   (`React.lazy(() => import("./Rest"))` inside `<Suspense>`). On a real Vite + React + three.js portfolio, the
   first-screen bundle went from 338 KB to 95 KB (gzip) and LCP from 2.6 s to 0.75 s (score 82 -> 87, 3 runs each).
   Those are calculated times: with a connection slowed for real, this and self-hosted fonts took LCP from 3.2 to 1.9 s.
   See `vitalsfix recipe unused-code` and `vitalsfix recipe main-thread`.

## When the HTML is there, but the app throws it away
The audit says *React throws away the HTML the server sent and draws the page again*, or Svelte (`hydration-mismatch`). The app started, its
first render was not the same as the HTML, and React drew everything around that place again. The page looks right, so nobody
notices, but the largest element now comes from JavaScript. On an article of a
[TanStack Start site](https://github.com/karngyan/karngyan.com) one component wrote a `<p>` around text that Markdown had already put in a
`<p>`. With a `<div>` there instead, LCP went from 3.0 s to 0.9 s and the score from 95 to 100 (two rounds of 3 runs each).
- **HTML that can't stay as written.** A `<p>` can't hold a `<p>`, `<div>`, `<ul>`, `<pre>`, `<table>` or heading, an `<a>` can't
  hold an `<a>`, and a `<tr>` needs a `<tbody>` around it: the browser moves such elements out. The audit names the first one it
  finds. In MDX, text on lines of its own inside a component becomes a `<p>`, so the component around it needs a `<div>`.
- **Something that differs between server and browser:** dates and numbers in the visitor's language or time zone, `Date.now()`,
  `Math.random()`, `typeof window` checks, `localStorage`. Draw the server's version first and change it in `useEffect`
  (`onMounted` in Vue).
- Run the dev server and open the page: the console then shows the two versions next to each other.
- `suppressHydrationWarning` is for one text that has to differ, such as a time. It doesn't repair wrongly nested HTML.

Vue corrects the parts that differ and keeps the rest, so there it costs less.

Svelte 5 empties the whole page and draws all of it again. On a SvelteKit test page with a list of 1,500 items, LCP went from 1.45 s to 2.2 s (3
runs each), and a production build only leaves the address `svelte.dev/e/hydration_mismatch` in the console. Two causes:
- **A block inside a paragraph**, such as `<p>{@html text}</p>` with text from a CMS that has its own `<p>` or `<div>`. Put a `<div>` around it.
- **Something removes the comments from the HTML.** Svelte finds its place by comments such as `<!--[-->`. Without any of them it starts over,
  and then there is no message at all (LCP 1.8-2.1 s in the same test). Look for an HTML minifier in `transformPageChunk`, in the build or in
  front of the server, and turn off its option for removing comments (`removeComments` in html-minifier-terser).

Angular doesn't start at all in that second case (error NG0507). On a new Angular app with `provideClientHydration()` the page looked right, its score
was 100, and a button did nothing when clicked. It looks for the comment `<!--nghm-->`: leave the comments in the HTML.

## When the text was there before
The audit says under "LCP element": *it was on the screen before: the app drew it again*. Chrome counts a new element that is even a few
pixels larger, so LCP is the moment the app wrote the text a second time. Visitors could read it from the first paint on, and nothing about pictures, fonts
or CSS changes this LCP. It came up on the About page of the [Angular portfolio](../examples/angular-portfolio.md) and on a docs site made
with Analog, whose Markdown pages are set as `[innerHTML]`, which Angular writes again when it starts. Go on with the other problems in
the list. What does help is fewer scripts before the app starts (`vitalsfix recipe unused-code`), or drawing that text without the app.

## By framework
- **Next.js:** pages are server-rendered or prerendered by default. If the LCP element is missing from the HTML, the
  component that draws it has `"use client"` and waits for data or state in `useEffect`, or is loaded with
  `dynamic(..., { ssr: false })`. Fetch the data in a Server Component instead and keep `ssr: false` for things below
  the first screen.
- **Nuxt:** server-rendered by default. Look for `ssr: false` in nuxt.config, `<ClientOnly>` around the hero, or data
  fetched in `onMounted`; use `useFetch` / `useAsyncData`, which run on the server. For a static host, `nuxi generate`.
- **Astro:** pages are static HTML. A missing LCP element is inside a component with `client:only`; switch to
  `client:load` (rendered on the server, then made interactive) or make the hero a plain `.astro` component. It can
  also be a box in the HTML whose text an inline script fills from another server's API, such as Fuwari's GitHub
  repository card (`::github{repo="owner/repo"}`), which asks `api.github.com` in every reader's browser. Fetch that
  data when the site is built instead: a rehype plugin (they may be `async`) that runs after the one making the card
  can fetch the repository, write its text into the card and drop the script. On Fuwari's markdown-extended post the
  card was the largest element in 2 or 3 of 5 runs, with LCP 3.2 to 3.9 s; filled at build time (and its 64 px
  avatar put in the page as a data URL), all 15 runs of three rounds gave 1.5 s, and the page went from 360 to 333 KB.
  See the [Fuwari example](../examples/fuwari.md).
- **SvelteKit:** server-rendered by default. Look for `export const ssr = false` in a `+page.js` / `+layout.js`; for
  a static site use `export const prerender = true` with `@sveltejs/adapter-static` instead.
- **Vite:** prerender with `vite-react-ssg` (React) or `vite-ssg` (Vue), or move to a framework that
  renders on the server (React Router framework mode, Next.js, Nuxt). `vike` adds prerendering to an existing Vite
  app for both React and Vue.
- **Create React App:** `react-snap` prerenders each route after `react-scripts build` (add `"postbuild":
  "react-snap"` and switch `ReactDOM.createRoot` to `hydrateRoot` when the root already has content). Create React
  App is no longer maintained, so moving to Vite plus `vite-react-ssg`, or to Next.js, is the longer-term fix.
- **Gatsby:** every page is prerendered as HTML. A missing LCP element is drawn only in the browser: a
  `typeof window` check or `useEffect` state around it, `loadable(..., { ssr: false })`, or a client-only route
  (`matchPath`, `[...]` splat pages). Get its data in a page query or `getServerData` so it is in the HTML.
- **React Router / Remix:** server-rendered by default. Look for `ssr: false` in react-router.config.ts (SPA mode; add
  `prerender: ["/", ...]` for the pages people land on), or for data loaded only in a `clientLoader`, which shows the
  `HydrateFallback` first: load it in `loader` instead.
- **TanStack Start:** server-rendered by default. Look for `ssr: false` or `ssr: "data-only"` on the route (or `defaultSsr` in the router), for
  `<ClientOnly>` around the first screen, and for `spa: { enabled: true }` in vite.config. To send finished files, use
  `tanstackStart({ prerender: { enabled: true, crawlLinks: true } })`: it writes an `index.html` for every page it can reach by links.
- **WordPress:** pages come from the server already. If the hero is missing from the HTML, a page builder, slider or
  block renders it with JavaScript; use a core Cover or Image block for the first screen instead.
- **Docsify:** it can't write HTML files: every visitor's browser downloads the Markdown and draws it. The page's text is asked for only
  after the last script has run, so ask for it at once, with this in the `<head>`, before the stylesheets (it follows the address, so it also works for
  `/#/guide`; leave it out with `routerMode: 'history'`, `basePath` or `alias`, where the file is somewhere else):
  ```html
  <script>
    for (const file of [location.hash.slice(2).split("?")[0].replace(/\/$/, "/README") || "README", "_sidebar"])
      document.head.append(Object.assign(document.createElement("link"), { rel: "preload", as: "fetch", crossOrigin: "anonymous", href: file + ".md" }));
  </script>
  ```
  Name only files the site has (`_navbar`, `_coverpage`). On a site with a dozen scripts this and a `<link>` instead of an `@import` for its fonts moved the first paint from 1.9 to
  1.4 s and LCP from 7.6 to 7.2 s; on a new site with one script it won less than 0.1 s. When first visits have to be faster than that, VitePress reads the same
  Markdown and writes finished HTML.
- **Plain HTML:** write the first screen into the HTML file itself instead of building it with JavaScript
  (`document.createElement`, `innerHTML`, a template library) after load.
- **VuePress:** every page is prerendered to HTML at build time, then Vue takes over. What sits in `<ClientOnly>`, or is
  filled in `mounted`, is missing from that HTML: keep the first screen out of them.
- **VitePress:** every page is prerendered to HTML at build time, then Vue takes over. What sits in `<ClientOnly>`,
  or is filled in `onMounted`, is missing from that HTML: keep the hero and the first screen out of them.
- **Docusaurus:** every page is prerendered to HTML at build time, then React takes over. What sits in
  `<BrowserOnly>`, or only appears after a `useEffect`, is missing from that HTML: keep the first screen out of them.
- **Angular:** without `@angular/ssr` the server sends an empty `<app-root>`. `ng add @angular/ssr` adds prerendering for every
  route without a parameter (`RenderMode.Prerender` in `app.routes.server.ts`) and hydration. For a host that only takes files, set
  `"outputMode": "static"` in angular.json. When the build stops with "The operation was aborted due to timeout", a component starts
  a timer that never ends (a typing effect, a slideshow, `setInterval`): start it in `afterNextRender(() => ...)`, which only runs in
  the browser, and keep what it changes in a signal (the callback runs outside Angular's zone, so with `zone.js` a plain field
  no longer updates the page: checked on 21). With routes loaded by `loadComponent`, add `withEnabledBlockingInitialNavigation()`
  to `provideRouter`: without it Angular emptied the finished page until the route's file had arrived (CLS 0.097, 0 with it). On an
  [Angular portfolio](../examples/angular-portfolio.md) prerendering took the first paint from 3.1 s to 0.7 s.
- **Analog:** server-rendered by default. Look for `ssr: false` in `analog({ ... })` in vite.config, and for what a component only does in the
  browser (`afterNextRender`, `isPlatformBrowser`). `prerender: { routes: ["/", "/blog"] }` writes finished files for the pages you list, and
  `static: true` leaves the server out.

## Don't
- Don't hide the prerendered HTML until JavaScript runs (`opacity: 0` on the root, a full-page loading spinner): the
  browser then counts the LCP only when it becomes visible.
- Don't let the prerendered HTML and the app's first render differ, or React/Vue will throw it away and draw again.
- Don't paste a copy of the hero into `index.html` as a placeholder while the app still starts with
  `createRoot(...).render()`. React removes the placeholder and draws a new element, which becomes a new, later LCP.
  On a real Vite + React portfolio this took LCP from 2.6 s to 11.2 s and the score from 82 to 56 (3 runs each),
  although First paint dropped to 0.75 s. Prerendering works because the app then hydrates (`hydrateRoot`) the HTML
  that is already there instead of replacing it.

## Check
Re-audit. The "not in the HTML the server sends" line should be gone, and LCP and First paint should drop. Compare
with `vitalsfix compare` over 3 runs each.
