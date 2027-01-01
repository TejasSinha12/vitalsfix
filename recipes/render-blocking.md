# Recipe: render-blocking

**Fixes:** `render-blocking-insight` (scripts and stylesheets that stop the page from showing until they download)
and `hidden-until-load` (vitalsfix's own check: a class on the page hides its content until everything has loaded).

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
- **Load lightbox and gallery CSS without blocking** (the audit marks it "a lightbox, only used after a click"):
  SimpleLightbox, GLightbox, Fancybox, PhotoSwipe and the like style a picture viewer that opens on a click, so the
  first paint doesn't need it:
  `<link rel="preload" href="simpleLightbox.min.css" as="style" onload="this.onload=null;this.rel='stylesheet'">`
  plus `<noscript><link rel="stylesheet" href="simpleLightbox.min.css"></noscript>`. On Start Bootstrap's
  [Creative](../examples/startbootstrap-creative.md) this alone changed nothing while three other CDN stylesheets
  still blocked the page; once it was the last one, it moved the first paint from 1.42-1.44 s to 1.05 s.
- **Copy stylesheets from CDNs to your own site** (the audit marks them "from another server"). Before a file on
  another server can start downloading, the browser looks that server up and opens a new secure connection, while
  the page stays blank. Get the same version from npm (`npm pack bootstrap@4.4.1`, then take
  `dist/css/bootstrap.min.css`) and check it is the very same file by its `integrity` hash:
  `echo "sha384-$(openssl dgst -sha384 -binary bootstrap.min.css | base64)"`. Font Awesome's CSS loads its fonts
  from `../webfonts/`, so copy that folder next to its `css/` folder. Then give these files a long cache time on your
  host (the CDN did; `npx serve` and many static hosts don't, and the `caching` check will list them). On
  [beautiful-jekyll](../examples/beautiful-jekyll.md), copying Bootstrap 4.4.1 and Font Awesome 6.5.2 moved the first
  paint from 1.8 s to 1.5-1.6 s on every page, measured twice in both orders.
- **Take pictures and fonts out of the stylesheet** (the audit says how much of it they are). Written into the CSS as `data:` addresses they
  hold back the whole page, also one for a box far down the page: on a test page a 290 KB picture took the first paint from 0.8 to 2.3 s. Save
  them as files and write `url(/hero.webp)`. Builds do this by themselves below a size: Vite's `build.assetsInlineLimit`, webpack's
  `parser.dataUrlCondition.maxSize`. Small icons under 2 to 4 KB can stay.
- Load fonts' CSS with `preconnect` to the font host, or better, self-host the fonts (see the `fonts` recipe): on the
  same site, self-hosting Lora and Open Sans moved the first paint again, from 1.5 s to 1.35 s.

## Show the page before it has finished loading
The audit's `hidden-until-load` finding means a script puts a class on `<body>` (or the HTML has it), the CSS hides
content with it (`body.is-preload #header > * { opacity: 0 }`), and the script takes it off after the window's `load`
event: after every image, font and script, not only what the first screen needs. HTML5 UP's templates do this for
their opening animation (`is-preload`, or `is-loading` in older ones).
- "Under a solid layer" in the finding means a `::before` or `::after` covers the element until then (HTML5 UP's Forty:
  `body.is-preload #banner:after { opacity: 1.0 }`). Lighthouse counts the picture under it as shown, so LCP looks
  better than what visitors get. The same fix shows it.
- Delete the lines that add and remove the class (in HTML5 UP's `main.js`, under "Disable animations/transitions until
  the page has loaded" or "Play initial animations on page load"), and the class from the `<body>` tag if it is there.
  The page then starts in its final state. **The opening animation goes too**, so ask the site's owner first.
- **Measure CLS right after.** Hidden elements that move don't count as layout shift; visible ones do. On HTML5 UP's
  [Dimension](../examples/html5up-dimension.md) this alone took the speed index from 4.0-4.3 s to 1.7 s, but LCP only
  from 2.9-3.2 s to 2.9-3.0 s (the text then waited for its fonts), and CLS went from 0.19 to 0.77: a script moved the
  header, which nobody had seen while it was hidden. Fix the fonts (`vitalsfix recipe fonts`) and the shift
  (`vitalsfix recipe layout-shift`) with it: all together, LCP was 0.9 s and CLS 0.002.

## By framework
- **Next.js:** its own bundles are already deferred. What blocks is usually a `<script>` or `<link>` added by hand in
  the root layout or `_document`: use `next/script` with `strategy="afterInteractive"` or `"lazyOnload"`.
  Its own CSS files do block the first paint. `experimental: { inlineCss: true }` in `next.config` puts the CSS in the
  HTML instead: on the blog starter, first paint went from 755 to 603 ms on the home page and 905 to 602 ms on a post,
  for about 4 KB more per page ([example](../examples/nextjs-blog-starter.md)). Worth it for small CSS (Tailwind);
  measure it when the CSS is big, since it is then sent with every page instead of cached.
- **Nuxt / Astro / SvelteKit / Vite:** their own bundles are already deferred. Look for tags added by hand in
  `app.head` (nuxt.config), a layout's `<head>` (Astro), `src/app.html` (SvelteKit) or `index.html` (Vite).
- **Astro:** its own CSS files block the first paint, and Astro only puts files under 4 KB in the HTML.
  `build: { inlineStylesheets: "always" }` in `astro.config.mjs` puts all of it in the HTML. On Fuwari (5 blocking
  CSS files), first paint went from 1.2-1.5 s to 0.92-1.1 s on the home page and two posts, in two rounds of 5 runs.
  The cost: each page's HTML grew from 14-16 KB to 65-68 KB (gzip), sent again with every page instead of cached
  once, which suits sites where most visitors read one page ([example](../examples/fuwari.md)). Check `prefetch` in the
  same file first: with `defaultStrategy: 'viewport'` every page a link points to is downloaded with its own copy of the
  CSS. On [AstroWind](../examples/astrowind.md) the blog list went from 411 to 501 KB that way, and to 347 KB with
  `'hover'`, while first paint went from 0.90 s to 0.75-0.81 s.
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
- **TanStack Start:** its scripts are deferred modules, its stylesheet blocks. `tanstackStart({ server: { build: { inlineCss: true } } })` in
  vite.config puts the CSS in the HTML instead, but only CSS that is imported (`import "../styles.css"` in `src/routes/__root.tsx`), not
  what the starter does: `import appCss from "../styles.css?url"` with a `<link>` in `head`. That one stays a file, without a
  warning, and so does everything in versions that don't know the option (1.167). On the starter with its fonts
  self-hosted, first paint went from 1.4 to 1.1 s with a connection slowed for real (`--throttled`); the calculated times showed no gain
  (0.76 and 0.93 s). It adds the whole stylesheet (26 KB before compression there) to every page, so measure it when yours is big.
- **Docsify:** leave its scripts at the end of `<body>` without `defer` or `async`, whatever is said about other pages here. Docsify starts
  as soon as the HTML has been read, which with `defer` is before its plugins have arrived: on a real site the search box was
  gone, with no error (4.6; 4.13 and 5 start in the same way). What helps is loading fewer of them: see `vitalsfix recipe unused-code`.
- **Plain HTML / WordPress:** add `defer` to `<script src>` tags in the head. Look for `@import` at the top of the
  CSS too: HTML5 UP's templates get Google Fonts and Font Awesome that way, so both wait for `main.css` first. Link
  Font Awesome's CSS in the HTML and put the fonts on the site. On Dimension that took the first paint from 1.6-1.7 s
  to 0.9-1.4 s.
- **VuePress:** its scripts are deferred and its CSS is one file. Other blocking tags come from `head` in the config: give
  scripts there `defer: true`.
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
  `_includes/head.html`, and each one blocks the page. Copy the files to `assets/vendor/` and list them with the
  site's own stylesheets (beautiful-jekyll: move them from `common-ext-css` to `common-css` in `_layouts/base.html`).
  Jekyll's own Sass (`assets/css/*.scss` with front matter) can bundle the site's CSS into one file. A `<script>`
  without `defer` in the body (a search widget in the nav) blocks everything after it: add `defer` and run its setup
  code on `DOMContentLoaded`.
- **Hexo:** themes link an icon font from a CDN and add jQuery with a lightbox. On a new site with the default theme
  (Landscape 1.1), three changes took the home page from 92 to 98-100, the first paint from 1.6 s to 1.3 s, LCP from 3.3 s
  to 1.7-2.3 s and the page from 402 to 208 KB:
  1. **The lightbox:** `fancybox: false` in `_config.landscape.yml`, when posts don't need pictures that open on a click.
  2. **The banner**, 225 KB: save a smaller one as `source/css/images/banner.webp` (`cwebp -q 60` made it 53 KB) and set
     `banner: "images/banner.webp"` in the same file. The first two took it to 98.
  3. **The icon font:** save this as `scripts/late-icons.js` in the site's folder; Hexo runs it on every build. The icons
     come a moment after the text:
     ```js
     hexo.extend.filter.register("after_render:html", (html) =>
       html.replace(/<link rel="stylesheet" href="([^"]*(?:awesome|icons)[^"]*)">/g,
         `<link rel="stylesheet" href="$1" media="print" onload="this.media='all'"><noscript>$&</noscript>`));
     ```
- **MkDocs:** Material links two stylesheets of its own, one from Google Fonts (see `vitalsfix recipe fonts`) and each file
  in `extra_css`; all block the page. This hook puts the ones on your site in the HTML. Save it as `inline_css.py` next to
  `mkdocs.yml` and add `hooks: [inline_css.py]` (Zensical 0.1.3 skips hooks without a word):
  ```python
  import posixpath
  import re
  from pathlib import Path

  LINK = re.compile(r'<link rel="stylesheet" href="([^":]+)">')  # no ":", so files on other servers stay links
  FILE = re.compile(r"""url\((['"]?)(?!data:|https?:|/|#)([^'")]+)\1\)""")


  def on_post_build(config):
      for page in Path(config.site_dir).rglob("*.html"):
          def inline(link):
              file = (page.parent / link[1]).resolve()
              if not file.is_file():
                  return link[0]
              css = re.sub(r"/\*# sourceMappingURL.*?\*/", "", file.read_text("utf-8"))
              # fonts and pictures in the CSS are found from the CSS file's folder: write them from the page's
              folder = posixpath.dirname(link[1])
              css = FILE.sub(lambda m: f"url({posixpath.normpath(posixpath.join(folder, m[2]))})", css)
              return f"<style>{css}</style>"
          page.write_text(LINK.sub(inline, page.read_text("utf-8")), "utf-8")
  ```
  On [HTTPX's docs](../examples/httpx-docs.md) the first paint went from 1.05 s to 0.8 s. The cost: each page's HTML grew from 7 to 30 KB (gzip), sent
  again with every page instead of cached once. Good for a site where most visitors read one page. Not tried together with
  `navigation.instant`, which swaps pages without a reload: click through the site after.
- **Sphinx:** with the pydata theme (NumPy, pandas, scikit-learn and many scientific projects; checked on 0.17.1, 0.20.0 and 0.24.0): every page loads
  the search index of the whole site, and a 1.5 MB script that draws icons the theme's CSS draws as well. Extensions add more:
  1. **Search index:** the theme uses it on other pages only with `search_as_you_type`, which is off unless `html_theme_options`
     turns it on. Look for `search_as_you_type = false` in a built page. Leave the three search scripts in if it says `true`.
  2. **Icons:** `scripts/fontawesome.js` is only needed for icons a project registers itself in JavaScript (`fa-custom`).
  3. **Jupyter widgets:** nbsphinx adds `embed-amd.js` (354 KB) to every page. With no interactive widgets in the notebooks, set
     `nbsphinx_widgets_path = ""` in `conf.py`.

  The theme has no setting for 1 and 2. This takes the scripts out of the built pages, all but `search.html`. Add it to `conf.py`:
  ```python
  from pathlib import Path
  import re

  # the search index and its tools, and the script that draws icons which the theme's CSS draws too
  UNUSED = re.compile(r'\s*<script[^>]* src="[^"]*(?:searchtools|language_data|searchindex|scripts/fontawesome)\.js[^"]*"></script>')


  def drop_unused_scripts(app, exception):
      if exception or app.builder.format != "html":
          return
      for page in Path(app.outdir).rglob("*.html"):
          if page.name != "search.html":
              page.write_text(UNUSED.sub("", page.read_text("utf-8")), "utf-8")


  def setup(app):
      app.connect("build-finished", drop_unused_scripts)
  ```
  If `conf.py` already has a `setup`, add the `app.connect` line to it. On the home pages of
  [NumPy's and pandas' docs](../examples/numpy-pandas-docs.md) the score went from 46 to 98 and from 37 to 90-97. After it, search for
  something, and look at a page of each kind for missing icons.
- **mdBook:** two changes that only work together. On copies of two pages of [the Rust book](../examples/rust-book.md) they took the score
  from 90 to 100 and from 96 to 100, and LCP from 2.0-2.1 s to 1.1-1.3 s.
  1. **Fonts:** save `theme/fonts/fonts.css` next to `book.toml` with only a comment in it (`/* system fonts */`; an empty file is
     ignored). mdBook then leaves out its Open Sans and Source Code Pro, and readers see their own fonts. The text changes look, so
     ask the site's owner.
  2. **Scripts:** run `mdbook init --theme` in a scratch book, copy its `theme/index.hbs` to yours, and write `defer` in every
     `<script src=` tag. Leave the scripts without `src` as they are. Copy the file again after an update of mdBook.

  Then try the search, the sidebar and the theme menu.
- **Quarto:** every page loads its scripts (search, menus, copy buttons, Mermaid's 738 KB on pages with a diagram) in the `<head>`
  without `defer`. Quarto runs a script of yours after each render, so save this as `speed.ts` next to `_quarto.yml`; it needs
  nothing installed:
  ```ts
  for (const file of (Deno.env.get("QUARTO_PROJECT_OUTPUT_FILES") ?? "").split("\n")) {
    if (!file.endsWith(".html")) continue;
    const html = await Deno.readTextFile(file);
    // Jupyter's interactive plots bring require.js, which breaks scripts that run after it: leave those pages alone
    if (/\/require(\.min)?\.js"/.test(html)) continue;
    const end = html.indexOf("</head>");
    const head = html.slice(0, end)
      // Quarto's own scripts wait for the page and still run in the same order
      .replace(/<script (?=src="[^"]*(?:site_libs\/(?:quarto-|bootstrap|clipboard)|\/polyfill\.min\.js))(?![^>]*type="module")/g, "<script defer ")
      // the icons' stylesheet doesn't hold back the text
      .replace(/<link (?=[^>]*bootstrap-icons\.css)/g, `<link media="print" onload="this.media='all'" `);
    await Deno.writeTextFile(file, head + html.slice(end));
  }
  ```
  ```yaml
  project:
    type: website
    post-render: speed.ts
  ```
  Pages with `require.js` (checked: with it, `defer` broke Quarto's own scripts) and other people's scripts stay as they are. Then
  do the font step in the `fonts` recipe. On [Quarto's own docs](../examples/quarto-docs.md) both together took a page with a diagram from 46 to 85 and LCP
  from 7.4 s to 2.0 s, and a new Quarto site from 89 to 98. Try the search, the light/dark button and a diagram after.
- **Angular:** `ng build` puts the CSS of the first screen in the page and loads the rest without blocking, but only for its own
  stylesheets. A `<link rel="stylesheet">` to another server in `src/index.html` still blocks: install the package
  (`npm i @fortawesome/fontawesome-free`) and list its CSS under `styles` in angular.json instead.
- **Analog:** `src/styles.css` becomes one file that blocks (Angular's own build puts the CSS of the first screen in the page, Analog's
  doesn't), so keep it small. A `<link>` to another server in `index.html` costs more: see `vitalsfix recipe fonts`.

## Don't
- Don't defer a script that inline code right after it depends on, without also deferring that code.
- Don't make the page flash unstyled: keep the CSS for the top of the page blocking or inlined.

## Check
Re-audit. First paint (FCP) should drop and `render-blocking-insight` should be gone or smaller. Then click around
the page to make sure nothing broke.
