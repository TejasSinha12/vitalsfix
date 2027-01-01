# Recipe: server

**Fixes:** `document-latency-insight` (the HTML itself arrives late: slow server, redirects, or no compression) and
`modern-http-insight` (files served over HTTP/1.1 instead of HTTP/2 or HTTP/3).

Nothing on the page can start until the HTML arrives, so a slow server delays every other number.

## Find it
The audit shows which part failed: redirects, server response time (aim for under 600 ms, ideally under 200 ms),
or text compression. **Measure a production build:** dev servers are always slow and uncompressed, so this finding
on a dev server means nothing.

## Fix redirects
When a redirect is the only thing that failed, the audit says "The page's address redirects to another one first" and
gives the final address. Each redirect is at least one more round trip, about 150 ms on slow 4G, even when the local
server answers in 1 ms. (`npx serve` sends `/about.html` on to `/about`: on your own host that may not happen, so check
there before changing links.)
- Link to the final URL. Common chains: `http://` -> `https://`, `example.com` -> `www.example.com`, missing or extra
  trailing slash, `/` -> `/en/`. Each hop is a full round trip.
- Put the canonical URL in links, sitemaps and the place the audit started from.

## Fix a slow server response
1. **Serve static HTML when the page is the same for everyone.** Pre-render it at build time, or cache the rendered
   HTML at the CDN (`Cache-Control: public, s-maxage=60, stale-while-revalidate=600`).
2. **Find the slow work** in the request handler: database queries run one after another (run them in parallel,
   add an index), calls to other APIs on every request (cache them), heavy work that could happen at build time.
3. **Stream the HTML** so the `<head>` and top of the page leave the server before slow data is ready
   (React `Suspense` with streaming, Astro/SvelteKit streaming).

## Fix compression
- Turn on Brotli or gzip for HTML, CSS, JS, JSON and SVG. Most hosts do this already; it's usually missing on a
  hand-rolled Node/Express server (`compression` middleware) or nginx without `gzip on;`.

## Fix HTTP/1.1
- HTTP/2 lets many files share one connection. Most CDNs and hosts (Vercel, Netlify, Cloudflare, nginx with
  `listen 443 ssl http2;`) already use it. When a local test server is HTTP/1.1, this finding is about the local
  server, not production: say so instead of changing code.

## By framework
- **Next.js:** make pages static where possible (no `cookies()`/`headers()`/uncached `fetch` in pages that don't need
  them); use `export const revalidate = 60` for pages that change sometimes; `loading.tsx` for streaming.
- **Nuxt:** Nuxt's own server (`node .output/server/index.mjs`) sends files uncompressed. Add
  `nitro: { compressPublicAssets: true }` so the build writes `.br` and `.gz` copies it can send, and prerender pages
  that are the same for everyone with `routeRules: { "/": { prerender: true } }` so the HTML is compressed too: on the
  starter, 183 KB became 62 KB and first paint went from 800 to 660 ms ([example](../examples/nuxt-starter.md)). Use
  `swr: 60` for pages that change, and compress their HTML in front of Nuxt (most hosts and CDNs do).
- **Astro:** static output by default; for server pages, cache with `Astro.response.headers.set("Cache-Control", ...)`.
- **SvelteKit:** `export const prerender = true`; `setHeaders({ "cache-control": ... })` in load functions.
- **Vite / Create React App / plain HTML:** the site is static files, so a slow response comes from the host or server config: use a
  static host or CDN, and turn on compression (`compression` middleware in Express, `gzip on;` in nginx).
- **Gatsby:** pages are static files by default. For `getServerData` pages, return
  `{ props, headers: { "Cache-Control": "public, max-age=60, s-maxage=600" } }` so a CDN can cache them, or switch the
  page back to static.
- **React Router / Remix:** a slow response is a slow `loader`. Run independent requests with `Promise.all`, stream
  slow data (return the promise and render it with `<Await>`), set `Cache-Control` with the route's `headers`
  export, and list static routes in `prerender` in react-router.config.ts.
- **TanStack Start:** a slow response is a slow `loader` or `beforeLoad`. Run independent requests with `Promise.all`, return the promise
  of slow data and draw it with `<Await>`, set `Cache-Control` with the route's `headers`, and prerender pages that are the same for
  everyone (`prerender: { enabled: true, crawlLinks: true }`). `vite preview` of a build without Nitro doesn't compress the HTML (checked on 1.170):
  "No compression applied" may not be true on your host.
- **WordPress:** a page cache plugin, PHP 8+, and an object cache (Redis) for slow database queries.
- **VitePress:** the site is static files in `.vitepress/dist`, so the host decides compression and caching.
  `vitepress preview` sends files uncompressed (checked), so a compression problem measured there may already be
  fixed by your host (Netlify, Vercel, Cloudflare Pages and GitHub Pages compress); measure with a server that
  compresses to see the real numbers.
- **Docusaurus:** the site is static files in `build/`, so the host decides compression and caching.
  `docusaurus serve` sends everything uncompressed (checked: the 486 KB `main.js` went out as is), so measure with
  `npx serve build` or your host instead.
- **Hugo:** the site is static files in `public/`, so the host decides compression and caching. `hugo server` is
  a dev server with live reload: measure `hugo --gc --minify` served from `public/` (for example `npx serve public`).
- **Zola:** the site is static files in `public/`, so the host decides compression and caching. `zola serve` is a dev server
  with live reload: measure `zola build` served from `public/` (for example `npx serve public`).
- **Pelican:** the site is static files in `output/`, so the host decides compression and caching. `pelican --listen` compresses
  nothing: measure `pelican content -s publishconf.py` served with `npx serve output`.
- **VuePress:** the site is static files in `.vuepress/dist` inside the docs folder, so the host decides compression and
  caching. Measure the output of `vuepress build docs` with `npx serve docs/.vuepress/dist`, not `vuepress dev`.
- **Hexo:** the site is static files in `public/`, so the host decides compression and caching. Measure
  `npx hexo generate` with `npx serve public`; `hexo server` sends files uncompressed unless `server.compress` is on.
- **Jekyll:** the site is static files in `_site/`, so the host decides compression and caching. `jekyll serve` runs
  on WEBrick, which sends every file uncompressed and with `Cache-Control: no-store` (checked on Jekyll 4.4): measure
  `JEKYLL_ENV=production bundle exec jekyll build` served from `_site/` (for example `npx serve _site`).
- **MkDocs / Zensical:** the site is static files in `site/`, so the host decides compression and caching. `mkdocs serve`
  and `zensical serve` send every file uncompressed (checked on MkDocs 1.6.1 and Zensical 0.1.3): measure the output of
  `mkdocs build` or `zensical build` with `npx serve site`.
- **Sphinx:** the site is static files in `_build/html/`, so the host decides compression and caching. `sphinx-autobuild` sends
  every file uncompressed (checked on 2025.08.25): measure the output of `sphinx-build -b html` with `npx serve docs/_build/html`.
  Open pages without a `/` at the end: `/topics/selectors/` makes the browser look for the CSS in the wrong folder, and the audit
  then says files are missing.
- **mdBook:** the site is static files in `book/`, so the host decides compression and caching. Measure the output of
  `mdbook build` with `npx serve book`, not `mdbook serve`, which adds a live-reload script to every page.
- **Quarto:** the site is static files in `_site/` (`_book/` for a book), so the host decides compression and caching.
  Measure the output of `quarto render` with `npx serve _site`, not `quarto preview`, which sends every file uncompressed
  (the main stylesheet is 490 KB there, 66 KB compressed) and with `no-store`.
- **Angular:** a prerendered or client-rendered site is static files in `dist/<project>/browser`, so the host compresses them. The
  `server.ts` of `ng add @angular/ssr` sends everything uncompressed (checked on 22.3): `npm i compression`, then
  `app.use(compression())` before `express.static`. "URL with hostname ... is not allowed" means your address is missing from
  `security.allowedHosts` in angular.json, or from the `NG_ALLOWED_HOSTS` variable.
- **Analog:** its Node server sends everything uncompressed (checked on 3.2: a script of 318 KB, 84 KB compressed).
  `nitro({ compressPublicAssets: true })` in vite.config writes compressed copies of the files and prerendered pages, which it then
  sends. (In Analog 2 the same options go under `nitro` in `analog({ ... })`.) Pages made on request stay uncompressed: let the host or proxy in front do that, or prerender them.

## Don't
- Don't cache pages that show user-specific data (cart, account) at the CDN.
- Don't chase this finding on a dev server.

## Check
Re-audit. The failed points of `document-latency-insight` should pass, and FCP and LCP should drop by about the time
saved on the server.
