# Recipe: request-chains

**Fixes:** `network-dependency-tree-insight` (files that can't start downloading until another file has arrived).

## Find them
The audit lists the longest chain: the page loads file A, A asks for B, B asks for C... Each step is a full round
trip to the server before the next one can even start. On a phone on 4G that's often 150 ms or more per step.
Common chains:
- a stylesheet that `@import`s another stylesheet, or a font from a CSS file loaded by another CSS file
  (the audit marks it "found through @import in main.css");
- a script that loads another script, which loads the real app;
- the main image or font only mentioned in CSS or JavaScript, so the browser finds it late;
- requests to a new domain (CDN, font host, API) that first need a DNS lookup and a TLS handshake;
- icons or data that a script asks another server's API for (the audit marks them "icons fetched from Iconify's
  API" or "data a script fetches from another server"). They start only after the scripts have downloaded and run,
  and then wait on a server you don't control.

When the longest "chain" is a single script or stylesheet the page links itself (the audit says "only a script the
page links itself" or "only a stylesheet..."), nothing waits on another file and there is nothing to flatten: move on
to the bigger problems. If that stylesheet holds back the first paint, the render-blocking finding lists it. The same
goes for a chain made only of a lightbox's files (PhotoSwipe, GLightbox, Fancybox...) that a script adds after the
page has loaded: they are used after a click on a picture, and nothing on screen waits on them. The same again for
Astro's `page.<hash>.js` and `prefetch.<hash>.js` ("only Astro's link prefetching"): they are what the `prefetch` option
in `astro.config` adds. On [AstroWind](../examples/astrowind.md), putting both in one file changed no number. And for a
stylesheet followed by a font with `font-display: swap`: the text is on screen before the font.

## Fix
1. **Flatten the chain.** Replace CSS `@import` with separate `<link rel="stylesheet">` tags in the HTML (or let the
   bundler inline it). Load the real script directly instead of through a loader script.
2. **Preload what's found late** and is needed at the top of the page (one or two files, not everything):
   `<link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>`
   `<link rel="preload" href="/hero.avif" as="image" fetchpriority="high">`
3. **Preconnect to other domains** the page needs early, at most 3 or 4:
   `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>`
   The audit lists "Preconnect candidates" when Lighthouse finds good ones.
4. **Link the final address of a redirect.** A file marked "reached through a redirect" was asked for at an address
   that answered "moved", often a `-latest.js` or an unversioned CDN URL. The browser then waits a full round trip
   before it even asks for the real file. Link the versioned address the redirect pointed to (Start Bootstrap's
   templates link `sb-forms-latest.js`, which redirects to `sb-forms-0.4.1.js`), and update it on purpose when you
   want a new version.
5. **Self-host** small third-party files (fonts, a library from a CDN) so they come from your own domain with no
   extra connection.
6. **Bundle the icons the site uses.** Iconify's components (`@iconify/svelte`, `@iconify/react`, `@iconify/vue`)
   fetch each icon from `api.iconify.design` the first time it is shown. Put the few icons the site uses into the
   bundle instead: pick them from the `@iconify-json/<set>` package with `getIcons()` from `@iconify/utils` into a
   small file that calls `addCollection(...)`, and import that file where `Icon` is used. On Fuwari the six icons
   came to a 3 KB file, and the request to Iconify left every page. No number moved there (the icons are small and
   nothing waited on them), so do it after the bigger problems; with `astro-icon` or `unplugin-icons` the icons are
   already in the HTML or bundle.
7. **Fetch data when the site is built**, not in the reader's browser, when it is the same for everyone (a GitHub
   repository's description and stars, a list of posts). See `vitalsfix recipe client-rendering`: on Fuwari's post
   with a GitHub card, that took LCP from 3.2-3.9 s in some runs to 1.5 s in all of them.

## By framework
- **Next.js:** `next/font` removes the font chain; `<Image priority />` preloads the main image. Avoid loading
  scripts from inside other client components' effects when they could be in the page.
- **Astro / Vite / SvelteKit / Create React App:** CSS imported in components is bundled into `<link>` tags, so chains usually come from
  hand-written `@import url(...)` in global CSS or from fonts. Use Fontsource instead of a Google Fonts `@import`.
- **Nuxt:** `@nuxt/fonts` self-hosts fonts; use `useHead({ link: [{ rel: "preload", ... }] })` for one-off preloads.
- **Eleventy:** CSS added with `{% css %}` can be inlined with `<style>{% getBundle "css" %}</style>` (no request
  at all) instead of `<link href="{% getBundleFileUrl "css" %}">`. A small JS bundle loaded with
  `<script type="module" src="{% getBundleFileUrl "js" %}">` also shows up as a chain, but see "Don't" below.
- **Gatsby:** swap Google Fonts `@import`s and font plugins for Fontsource; images from `gatsby-plugin-image` load
  from the HTML, not from JavaScript.
- **React Router / Remix:** route files are already preloaded with `modulepreload`. A chain usually means data comes
  from a `clientLoader` (HTML, then JavaScript, then the data): fetch it in `loader` so it arrives with the HTML.
- **TanStack Start:** route files are already preloaded with `modulepreload`. A chain usually means an `@import` in the stylesheet (the
  starter has one for Google Fonts: see `vitalsfix recipe fonts`) or data loaded in a `useEffect`: load it in the route's `loader`, so
  it arrives with the HTML.
- **Plain HTML / WordPress:** look for `@import` in the theme's CSS (HTML5 UP's templates start `main.css` with two,
  Font Awesome and Google Fonts) and for `<script>` tags that inject more scripts.
- **VuePress:** page scripts are already preloaded. Chains come from `@import` in `.vuepress/styles/`, and from components
  that fetch data in `mounted`: read that data at build time in the config or a plugin instead.
- **VitePress:** page scripts are already preloaded with `modulepreload`. Chains come from `@import` or font URLs
  in the theme's CSS, and from components that fetch data in `onMounted`; load that data at build time with a
  data loader (`*.data.ts`) instead.
- **Docusaurus:** on the classic starter the only chain is the HTML, then its CSS file. An `@import` in
  `src/css/custom.css` or a Google Fonts link in `stylesheets` adds one or two more steps: self-host instead.
- **Sphinx:** themes built on `basic` and `classic` chain their stylesheets (Flask's docs: `flask.css` imports `pocoo.css`,
  which imports `basic.css`; Python's docs: `classic.css` imports `basic.css`). Put them into one file after the build, in
  `conf.py`:
  ```python
  import re
  from pathlib import Path

  def join_imports(app, error):
      if error or app.builder.format != "html":
          return
      static = Path(app.outdir) / "_static"
      rule = re.compile(r'@import\s+(?:url\()?["\']?([\w.-]+\.css)["\']?\)?\s*;')

      def joined(css):
          return rule.sub(lambda m: joined(static / m[1]) if (static / m[1]).exists() else m[0], css.read_text("utf-8"))

      for css, text in [(css, joined(css)) for css in static.glob("*.css")]:
          css.write_text(text, "utf-8")

  def setup(app):
      app.connect("build-finished", join_imports)
  ```
  On a copy of Flask's docs that took first paint from 1.36 s to 1.05 s (3 runs, twice). The score was already 99 and LCP
  moved 0.1 s at most, so do it after the bigger problems. If `conf.py` already has a `setup`, add the `connect` line there.
- **MkDocs / Zensical:** with `repo_url` set, Material asks GitHub's API for the repository's stars and version on every
  visit. The audit says "only Material for MkDocs asking for the repository's stars" and ranks it last: on
  [HTTPX's docs](../examples/httpx-docs.md) nothing moved without it. To drop the request (a privacy rule, GitHub's limit of 60 an hour), copy
  `material/templates/partials/source.html` to `partials/source.html` in your `custom_dir` and delete
  `data-md-component="source"`; the link stays, the numbers go. An `@import` in an `extra_css` file is a real chain: put the
  address in `extra_css` in `mkdocs.yml` instead. Do it together with the theme's Google Fonts (`vitalsfix recipe fonts`): on
  Typer's docs, two `@import`s made into links changed nothing (first paint 1.9 s before and after, 3 runs, twice), because
  the theme's own Google stylesheet held the page back just as long.
- **Angular:** the scripts a lazy route needs are found only after the main script has run. Prerendered pages
  (`ng add @angular/ssr`) have a `modulepreload` for each of them in the HTML (checked on 21).
- **Analog:** a page's own script is found only after the main one has run (no `modulepreload` for it in the HTML, checked on 3.2). The text of a
  server-rendered page doesn't wait for it. Load data in the page's `.server.ts` file (`load`), so it arrives with the HTML.

## Don't
- Don't preload everything. Each preload competes with the main image for bandwidth; more than a few makes it slower.
- Don't preconnect to domains the page doesn't use in the first seconds.
- Don't chase a chain of one small deferred or `type="module"` script. It doesn't hold back the first paint. On
  eleventy-base-blog, inlining its 2 KB module script cleared this check and the caching check on 3 pages, but no
  number moved (5 runs each) and every page got 1.4 KB bigger, with the script no longer cached between pages.

## Check
Re-audit. The longest chain should be shorter, and FCP or LCP should drop if the chain was in the way of the first
paint or the main image.
