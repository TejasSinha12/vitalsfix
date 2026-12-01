# Recipe: lcp-image

**Fixes:** `lcp-discovery-insight` (the largest element on screen starts loading too late).
LCP (Largest Contentful Paint) is the moment the biggest thing at the top of the page appears, usually a hero image
or a headline. It weighs the most in the Lighthouse score.

## Find it
The audit names the LCP element and lists which of these failed:
- "LCP resources shouldn't use loading=lazy"
- "fetchpriority=high should be applied"
- "Request is discoverable in initial document"

## Fix
1. **Remove `loading="lazy"`** from the LCP image. Lazy-loading the first thing people see delays it.
2. **Add `fetchpriority="high"`** to the LCP `<img>`.
3. **Make it discoverable in the HTML.** If the image is set from CSS (`background-image`) or added by JavaScript after
   load, the browser only finds it late. Prefer a real `<img>` in the server-rendered HTML, or add a preload:
   `<link rel="preload" as="image" href="/hero.avif" fetchpriority="high">` (with `imagesrcset`/`imagesizes` when
   the image is responsive).

## By framework
- **Next.js:** add `priority` (or `preload` in Next 16+) to that `<Image>`. It sets the preload and high priority.
- **Astro:** `<Image ... loading="eager" fetchpriority="high" />`.
- **Nuxt:** `<NuxtImg ... preload fetchpriority="high" loading="eager" />`.
- **SvelteKit:** `<enhanced:img src="./hero.jpg" fetchpriority="high" alt="..." />` (no `loading="lazy"`).
- **WordPress:** WordPress 6.3+ adds `fetchpriority="high"` to the first big content image itself; check the theme or
  a slider plugin isn't lazy-loading the hero, and exclude it in any lazy-load plugin.
- **Plain HTML:** `<img fetchpriority="high">` without `loading="lazy"`; if the hero is a CSS background, preload it
  with `<link rel="preload" as="image" href="...">`.
- **Vite / client-rendered React or Vue (SPA):** the image only exists after JavaScript runs, so add the preload `<link>` to
  `index.html`, or move the hero into the static HTML.

## Don't
- Don't put `fetchpriority="high"` on many images: only the one LCP element.
- Don't preload images that aren't the LCP element.

## Check
Re-audit. `lcp-discovery-insight` should pass and LCP should drop.
