# Recipe: layout-shift

**Fixes:** `cls-culprits-insight` and `unsized-images` (content jumping around while the page loads).
CLS (Cumulative Layout Shift) under 0.1 is good, over 0.25 is poor.

## Find it
The audit names the elements that moved and, when Chrome could tell, what made them move: "Unsized image element"
(with the image), "Web font" (with the font file) or "Injected iframe". When every cause it found is a web font, the
audit sends you to the `fonts` recipe instead. When it says "nothing moved in this run" about pictures without a size, the
CSS already keeps their place, or they are below the screen: do the other findings first. When the page jumps and Lighthouse can't fully say why, vitalsfix loads
it once more on slow 4G and names what a script did right before: "header moved 102 px down right after a script hid
div#main". When that load explains nothing, it loads the page a second time and holds the script files back until
something is on screen. The usual causes:
1. **Images and videos without a size**: the space is 0 until the file arrives, then everything below jumps.
2. **Things inserted above existing content**: banners, cookie bars, ads, embeds.
3. **Web fonts** swapping in with different sizes (see the `fonts` recipe).
4. **A script that hides or shows part of the page** once it runs, after the first paint: closed tabs, menus and
   articles that are open in the HTML until JavaScript closes them.

## Fix
- Give every `<img>`, `<video>` and `<iframe>` **`width` and `height` attributes** (the real pixel size of the file;
  CSS can still make it responsive with `height: auto`). Or reserve the space with CSS `aspect-ratio`.
- Reserve space for anything that loads later: `min-height` on ad slots, embeds and banners.
- Show cookie bars and notices as overlays (fixed position) instead of pushing content down.
- **Start in the state the script will set.** If a script hides a block when it runs, hide it in the HTML already:
  `<div id="main" style="display: none">`, and show it for visitors without JavaScript in a `<noscript>` stylesheet
  (`#main { display: flex !important; }`). Use the inline style when jQuery's `.show()` opens it later: that only
  clears the inline style, so the CSS's own `display: flex` comes back. On HTML5 UP's
  [Dimension](../examples/html5up-dimension.md), whose `main.js` hides its articles below the header, that one
  attribute took CLS from 0.75-0.82 to 0.105 and the score from 76 to 97.
- Animate with `transform`, not `top`/`height`/`margin`.

## By framework
- **Next.js / Astro / Nuxt:** the image components (`next/image`, `<Image />`, `<NuxtImg>`) need `width` and
  `height` (or `fill` inside a sized parent in Next.js).
- **SvelteKit:** `<enhanced:img>` from `@sveltejs/enhanced-img` adds the image's width and height for you.
- **Vite / React / Vue / TanStack Start / plain HTML:** write `width` and `height` on every `<img>`, with `height: auto` in CSS.
- **WordPress:** images in post content get sizes from WordPress; check images in the theme, sliders, ads and
  embeds, and reserve space for them with `aspect-ratio` or `min-height`.
- **Docsify:** the themes of version 4 give the "Loading..." text a margin of 40% of the screen, and the whole page jumps up by that much when
  the real one is drawn (`body.ready moved ... up`), on loads where the text was painted first. Put this after the theme; with a copy of an older theme, which
  says `div#app`, write that too:
  ```css
  #app { margin: 0; padding-top: 40vh; }
  ```
  On a [site made with 4.6](../examples/docsify-css-tricks.md) this and heights for the badges took CLS from 0.49 to 0.09 and
  the score from 65 to 83. Version 5 doesn't have the margin. In Markdown, give pictures a size with `![logo](logo.png ':size=152x152')`, and
  badges a height with `<img height="20" src="...">`.
- **Plain HTML:** in HTML5 UP's Dimension template, `$main.hide()` in `main.js` moves the header after it is drawn;
  give `<div id="main">` the inline style above and the rule to `noscript.css`.
- **Markdown / CMS content:** add sizes in the renderer, or set `aspect-ratio` in CSS for content images.
- **Docusaurus:** give the navbar logo a size in `docusaurus.config.js`
  (`navbar: { logo: { src: 'img/logo.svg', width: 32, height: 32 } }`); without it every page lists the logo as an
  image with no size.
- **Hugo:** Hugo knows the size of every image it processes. Print `width="{{ .Width }}" height="{{ .Height }}"` in
  the image render hook and in shortcodes; for a filtered image ask the result, not the original, since filters
  like `images.Padding` change the size. On the [Hugo docs](../examples/hugo-docs.md) one change to the `img`
  shortcode sized the images on 29 pages.
- **Zola:** `{% set size = get_image_metadata(path="img/a.png") %}` gives `size.width` and `size.height` for the `<img>` in a template
  or a shortcode, also for SVG. A picture made with `resize_image` has them in its result.
- **Jekyll:** Jekyll doesn't know image sizes, so write `width` and `height` in the include or layout that prints
  the `<img>`, and check the CSS: when it sets only `width: 100%`, add `height: auto` or the image is stretched. On
  [beautiful-jekyll](../examples/beautiful-jekyll.md) sizing the avatar and thumbnails took the home page's CLS from
  0.054 to 0.
- **MkDocs / Zensical:** Markdown pictures get no size. With `attr_list` under `markdown_extensions`, write
  `![](img/a.webp){ width="800" height="450" }`; the theme already has `height: auto`. A logo in an HTML block needs
  `width` and `height` too, also an SVG.
- **Angular / Analog:** `NgOptimizedImage` (`ngSrc`) doesn't accept a picture without `width` and `height` (or `fill`). Give `@defer` blocks a
  `@placeholder` as tall as what replaces it.

## Check
Re-audit. CLS should be under 0.1 and the culprits gone.
