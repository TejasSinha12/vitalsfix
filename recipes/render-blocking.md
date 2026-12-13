# Recipe: render-blocking

**Fixes:** `render-blocking-insight` (scripts and stylesheets that stop the page from showing until they download).

## Find them
The audit lists each blocking file and how long it delays the first paint. Look for them in the `<head>`.

## Fix scripts
- Add **`defer`** to scripts that don't need to run before the page shows (almost all of them). `defer` keeps the
  order; `async` doesn't, so use `async` only for independent scripts like analytics.
- Or use `type="module"`, which is deferred by default.
- Move third-party widgets (chat, analytics, ads) to load after the page, or on interaction.

## Fix stylesheets
- Keep one small stylesheet for what's visible at the top (critical CSS) and load the rest without blocking:
  `<link rel="preload" href="/rest.css" as="style" onload="this.rel='stylesheet'">` plus a `<noscript>` fallback.
- Remove stylesheets that aren't used on this page (see the `unused-code` recipe).
- Load fonts' CSS with `preconnect` to the font host, or self-host the fonts.

## By framework
- **Next.js:** its own bundles are already deferred. What blocks is usually a `<script>` or `<link>` added by hand in
  the root layout or `_document`: use `next/script` with `strategy="afterInteractive"` or `"lazyOnload"`.
  Its own CSS files do block the first paint. `experimental: { inlineCss: true }` in `next.config` puts the CSS in the
  HTML instead: on the blog starter, first paint went from 755 to 603 ms on the home page and 905 to 602 ms on a post,
  for about 4 KB more per page ([example](../examples/nextjs-blog-starter.md)). Worth it for small CSS (Tailwind);
  measure it when the CSS is big, since it is then sent with every page instead of cached.
- **Nuxt / Astro / SvelteKit / Vite:** their own bundles are already deferred. Look for tags added by hand in
  `app.head` (nuxt.config), a layout's `<head>` (Astro), `src/app.html` (SvelteKit) or `index.html` (Vite).
- **SvelteKit:** stylesheets in `static/` linked from `<svelte:head>` are not bundled or hashed: each one blocks
  the page and can't be cached for long. Move them to `src/lib/` and `import '$lib/.../file.css'` in
  `+layout.svelte`, so Vite makes one hashed file in `/_app/immutable/`. On a SvelteKit blog starter with 12 such
  files, first paint went from 1680 to 753 ms on the blog list and from 1533 to 1365 ms on the home page
  (5 runs each). Then the main image became the slow part (fix it next, see `vitalsfix recipe images`)
  ([example](../examples/sveltekit-blog-starter.md)).
- **Create React App:** the bundle is already deferred. Look in `public/index.html` for tags added by hand, and in
  `src/*.css` for `@import url(https://fonts.googleapis.com/...)`, which blocks the page until Google answers:
  self-host the font instead (see `vitalsfix recipe fonts`).
- **Eleventy:** a `<link rel="stylesheet">` to a small CSS file can be inlined with the bundle plugin:
  `<style>{% getBundle "css" %}</style>` (eleventy-base-blog does this). Keep big CSS as a file so it is cached.
- **Gatsby:** Gatsby inlines its own CSS and defers its scripts. Blocking tags come from `gatsby-ssr.js`
  (`setHeadComponents`), the Head API or `react-helmet`: move scripts out of the head or use `<Script>` from
  `gatsby`.
- **React Router / Remix:** its `<Scripts />` are deferred modules. Each stylesheet in a `links` export blocks while
  its route shows, so keep the root's CSS small and import page CSS in the route that uses it.
- **Plain HTML / WordPress:** add `defer` to `<script src>` tags in the head.
- **VitePress:** its scripts are deferred modules and its CSS is one file. Blocking tags come from `head` in
  `.vitepress/config` or from `transformHead`. VitePress also links `/vp-icons.css` (the social link icons, about
  5 KB) in every page; it is small, so leave it.
- **Docusaurus:** its scripts are deferred; the CSS is one file (`styles.<hash>.css`) with the theme and every
  page's CSS. On the classic starter it was the only blocking file (150 to 300 ms of a 0.9 s first paint), so keep
  `src/css/custom.css` small, and add `async` or `defer` to anything in `scripts` or `headTags` in the config.
- **Hugo:** build CSS with Hugo Pipes (`{{ $css := resources.Get "css/main.css" | minify | fingerprint }}`, plus
  `css.TailwindCSS` or `css.Sass` first if the site uses them). When the file is small, inline it instead of
  linking it: `<style>{{ $css.Content | safeCSS }}</style>`. Measure both: inlining adds the CSS to every page's HTML.
- **Jekyll:** themes often link Bootstrap, Font Awesome and Google Fonts from CDNs in the layout's front matter or
  `_includes/head.html`, and each one blocks the page. Jekyll's own Sass (`assets/css/*.scss` with front matter) can
  bundle the site's CSS into one file. A `<script>` without `defer` in the body (a search widget in the nav) blocks
  everything after it: add `defer` and run its setup code on `DOMContentLoaded`.

## Don't
- Don't defer a script that inline code right after it depends on, without also deferring that code.
- Don't make the page flash unstyled: keep the CSS for the top of the page blocking or inlined.

## Check
Re-audit. First paint (FCP) should drop and `render-blocking-insight` should be gone or smaller. Then click around
the page to make sure nothing broke.
