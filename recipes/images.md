# Recipe: images

**Fixes:** `image-delivery-insight` (images bigger than they need to be).
**Usually the biggest win.** Images are most of the bytes on most pages.

## Find them
The audit lists each image with its selector and how many bytes are wasted. Find the `<img>` (or the component that
renders it) in the code. Fix the biggest ones first.

## Fix, in this order
1. **Serve a modern format.** AVIF or WebP is often 50 to 80% smaller than PNG or JPEG at the same quality.
2. **Serve the right size.** Never send a 2400 px wide image into a 400 px slot. Give `srcset` and `sizes` so phones
   get small files.
3. **Compress.** Quality 70 to 80 is visually the same as 100 for photos.
4. **Lazy-load images below the fold** with `loading="lazy"`, but **never the main image at the top** (see the
   `lcp-image` recipe).
5. **Download one version per visitor.** An `<img>` hidden with CSS (a light and a dark logo, a desktop and a mobile
   hero) is still downloaded. Use `<picture>` with `<source media="(prefers-color-scheme: dark)">` or
   `<source media="(min-width: 800px)">` so the browser fetches only the one it shows.

## By framework
- **Next.js:** use `next/image` (`<Image src=... width=... height=... />`). It makes AVIF/WebP and sizes for you.
  Add `sizes` whenever the image is wider than a phone screen, even a full-width one (`sizes="100vw"`): without it,
  Next.js only offers 1x and 2x of the `width` you gave, so a phone downloads the 2x of `width={1300}`. On the blog
  starter that and `next/image` for the avatars made each page 32 to 45 KB smaller
  ([example](../examples/nextjs-blog-starter.md)). For remote images, add the host to `images.remotePatterns`.
- **Astro:** use `<Image />` or `<Picture formats={["avif", "webp"]} />` from `astro:assets`. Images in Markdown
  and MDX get no `srcset` by default: set `image: { layout: "constrained" }` in `astro.config` so they do.
- **SvelteKit:** use `<enhanced:img>` from `@sveltejs/enhanced-img`, which makes AVIF/WebP and sizes at build time.
  The images must be imported, so move them from `static/` to `src/lib/`. For paths that come from Markdown
  frontmatter, import them all with `import.meta.glob('/src/lib/images/*.jpg', { eager: true, import: 'default',
  query: { enhanced: true, w: '1344;1008;672;480' } })` and look the path up, and give the tag a `sizes` (e.g.
  `"(min-width: 42rem) 42rem, 100vw"`). On a SvelteKit blog starter with 1920 px photos: blog list 427 KB to 139 KB,
  LCP 3.2 s to 2.1 s; post 287 KB to 199 KB, LCP 3.0 s to 2.4 s ([example](../examples/sveltekit-blog-starter.md)).
- **Nuxt:** use `<NuxtImg>` / `<NuxtPicture>` from `@nuxt/image`.
- **Vite / React / Vue / plain HTML:** convert the files themselves and use `<picture>`:
  ```html
  <picture>
    <source type="image/avif" srcset="hero-800.avif 800w, hero-1600.avif 1600w" sizes="100vw">
    <source type="image/webp" srcset="hero-800.webp 800w, hero-1600.webp 1600w" sizes="100vw">
    <img src="hero-1600.jpg" width="1600" height="1000" alt="...">
  </picture>
  ```
  To convert: `npx sharp-cli -i hero.png -o hero-1600.avif -f avif resize 1600` (or `cwebp`, `avifenc`, `squoosh-cli`).
- **Eleventy:** add `eleventyImageTransformPlugin` from `@11ty/eleventy-img` with `formats: ["avif", "webp", "auto"]`
  and `widths: [400, 800, 1600]`: every `<img>` in the output becomes a `<picture>` with sizes and width/height. Give
  images that aren't full width a `sizes` attribute in the Markdown or template.
- **Gatsby:** `gatsby-plugin-image` with `gatsby-plugin-sharp`: `<StaticImage src="../images/hero.jpg" alt="..." />`
  for fixed images, `<GatsbyImage image={getImage(data.file)} />` for images from queries. Add
  `formats={["auto", "webp", "avif"]}` for AVIF (the default is only `auto` and `webp`).
- **React Router / Remix:** there is no image component. The app is built with Vite, so `vite-imagetools`
  (`import hero from "./hero.jpg?w=800;1600&format=avif;webp&as=picture"`) or the `<picture>` markup above works.
- **WordPress:** an image optimisation plugin, or serve WebP through the CDN.
- **Docusaurus:** Markdown images already get `width`, `height` and `loading="lazy"` (checked), so only their files
  need work: convert them to WebP or AVIF at the width they are shown. For author photos from GitHub, add
  `?size=96` to `image_url` in `authors.yml` (283 KB -> 19 KB for one photo on the starter).
- **Hugo:** put images in the page bundle (next to `index.md`) or `assets/`, not `static/`, so Hugo can process
  them. For Markdown images, a render hook `layouts/_markup/render-image.html` (Hugo 0.146+; older sites:
  `layouts/_default/_markup/render-image.html`) can print each one as WebP with its size:
  `{{ with .PageInner.Resources.Get .Destination }}{{ $i := cond (gt .Width 800) (.Process "resize 800x webp") (.Process "webp") }}<img src="{{ $i.RelPermalink }}" width="{{ $i.Width }}" height="{{ $i.Height }}" alt="{{ $.PlainText }}" loading="lazy" decoding="async">{{ end }}`
  (checked on Hugo 0.171). Shortcodes that print `<img>` can use the same `.Process`, `.Width` and `.Height`.
- **Jekyll:** Jekyll copies images as they are (it can't resize them without a plugin, and GitHub Pages allows none
  that can). Resize and convert them before they go in `assets/img/`, at twice the size they are shown:
  `cwebp -q 80 -resize 384 0 thumb.png -o thumb.webp`, then change the path in the front matter or `_config.yml`.
  On [beautiful-jekyll](../examples/beautiful-jekyll.md) a post thumbnail shown at 192 px was a 396 KB PNG; as a
  384 px WebP it is 15 KB, and the home page went from 82 to 94.

## Don't
- Don't delete or replace images the design needs. Make them smaller, not different.
- Don't commit huge originals next to the optimised ones unless the project already keeps originals.
- Don't change `alt` text.

## Check
Re-audit. `image-delivery-insight` should be gone or much smaller, and LCP should drop if the main image was fixed.
