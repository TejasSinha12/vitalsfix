# Recipe: fonts

**Fixes:** `font-display-insight` (text stays invisible while web fonts download), `font-family-mismatch`
(vitalsfix's own check: a `font-family` name in the CSS almost matches an `@font-face` name, so that font never loads)
`old-font-format` (vitalsfix's own check: fonts sent as TTF, OTF or WOFF instead of WOFF2), `unused-preload`
(vitalsfix's own check: a preloaded file the page doesn't use), `icon-font` (vitalsfix's own check: icon fonts
such as Font Awesome, downloaded whole for a few icons, see step 6), `icon-script` (vitalsfix's own check: an icon
script such as Font Awesome's `all.js` that holds every icon, see step 7), `icon-italic` (vitalsfix's own check: icons
written as `<i>` tags make the browser download the italic font, see step 8), `font-hinting` (vitalsfix's own check:
fonts on your site that carry hinting only Windows uses, see step 9), `font-characters` (vitalsfix's own check: fonts
sent with every language's characters, see step 10), and `cls-culprits-insight` when every layout
shift it explains was made by a web font arriving (see step 5).

## Fix
1. Add **`font-display: swap`** to every `@font-face`, so text shows in a fallback font straight away. The audit lists the
   fonts with `block`, `auto` or nothing, which hide their text for up to 3 seconds. Leave icon fonts on `block`. Then check
   CLS: when the font arrives the text is drawn again, and if the fallback has different sizes the page jumps. On
   [beautiful-jekyll](../examples/beautiful-jekyll.md) adding `&display=swap` to the Google Fonts links took a post's
   CLS from 0.004 to 0.117 (over the 0.1 limit) for 0.3 s of LCP; it wasn't kept. Keep swap only with step 5, or
   when CLS stays under 0.1. With step 5 the same site's CLS went to 0.002-0.004 on every page.
2. **Preload** the one or two fonts used at the top of the page:
   `<link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>`. With `font-display: swap`
   text is drawn in a fallback font first, so a preload only helps when the font file is found late (deep in a CSS
   chain); measure it, and remove it if nothing moves. A preloaded font is downloaded on every page, even pages that
   never use it: preload only the regular font, not italic or bold styles that appear further down (on the Hugo docs
   home page, which has no italic text, dropping the italic preload saved 82 KB). The `unused-preload` check loads
   the page in Chrome and lists each preloaded font that no text on the page is drawn in. A font preload needs
   `crossorigin` even on your own site: without it the browser can't use the preload and downloads the font a
   second time (the check says so). The check also lists any other preloaded file (a stylesheet, script or image)
   the page didn't use within 3 seconds of loading: remove that preload, or fix its `as` value if the page does use
   the file.
3. **Use WOFF2** and only the weights and character sets you use. A TTF or OTF file is converted without changing the
   font: `pip install fonttools brotli`, then
   `python -c "from fontTools.ttLib import TTFont; f=TTFont('Inter.ttf'); f.flavor='woff2'; f.save('Inter.woff2')"`.
   Point the `@font-face` `src` at the new file with `format("woff2")`, and change any preload to
   `type="font/woff2"`. WOFF2 is smaller even than a TTF the server compresses: on the Hugo docs site two variable
   fonts went from 202 KB (gzipped TTF) to 161 KB ([example](../examples/hugo-docs.md)). Fontsource's default import
   (`import "@fontsource/merriweather"`) brings `@font-face` rules for every language; for an English site import the
   Latin file of each weight you use instead (`@fontsource/merriweather/latin-400.css`). A file named `.woff2` can
   be another format inside: the server then sends it as `font/woff2` and Lighthouse doesn't notice, so the audit
   reads the first bytes of the site's own fonts and lists these as "WOFF named .woff2". `head -c4 font.woff2`
   prints `wOF2` for a real WOFF2 file. Convert it the same way.
4. **Check each font is really used.** The `font-family` name in your CSS must match the `@font-face` name exactly:
   Fontsource variable fonts are named with "Variable" and a space (`"Montserrat Variable"`), so CSS asking for
   `"MontserratVariable"` never loads the font but still ships its `@font-face` rules. In the browser console,
   `[...document.fonts].filter(f => f.status === "loaded")` lists the fonts that actually loaded. The audit reports
   names that differ only in spaces, dashes or case as `font-family-mismatch`. Fix the name in the CSS (keep the font)
   or remove the `@font-face` and its import (drop the font), then look at the page: the text will change look.
5. **Give the fallback the web font's sizes**, so nothing moves when the font swaps in. Framework font tools do this
   for you (see below). Otherwise, generate the fallback with Capsize: `npm i -D @capsizecss/core @capsizecss/metrics`,
   then
   `node -e 'const {createFontStack}=require("@capsizecss/core"); console.log(createFontStack([require("@capsizecss/metrics/lora"), require("@capsizecss/metrics/timesNewRoman")]).fontFaces)'`
   (use `openSans` and `arial` for a sans-serif font; the package has a file per Google font). It prints an
   `@font-face` named "Lora Fallback" with `size-adjust`, `ascent-override`, `descent-override` and
   `line-gap-override` on the local Times New Roman. Paste it in your CSS and put the name right after the web font:
   `font-family: 'Lora', 'Lora Fallback', 'Times New Roman', serif`. On
   [beautiful-jekyll](../examples/beautiful-jekyll.md), self-hosting Lora and Open Sans with `font-display: swap`
   alone made the pages jump (CLS 0.099, 0.116 and 0.066); with the two fallbacks it was 0.004, 0.002 and 0.003. When
   the audit's layout-shift finding says every cause is a "Web font", this step is the fix. When it isn't enough,
   the audit says which web fonts have no sized fallback.
6. **Keep only the icons you use.** Font Awesome's solid and brands fonts are 153 KB and 115 KB as WOFF2 (about
   2,000 icons), Bootstrap Icons' font is 89 KB (about 1,300); a site usually shows a dozen. Cut them down with
   fonttools (`pip install fonttools brotli`), from the package's original font (`npm pack
   @fortawesome/fontawesome-free` has `webfonts/*.ttf`; `npm pack bootstrap-icons@<version>` has only
   `font/fonts/bootstrap-icons.woff2` and `.woff`, which fonttools reads too), the built site and the icon CSS it
   links, keeping the file names so the CSS still finds them. `P` is the icon class prefix: `fa` for Font Awesome,
   `bi` for Bootstrap Icons:
   ```bash
   P=fa                                            # or bi
   CSS=assets/vendor/fontawesome/css/all.min.css   # the icon CSS your pages link
   CODES=$(for i in $(grep -rhoE "$P-[a-z0-9-]+" _site --include="*.html" | sort -u); do
     grep -oE "\.$i::?before[^{]*\{ *content: *\"\\\\[0-9a-f]+\"" $CSS | grep -oE "[0-9a-f]+\"\$" | tr -d '"' | sed "s/^/U+/"
   done | paste -sd, -)
   for f in fa-solid-900 fa-brands-400; do
     pyftsubset webfonts/$f.ttf --unicodes=$CODES --flavor=woff2 --output-file=assets/vendor/fontawesome/webfonts/$f.woff2
   done
   ```
   (`_site` is the build folder: `dist`, `public`, `build` or `out` elsewhere.) A code that isn't in one of the fonts
   is skipped, so one list does for both. For Bootstrap Icons the loop is one font, written once as `--flavor=woff2`
   and once as `--flavor=woff` (its CSS lists both): `pyftsubset font/fonts/bootstrap-icons.woff2
   --unicodes=$CODES --flavor=woff2 --output-file=assets/vendor/bootstrap-icons/fonts/bootstrap-icons.woff2`.
   On [beautiful-jekyll](../examples/beautiful-jekyll.md) the site's 14 icons
   took the two fonts from 274 KB to 3 KB, the home page from 85 to 95 and its LCP from 4.4 s to 2.9 s (the icon
   fonts downloaded alongside Lora, which the largest text waits for). On Start Bootstrap's
   [Creative](../examples/startbootstrap-creative.md), its 5 Bootstrap Icons took the font from 89 KB to 1 KB and the
   CSS from 66 KB to under 1 KB. Run it again after adding an icon, or make it
   a build step. With a bundler, use SVG icons instead (`@fortawesome/fontawesome-svg-core` with only the icons you
   import, `unplugin-icons`, or `lucide`), which drops the icon CSS too. For Material Symbols from Google Fonts, add
   `&icon_names=home,search,...` (sorted A to Z) to the stylesheet address.

   Then cut the icon CSS the same way: it blocks the page, and nearly all of it is one rule per icon. This keeps every
   rule except those for icons no page uses (the first argument is the prefix again, `fa` or `bi`):
   ```bash
   node -e '
   const fs = require("fs"), [prefix, css, ...pages] = process.argv.slice(1);
   const used = new Set(pages.flatMap((p) => fs.readFileSync(p, "utf8").match(new RegExp(prefix + "-[a-z0-9-]+", "g")) ?? []));
   fs.writeFileSync(css, fs.readFileSync(css, "utf8").replace(/([^{}]+)\{\s*content:\s*"\\[0-9a-f]+";?\s*\}/g, (rule, sel) => {
     const names = [...sel.matchAll(new RegExp("\\.(" + prefix + "-[a-z0-9-]+)::?before", "g"))].map((m) => m[1]);
     return names.length && !names.some((n) => used.has(n)) ? "" : rule;
   }));
   ' fa assets/vendor/fontawesome/css/all.min.css $(find _site -name "*.html")
   ```
   On beautiful-jekyll, Font Awesome's CSS went from 103 KB to 17 KB (22.6 KB to 2.7 KB gzipped), about 20 KB less
   per page, and the first paint from 1.35 s to 1.2 s on every page, in two rounds of measuring.

7. **Draw icons as SVG at build time instead of with an icon script.** Font Awesome's SVG + JS version (`all.js`,
   1.4 MB, 520 KB to download) holds about 2,000 icons as JavaScript and turns each `<i class="fa-...">` into an
   `<svg>` in the browser. It is usually linked in the `<head>`, so the page stays blank until it has arrived and
   run. Do that work once when you build: this script replaces each `<i>` in the built pages with the icon's `<svg>`,
   writes Font Awesome's CSS for those SVGs (21 KB, 3 KB gzipped) to `css/fontawesome-svg.css` and links it, and
   removes the `all.js` / `solid.js` / `brands.js` / `regular.js` script tags. Install the packages at the version
   the site uses (`npm i -D @fortawesome/fontawesome-svg-core@6.3.0 @fortawesome/free-solid-svg-icons@6.3.0
   @fortawesome/free-regular-svg-icons@6.3.0 @fortawesome/free-brands-svg-icons@6.3.0`), save this as
   `fa-inline.mjs`, and run `node fa-inline.mjs dist` after each build (`dist` is the build folder):
   ```js
   // Draw Font Awesome icons at build time: replace each <i class="fa-..."> in the built HTML with the icon's <svg>,
   // write Font Awesome's small CSS for those SVGs next to the pages, and remove the all-icons script.
   // Usage: node fa-inline.mjs <build folder>
   import { mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
   import { join, relative, dirname } from "node:path";
   import { config, dom, icon } from "@fortawesome/fontawesome-svg-core";
   import { fas } from "@fortawesome/free-solid-svg-icons";
   import { far } from "@fortawesome/free-regular-svg-icons";
   import { fab } from "@fortawesome/free-brands-svg-icons";

   config.autoAddCss = false;
   const dir = process.argv[2] ?? "dist";
   const styles = { fas, "fa-solid": fas, far, "fa-regular": far, fab, "fa-brands": fab };
   const byName = {};
   for (const [prefix, set] of Object.entries(styles)) {
     byName[prefix] = {};
     for (const def of Object.values(set)) for (const n of [def.iconName, ...def.icon[2]]) byName[prefix][n] = def;
   }
   const pages = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".html"));
   const used = new Set();
   const missing = new Set();
   for (const page of pages) {
     const file = join(dir, page);
     let html = readFileSync(file, "utf8");
     html = html.replace(/<i class="([^"]*\bfa-[^"]*)"([^>]*)><\/i>/g, (tag, cls, attrs) => {
       const classes = cls.split(/\s+/);
       const prefix = classes.find((c) => styles[c]) ?? "fas";
       const name = classes.map((c) => c.replace(/^fa-/, "")).find((n) => byName[prefix][n] && n !== prefix);
       if (!name || attrs.trim()) return missing.add(cls), tag;
       used.add(`${prefix} ${name}`);
       const rest = classes.filter((c) => c !== prefix && c !== `fa-${name}`);
       return icon(byName[prefix][name], { classes: rest }).html.join("");
     });
     html = html.replace(/\s*<script[^>]*src="[^"]*font-?awesome[^"]*\/js\/(?:all|solid|regular|brands)(?:\.min)?\.js"[^>]*><\/script>/gi, "");
     const css = relative(dirname(file), join(dir, "css", "fontawesome-svg.css")).replaceAll("\\", "/");
     if (!html.includes("fontawesome-svg.css")) html = html.replace("</head>", `  <link href="${css}" rel="stylesheet" />\n</head>`);
     writeFileSync(file, html);
   }
   mkdirSync(join(dir, "css"), { recursive: true });
   writeFileSync(join(dir, "css", "fontawesome-svg.css"), dom.css());
   console.log(`${pages.length} pages, ${used.size} icons: ${[...used].sort().join(", ")}`);
   if (missing.size) console.log(`not found (left as <i>): ${[...missing].join(" | ")}`);
   ```
   It prints the icons it drew, and lists any `<i>` it couldn't (an unknown name, or other attributes on the tag) so
   you can check those by hand. Icons added later by JavaScript need the SVG in that script instead. On
   [Start Bootstrap's Agency](../examples/startbootstrap-agency.md) (10 icons) this took the score from 64 to 82, the
   first paint from 4.5 s to 1.5 s and LCP from 7.9 s to 4.8 s. Linking the icon CSS as its own file or adding it to
   the main stylesheet measured the same. With a bundler, import only the icons you use instead
   (`@fortawesome/fontawesome-svg-core` with `library.add(faBars, faXmark)`, `unplugin-icons`, or `lucide-react` /
   `lucide-vue-next`); the browser builds of Feather and Lucide hold every icon too.

8. **Don't let icon tags download the italic font.** `<i>` is italic, and even an empty one makes the browser load
   its own font in italic to lay out the line, though the icon is drawn in the icon font. Font Awesome's CSS sets
   `font-style: normal` on the tag; Bootstrap Icons sets it only on the `::before` that draws the icon. So a page
   with no italic text downloads its text font's italic file for nothing. Add, for Bootstrap Icons:
   ```css
   .bi, [class^="bi-"], [class*=" bi-"] { font-style: normal; }
   ```
   (the audit's `icon-italic` finding gives the selector for the icon classes it found). Check in the browser
   console that `[...document.fonts].filter(f => f.status === "loaded")` no longer lists an italic face. On Start
   Bootstrap's [Creative](../examples/startbootstrap-creative.md) the italic Merriweather (100 KB) went away: score
   93 to 96, LCP 3.2 s to 2.7 s, measured twice. It mattered more there because the fonts were on the site by then:
   moving them from Google Fonts had taken the first paint from 1.8 s to 1.2 s but LCP from 2.3 s to 3.2 s, as all
   three font files now downloaded alongside the hero image from the same server. After moving fonts, check LCP too.
   On Start Bootstrap's [Landing Page](../examples/startbootstrap-landing-page.md) the italic Lato was 15 KB and
   removing it moved nothing; there the icon font was what competed with the header: copying Lato and the whole
   Bootstrap Icons font (89 KB) to the site took the first paint from 1.5 s to 1.2 s but LCP from 2.33 s to 2.78 s,
   and cutting the icon font to the page's 6 icons (step 6, 1 KB) brought LCP to 2.25 s. When you move an icon font
   to your site, cut it down in the same change.
9. **Drop the hinting from fonts you copied to your site.** Hinting is a set of instructions in the font that only
   Windows uses to line small text up with the pixels; phones and Macs ignore it. Google Fonts sends each browser
   its own file (Lato 400: 23.6 KB with hinting for Windows, 14 KB without for Android), but a font on your own site
   is one file for everyone, and Fontsource's files keep the hinting. The audit's `font-hinting` finding lists the
   fonts and about how much each would lose. Remove it with fonttools, keeping every character and feature:
   ```bash
   pip install fonttools brotli
   for f in static/fonts/*.woff2; do
     pyftsubset "$f" --glyphs='*' --layout-features='*' --name-IDs='*' --name-languages='*' --notdef-outline \
       --no-hinting --flavor=woff2 --output-file="${f%.woff2}.nohint.woff2" && mv "${f%.woff2}.nohint.woff2" "$f"
   done
   ```
   A WOFF or TTF font (the audit reads those too) is written as WOFF2 in the same step: give pyftsubset the `.ttf`
   or `.woff` file with `--flavor=woff2 --output-file=Lato.woff2`, then point the `@font-face` at the new file with
   `format("woff2")`. Fontsource's Lato 400 as a hinted TTF is 60.5 KB (29.8 KB gzipped); this made it 13.7 KB.
   Or copy the files Google Fonts sends to Chrome on Android: fetch the CSS with that browser's user agent and
   download the `latin` files. Small text may look a little less sharp on Windows; keep the hinting for a site
   that mostly Windows users read at small sizes. On Hugo's [Stack theme](../examples/hugo-theme-stack.md), Lato
   300/400/700 from Fontsource were 70 KB; Google's unhinted files were 42 KB, 18 KB less per page, and LCP on the
   gallery post was 1.43 s instead of 1.58 s (5 runs, twice).
10. **Cut fonts on your site down to the characters you use.** Google Fonts cuts every font into pieces (Latin, Cyrillic,
    Greek...) and a browser downloads only the ones it needs; a font file you copied whole is sent whole. The audit's
    `font-characters` finding says how many characters each font has and how many the page uses. For a site in English or
    another Western European language, keep Google's Latin set and the arrows (this also drops the hinting, step 9):
    ```bash
    pip install fonttools brotli
    LATIN=U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+FEFF,U+FFFD
    pyftsubset lato-normal.woff2 --unicodes=$LATIN --layout-features='*' --no-hinting --flavor=woff2 --output-file=lato-normal.latin.woff2
    ```
    A character you cut is drawn in the next font of the list, so nothing disappears, but it looks different. For a site with
    more languages, write one file per piece and give each `@font-face` its `unicode-range`; the CSS Google Fonts sends has
    the ranges. Do step 1 first: it is what makes the text show sooner.

## By framework
- **Next.js:** `next/font` (`import { Inter } from "next/font/google"`) self-hosts, preloads and adds size-adjusted
  fallbacks. A font made in the root layout is preloaded on every page, used there or not. For one that only some pages
  use (a code font, a serif for articles), add `preload: false` to its options, or call it in the page or layout that
  uses it: it then loads only where text needs it. In a test app (Next.js 16.5) with a text, a code and a serif font in
  the root layout, that took 117 KB off the home page (307 to 190 KB). The score didn't change, as the text font still
  came first.
- **Nuxt:** `@nuxt/fonts`. **Astro:** the `fonts` option / Fontsource packages.
- **SvelteKit / Vite / Create React App:** self-host with Fontsource (`npm i @fontsource-variable/inter`, import it in
  the entry (`src/main.tsx`, `src/index.js`) or root layout) and preload the main file. Remove the Google Fonts
  `@import` from your CSS, and drop families the CSS never uses.
- **Gatsby:** self-host with Fontsource and import it in `gatsby-browser.js`; remove Google Fonts plugins
  (`gatsby-plugin-google-fonts`) and `<link>` tags added in `gatsby-ssr.js`. Gatsby inlines this CSS into every
  page's HTML, so import only the subsets and weights you use (`@fontsource/merriweather/latin-400.css`): on the blog
  starter that made the HTML 34 KB smaller and LCP 150 ms sooner.
- **React Router / Remix:** the `create-react-router` template links Google Fonts from `app/root.tsx`. Self-host with
  Fontsource imported there instead and remove the Google `links`: on the starter, first paint went from 1.5 s to
  0.76 s ([example](../examples/react-router-starter.md)). Fontsource names variable fonts "Inter Variable", so
  update `--font-sans` too. A preload from the root's `links` export
  (`{ rel: "preload", as: "font", type: "font/woff2", href, crossOrigin: "anonymous" }`) changed nothing there.
- **TanStack Start:** the starter of `tanstack create` loads two Google fonts with an `@import` at the top of `src/styles.css`: text waits for
  that stylesheet, then for Google's. Install them (`npm i @fontsource-variable/manrope`), import `@fontsource-variable/manrope/wght.css` there instead, and
  use the name "Manrope Variable" in the CSS. On the starter, first paint went from 1.65 to 0.76 s and the
  score from 94 to 100; with a connection slowed for real (`--throttled`), first paint went from 2.0 to 1.4 s (3 runs each).
- **WordPress:** self-host fonts (the Font Library in WordPress 6.5+ downloads Google Fonts to your site) instead of
  linking to Google; make sure the theme's `@font-face` has `font-display: swap`.
- **Plain HTML / Google Fonts link:** add `&display=swap` to the URL (then check CLS, see step 1) and `preconnect` to `fonts.gstatic.com`, or self-host with
  Fontsource.
- **VuePress:** the default theme of 2.x bundles Inter, split by language and with `font-display: swap`, so only the 73 KB
  Latin file loads on an English page. Add fonts of your own with `@font-face` in `.vuepress/styles/index.css` (default theme), not with a
  Google Fonts link in `head`.
- **VitePress:** the default theme bundles Inter and preloads it. To use another font, import
  `vitepress/theme-without-fonts` in `.vitepress/theme/index.ts` instead of `vitepress/theme`, self-host yours with
  Fontsource and set `--vp-font-family-base`. Fonts added with `head` or `transformHead` load on every page: add
  them only to pages that use them.
- **Docusaurus:** the classic theme uses the system font, so nothing is downloaded until you add one. Self-host it
  with Fontsource (import it in a file listed in `clientModules`) instead of a Google Fonts link in `stylesheets`, and
  set `--ifm-font-family-base` in `src/css/custom.css`.
- **Jekyll:** themes often link Google Fonts from the layout's front matter or `head.html`. Download the WOFF2
  files you use (Fontsource packages have them per weight and language, e.g. `lora-latin-400-normal.woff2`) into
  `assets/fonts/`, write their `@font-face` rules with `font-display: swap` in a stylesheet the layout links first,
  add the step 5 fallbacks, and remove the Google links. On
  [beautiful-jekyll](../examples/beautiful-jekyll.md) that took the first paint from 1.5 s to 1.35 s on every page
  and the post page's LCP from 5.6 s to 4.7 s, with CLS 0.002-0.004.
- **Hugo:** fonts usually live in `static/fonts/` and their `@font-face` rules in the theme's CSS. Convert TTF/OTF
  files to WOFF2, and preload only the regular font from the head partial: on the
  [Hugo docs](../examples/hugo-docs.md) that took the home page from 463 KB to 341 KB. When a theme links Google
  Fonts from a partial (Stack: `layouts/_partials/head/custom-font.html`), copy that partial to your site's
  `layouts/` folder and replace the links with a `<style>` holding the `@font-face` rules for the files in
  `static/fonts/`, plus a preload of the regular weight. On the [Stack demo](../examples/hugo-theme-stack.md) the
  home page and a post went from 98 to 100, the post's LCP from 2.3 s to 1.7 s, and CLS from 0.025-0.048 to 0
  (see step 9 for which font files to copy).
- **MkDocs / Zensical:** Material for MkDocs and Zensical link two Google fonts (text and code) with a stylesheet that
  blocks every page. Two ways to stop that:
  - `font: false` under `theme:` uses the reader's own system fonts. The text changes look, so ask the site's owner. On
    [HTTPX's docs](../examples/httpx-docs.md), with its pictures already made smaller, it took the first paint from 1.5 s to 1.05 s, LCP from 2.4 s to
    2.1 s, and 150 KB off the page.
  - The built-in `privacy` plugin (`plugins: [search, privacy]`; keep `search` in the list) copies the fonts to the site when
    it is built and keeps the look. The first paint went from 1.5 s to 1.2-1.4 s there, but **LCP got worse**, 2.4 s to
    3.2 s and the score from 97 to 92: four font files (155 KB) then share one connection with the logo. The
    same on Typer's docs, built with Zensical (3 runs, twice): first paint 1.9 s to 1.4-1.7 s, LCP 2.9 s to 3.4 s. Measure
    it, and keep it only when LCP doesn't rise or when the site must not call Google.
- **Sphinx:** the Read the Docs theme (`sphinx_rtd_theme` 3.1.1) brings Lato and Roboto Slab whole, 66 to 196 KB a file, with
  `font-display: block`. No theme file has to change:
  1. Write the cut fonts (step 10) under the same names in `docs/_static/css/fonts/`. Sphinx copies `html_static_path` after
     the theme's files, so yours replace them.
  2. Repeat the rules with `swap` in a stylesheet listed in `html_css_files` (`docs/_static/custom.css`), one for each file:
     `lato-normal` (400), `lato-bold` (700), their `-italic` files, `Roboto-Slab-Regular` (400) and `Roboto-Slab-Bold` (700):
     ```css
     @font-face { font-family: "Lato"; font-weight: 400; font-style: normal; font-display: swap; src: url(css/fonts/lato-normal.woff2) format("woff2"); }
     ```
  On [Scrapy's docs](../examples/scrapy-docs.md) step 2 alone took the home page from 82 to 98 and LCP from 4.7 s to 1.8 s;
  the cut fonts took the page from 601 KB to 260 KB. Theme icons (`fontawesome-webfont.woff2`, 75 KB) can be cut the same way (step 6), but keep
  U+F0C1: Sphinx writes the link sign next to each heading straight into the HTML, not as a class. Furo and Alabaster use the
  reader's own fonts and need none of this.
- **mdBook:** it brings Open Sans and Source Code Pro with every language's characters, 40 to 59 KB a file, without
  `font-display`. Save your own `theme/fonts/fonts.css` next to `book.toml` and mdBook uses it instead: with only a comment in it
  (`/* system fonts */`; an empty file is ignored) readers see their own fonts, and with `@font-face` rules for cut files (step 10)
  the look stays. On a copy of [the Rust book's first page](../examples/rust-book.md), `font-display: swap` alone made it a
  little worse (score 90-91 to 88-89: the text changes size when the fonts arrive), and the reader's own fonts took CLS from 0.167 to
  0.001 and the score to 97-98.
- **Quarto:** 20 of its themes, `cosmo` (the default of a new site) among them, import a Google font at the top of the page's biggest
  stylesheet, so the text waits for a second server. To keep the font and not wait for it, save `custom.scss`:
  ```scss
  /*-- scss:defaults --*/
  $web-font-path: false;
  ```
  and `fonts.html`, with the address from the theme (this one is `cosmo`'s; it is in the built `bootstrap-<hash>.min.css`):
  ```html
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Source+Sans+Pro:wght@300;400;700&display=swap" media="print" onload="this.media='all'">
  ```
  and add both under `format: html:` in `_quarto.yml`: `theme: [cosmo, custom.scss]` and `include-in-header: fonts.html`. With a light
  and a dark theme, add `custom.scss` to both. On a new site, after the scripts of the `render-blocking` recipe, this took LCP from 2.4 s to
  2.1 s and the score from 95 to 97.
- **Angular:** `ng build` copies the CSS of Google Fonts `<link>`s in `src/index.html` into the page, so no request to
  `fonts.googleapis.com` is left; the font files still come from Google. For an icon font, use SVG icons instead
  (`MatIconRegistry.addSvgIcon` with Angular Material).
- **Analog:** a Google Fonts `<link>` in `index.html` stays as it is and blocks the page (Angular's own build would copy its CSS
  into the page, Analog's doesn't). Install the font (`npm i @fontsource/geist-mono`), `@import` the weights you use at the top of `src/styles.css`
  and remove the `<link>`s. On a docs site made with Analog, the home page's first paint went from 2.5 to 0.9 s and its score from
  94 to 100 by Lighthouse's calculation; with the connection slowed for real it stayed at 1.5-1.6 s (3 runs each).

## Don't
- Don't cut an icon font down to the icons in your templates when icons also come from content (a CMS, Markdown,
  user settings): build the list from the built pages, and check a page of each kind after. A missing icon shows as
  an empty box.
- Don't drop a font format the build itself uses. Social preview images made with Satori / `@vercel/og` (Open Graph
  image routes) read TTF or WOFF files and can't read WOFF2. If the project has such routes, keep a TTF for them and
  look at a generated image before and after: on [AstroPaper](../examples/astro-paper.md), switching to WOFF2 made the
  preview titles lose their bold weight.
- Don't swap a static font for a variable one (or the other way round) without checking every weight still looks the
  same.

## Check
Re-audit. `font-display-insight`, `font-characters`, `old-font-format`, `icon-font` and `icon-script` should be gone, and CLS shouldn't go up. If you changed font files, open a page and
any generated images and check the text looks the same.
