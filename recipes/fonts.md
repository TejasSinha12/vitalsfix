# Recipe: fonts

**Fixes:** `font-display-insight` (text stays invisible while web fonts download).

## Fix
1. Add **`font-display: swap`** to every `@font-face`, so text shows in a fallback font straight away.
2. **Preload** the one or two fonts used at the top of the page:
   `<link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>`
3. **Use WOFF2** and only the weights and character sets you use.
4. **Limit the jump** when the font swaps in: `size-adjust` / `ascent-override` on the fallback, or use the
   framework's font tool which does this for you.

## By framework
- **Next.js:** `next/font` (`import { Inter } from "next/font/google"`) self-hosts, preloads and adds size-adjusted
  fallbacks.
- **Nuxt:** `@nuxt/fonts`. **Astro:** the `fonts` option / Fontsource packages.
- **SvelteKit / Vite:** self-host with Fontsource (`npm i @fontsource-variable/inter`, import it in the entry or root
  layout) and preload the main file.
- **WordPress:** self-host fonts (the Font Library in WordPress 6.5+ downloads Google Fonts to your site) instead of
  linking to Google; make sure the theme's `@font-face` has `font-display: swap`.
- **Plain HTML / Google Fonts link:** add `&display=swap` to the URL and `preconnect` to `fonts.gstatic.com`, or self-host with
  Fontsource.

## Check
Re-audit. `font-display-insight` should be gone, and CLS shouldn't go up.
