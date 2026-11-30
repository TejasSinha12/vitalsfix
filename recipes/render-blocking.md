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
- **Next.js / Nuxt / Astro / Vite builds** already defer their own bundles. What blocks is usually something added by
  hand in `<head>` or a `_document`/`app.html`/layout: third-party `<script>` tags and CSS links. In Next.js use
  `next/script` with `strategy="afterInteractive"` or `"lazyOnload"`.
- **Plain HTML / WordPress:** add `defer` to `<script src>` tags in the head.

## Don't
- Don't defer a script that inline code right after it depends on, without also deferring that code.
- Don't make the page flash unstyled: keep the CSS for the top of the page blocking or inlined.

## Check
Re-audit. First paint (FCP) should drop and `render-blocking-insight` should be gone or smaller. Then click around
the page to make sure nothing broke.
