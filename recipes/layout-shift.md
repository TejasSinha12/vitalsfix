# Recipe: layout-shift

**Fixes:** `cls-culprits-insight` and `unsized-images` (content jumping around while the page loads).
CLS (Cumulative Layout Shift) under 0.1 is good, over 0.25 is poor.

## Find it
The audit names the elements that moved or caused movement. The usual causes:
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
- **Next.js / Astro / Nuxt image components** need `width` and `height` (or `fill` inside a sized parent).
- **Markdown / CMS content:** add sizes in the renderer, or set `aspect-ratio` in CSS for content images.

## Check
Re-audit. CLS should be under 0.1 and the culprits gone.
