# Recipe: page-weight

**Fixes:** `total-byte-weight` (the page downloads too much in total).
Lighthouse adds up every file the page downloads. Over about 2.6 MB the check starts failing; the typical page is
about 4 MB. A heavy page is slow on phones and costs visitors mobile data, even when each file looks fine by itself.

## Find it
The audit lists the biggest files first, with their size. Sort them into groups and fix the biggest group first:
- **Images and video** are usually most of it: go to `vitalsfix recipe images`.
- **JavaScript**: go to `vitalsfix recipe unused-code` and `vitalsfix recipe modern-javascript`.
- **Fonts**: more than 2 to 4 font files, or full fonts with every language: `vitalsfix recipe fonts`.
- **Third-party files** (other domains): `vitalsfix recipe third-parties`.

## Fix, in this order
1. **Don't load what isn't seen.** Images below the first screen get `loading="lazy"` (never the main/LCP image).
   Videos get `preload="none"` or `preload="metadata"` and a `poster` image instead of autoplaying a big file.
2. **Shrink each big image**: modern format (AVIF/WebP), the size it is shown at, `srcset` for phones. This is
   usually the biggest saving.
3. **Swap autoplay GIFs for video.** A GIF is often 5 to 10 times bigger than the same clip as MP4/WebM:
   `<video autoplay muted loop playsinline>`.
4. **Cut fonts**: WOFF2 only, subset to the languages you use, drop weights you don't use (or use one variable font).
5. **Split JavaScript** so each page loads only its own code, and remove libraries you don't need.
6. **Turn on compression** (Brotli or gzip) for HTML, CSS, JS, JSON and SVG: `vitalsfix recipe server`.

## By framework
- **Next.js:** `next/image` resizes and serves AVIF/WebP; `next/font` subsets and self-hosts fonts. Check
  `@next/bundle-analyzer` for big client bundles.
- **Nuxt:** `@nuxt/image` (`<NuxtImg>`) and `@nuxt/fonts`; `npx nuxi analyze` shows bundle sizes.
- **Astro:** `<Image />` / `<Picture />` from `astro:assets` for images; Astro ships no JavaScript by default, so
  check which components use `client:*` directives.
- **SvelteKit:** `@sveltejs/enhanced-img` for images; `vite-bundle-visualizer` for bundle sizes.
- **Vite / React / Vue:** `vite-imagetools` or `vite-plugin-image-optimizer` for images; `rollup-plugin-visualizer`
  shows what fills the bundle; lazy-load routes with `import()`.
- **WordPress:** an image plugin that serves WebP/AVIF and right-sized images (WordPress already adds `srcset`);
  turn off plugins that add scripts and styles to every page.
- **Plain HTML:** convert images with `npx sharp-cli` or Squoosh, add `width`/`height` and `loading="lazy"` below the
  fold, and use `<video>` instead of GIFs.

## Don't
- Don't lazy-load the main (LCP) image or anything on the first screen.
- Don't remove images, videos or features to get under the limit. Ask first; make them smaller instead.

## Check
Re-audit. The total size in `total-byte-weight` should drop; LCP usually drops with it on a phone.
