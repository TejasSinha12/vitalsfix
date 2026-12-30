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
4. **Copy it to your site when the audit says "the picture is on another server"**, then make it smaller (see the `images`
   recipe). A home page made from a GitHub README often loads its logo from `raw.githubusercontent.com`, in full size. On
   [HTTPX's docs](../examples/httpx-docs.md) the copy alone changed almost nothing (LCP 8.4 s to 8.3 s); as a WebP at
   twice the shown size, with the two screenshots below it, LCP was 2.5 s. On Typer's
   docs the logo was only a 6 KB SVG on the live site's address: from the page's own site, with `fetchpriority="high"` and a
   size, LCP went from 3.2 s to 2.9 s (3 runs, twice). Pictures from an image service that already
   sends the right size (Cloudinary, imgix) can stay there.

## By framework
- **Next.js:** add `priority` (or `preload` in Next 16+) to that `<Image>`. It sets the preload and high priority.
- **Astro:** `<Image ... loading="eager" fetchpriority="high" />`.
- **Nuxt:** `<NuxtImg ... preload fetchpriority="high" loading="eager" />`.
- **SvelteKit:** `<enhanced:img src="./hero.jpg" fetchpriority="high" alt="..." />` (no `loading="lazy"`).
- **Gatsby:** `gatsby-plugin-image` lazy-loads every image by default, the hero too: `<StaticImage loading="eager" ...
  />` (or on `<GatsbyImage>`) for the one on the first screen.
- **React Router / Remix:** the hero is server-rendered, so it can start early: `<img fetchPriority="high">` (React's
  spelling) without `loading="lazy"`. For a CSS background, export `links` from the route:
  `[{ rel: "preload", as: "image", href: hero }]`.
- **TanStack Start:** the hero is server-rendered, so it can start early: `<img fetchPriority="high">` without `loading="lazy"`. For a
  CSS background, return `links: [{ rel: "preload", as: "image", href: hero }]` from the route's `head`.
- **WordPress:** WordPress 6.3+ adds `fetchpriority="high"` to the first big content image itself; check the theme or
  a slider plugin isn't lazy-loading the hero, and exclude it in any lazy-load plugin.
- **Eleventy:** the `eleventy-img` transform plugin is often set up with `loading: "lazy"` for every image
  (eleventy-base-blog does this), which includes the first one. Attributes written on the tag win, so on the hero:
  `<img src="./hero.png" loading="eager" fetchpriority="high" alt="...">`. On eleventy-base-blog's post with an
  image this took LCP from 1.05 s to 0.90 s (5 runs each).
- **Plain HTML:** `<img fetchpriority="high">` without `loading="lazy"`. If the hero is a CSS background, make the
  image small first (WebP, and a smaller file for phones with a `min-width` media query in the CSS), then try a
  preload with `<link rel="preload" as="image" href="..." fetchpriority="high">` and keep it only if a 5-run compare
  shows it helps. On [Start Bootstrap's Agency](../examples/startbootstrap-agency.md) (a 233 KB JPEG behind the
  header), the preload alone moved LCP from 4.88 s to 4.73 s (measured twice). A 13 KB WebP for phones took it to
  about 2 s, and adding the preload then didn't help: 2.1 s in all 10 runs, where without it runs gave 1.95 or
  2.1 s. On [Grayscale](../examples/startbootstrap-grayscale.md), with a 13 KB WebP, it changed nothing either. The check still asks for `fetchpriority=high` on a background, which only a preload can give.
- **Vite / Create React App / client-rendered React or Vue (SPA):** the image is only drawn after JavaScript renders
  it, so first make that JavaScript smaller (split routes with `React.lazy`, see `vitalsfix recipe unused-code`). A
  preload `<link>` in `index.html` can make things worse: the image then competes with the JavaScript bundle for
  bandwidth. On a real Create React App site it lowered the score from 85 to 79-81 (LCP 2.9 s -> 3.2 s), and the
  "drawing" part of the LCP time went to 90%. Only keep a preload if a 3-run compare shows it helps; the lasting fix
  is putting the hero in the static HTML (prerendering).
- **VitePress:** the home page's `hero.image` is in the prerendered HTML, so it is found early. Extra attributes in
  its frontmatter reach the `<img>` (`fetchpriority: high` under `image:` or `light:` / `dark:`), but on a real
  VitePress site it changed nothing (LCP 2.6 s before and after). What did help: fewer files requested while the
  page loads (no `rel="prefetch"` in `transformHead`, `loading="lazy"` on images below the fold): LCP 2.7 s -> 2.2 s.
  A light and a dark hero are two `<img>` tags, and both are downloaded.
- **Docusaurus:** images in Markdown get `loading="lazy"` automatically (checked), which is wrong for an image at the
  top of a page. Write that one as JSX in MDX:
  `<img src={require('./hero.webp').default} width="1000" height="334" fetchPriority="high" alt="..." />`.
- **VuePress:** the home page's `heroImage` is in the prerendered HTML, so it is found early. Make the file smaller: see
  VuePress in `vitalsfix recipe images`.
- **Hexo:** the default theme's banner is a CSS background, so it is found late. Make the file small first: see Hexo in
  `vitalsfix recipe render-blocking`.
- **Hugo:** a Markdown render hook or theme partial that adds `loading="lazy"` to every image also lazy-loads the
  hero. Print the hero from the template instead (`{{ with .Resources.GetMatch "cover.*" }}`), with
  `fetchpriority="high"` and no `loading="lazy"`, and `.Process "resize 1200x webp"` so it isn't the full-size file.
  When the lazy image comes from a theme, don't edit the theme: copy the partial to the same path under your site's
  own `layouts/` folder, which Hugo uses instead, and change it there. Hugo's Stack theme lazy-loads each post's
  cover image in `layouts/_partials/article/components/header.html`; the copy uses
  `"loading" (cond $IsList "lazy" "eager")` and `"fetchpriority" (cond $IsList "auto" "high")`, so cover images
  in lists stay lazy. On the [Stack demo](../examples/hugo-theme-stack.md) the gallery post went from 97 to 100 and
  LCP from 2.5 s to 1.5 s (5 runs, twice).
- **Angular / Analog:** `<img ngSrc="/hero.webp" width="1200" height="450" priority>` sets `fetchpriority="high"` and no lazy loading, and adds a
  preload link when the page is rendered on a server or prerendered. Without that the picture waits for the scripts whatever
  its attributes say: see `vitalsfix recipe client-rendering`.

## Don't
- Don't put `fetchpriority="high"` on many images: only the one LCP element.
- Don't preload images that aren't the LCP element.

## Check
Re-audit. `lcp-discovery-insight` should pass and LCP should drop.
