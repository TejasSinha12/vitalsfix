# Recipe: layout-shift

**Fixes:** `cls-culprits-insight` and `unsized-images` (content jumping around while the page loads).
CLS (Cumulative Layout Shift) under 0.1 is good, over 0.25 is poor.

## Find it
The audit names the elements that moved and, when Chrome could tell, what made them move: "Unsized image element"
(with the image), "Web font" (with the font file) or "Injected iframe". When every cause it found is a web font, the
audit sends you to the `fonts` recipe instead. The usual causes:
1. **Images and videos without a size**: the space is 0 until the file arrives, then everything below jumps.
2. **Things inserted above existing content**: banners, cookie bars, ads, embeds.
3. **Web fonts** swapping in with different sizes (see the `fonts` recipe).

## Fix
- Give every `<img>`, `<video>` and `<iframe>` **`width` and `height` attributes** (the real pixel size of the file;
  CSS can still make it responsive with `height: auto`). Or reserve the space with CSS `aspect-ratio`.
- Reserve space for anything that loads later: `min-height` on ad slots, embeds and banners.
- Show cookie bars and notices as overlays (fixed position) instead of pushing content down.
- Animate with `transform`, not `top`/`height`/`margin`.

## By framework
- **Next.js / Astro / Nuxt:** the image components (`next/image`, `<Image />`, `<NuxtImg>`) need `width` and
  `height` (or `fill` inside a sized parent in Next.js).
- **SvelteKit:** `<enhanced:img>` from `@sveltejs/enhanced-img` adds the image's width and height for you.
- **Vite / React / Vue / plain HTML:** write `width` and `height` on every `<img>`, with `height: auto` in CSS.
- **WordPress:** images in post content get sizes from WordPress; check images in the theme, sliders, ads and
  embeds, and reserve space for them with `aspect-ratio` or `min-height`.
- **Markdown / CMS content:** add sizes in the renderer, or set `aspect-ratio` in CSS for content images.
- **Docusaurus:** give the navbar logo a size in `docusaurus.config.js`
  (`navbar: { logo: { src: 'img/logo.svg', width: 32, height: 32 } }`); without it every page lists the logo as an
  image with no size.
- **Hugo:** Hugo knows the size of every image it processes. Print `width="{{ .Width }}" height="{{ .Height }}"` in
  the image render hook and in shortcodes; for a filtered image ask the result, not the original, since filters
  like `images.Padding` change the size. On the [Hugo docs](../examples/hugo-docs.md) one change to the `img`
  shortcode sized the images on 29 pages.
- **Jekyll:** Jekyll doesn't know image sizes, so write `width` and `height` in the include or layout that prints
  the `<img>`, and check the CSS: when it sets only `width: 100%`, add `height: auto` or the image is stretched. On
  [beautiful-jekyll](../examples/beautiful-jekyll.md) sizing the avatar and thumbnails took the home page's CLS from
  0.054 to 0.

## Check
Re-audit. CLS should be under 0.1 and the culprits gone.
