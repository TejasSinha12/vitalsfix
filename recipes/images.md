# Recipe: images

**Fixes:** `image-delivery-insight` (images bigger than they need to be), and four checks of vitalsfix's own for what
Lighthouse doesn't look at: `lcp-background` (a heavy CSS background behind the first screen) `offscreen-images`
(pictures below the first screen that are downloaded before anyone scrolls to them) , `hidden-images` (pictures the CSS
hides that are downloaded all the same) and `big-site-icon` (a browser tab's icon that is a big picture, see below).
**Usually the biggest win.** Images are most of the bytes on most pages.

## Find them
The audit lists each image with its selector and how many bytes are wasted. Find the `<img>` (or the component that
renders it) in the code. Fix the biggest ones first.

## Fix, in this order
1. **Serve a modern format.** AVIF or WebP is often 50 to 80% smaller than PNG or JPEG at the same quality.
2. **Serve the right size.** Never send a 2400 px wide image into a 400 px slot. Give `srcset` and `sizes` so phones
   get small files.
   When the old `<img>` had no `width` and `height`, write the **old** file's size on it (`width="1650" height="466"`) and
   keep a big file in `srcset`. Without them the browser draws an image at its own size, so an 800 px file in the place of
   a 1650 px one makes the picture smaller on a desktop, even with `max-width: 100%`.
3. **Compress.** Quality 70 to 80 is visually the same as 100 for photos.
4. **Lazy-load images below the fold** with `loading="lazy"`, but **never the main image at the top** (see the
   `lcp-image` recipe).
5. **Download one version per visitor.** An `<img>` hidden with CSS (a light and a dark logo, a desktop and a mobile
   hero) is still downloaded: see "Pictures nobody can see".

## Pictures below the first screen
`offscreen-images` lists each one with its distance from the first screen. Chrome gives the first pictures of a page
"Medium" priority, wherever they are, so they share the connection with the hero. With `loading="lazy"` they wait.
- **An `<img>`:** add `loading="lazy"`, and `width` and `height`. Without a size it is 0 px high until it arrives, so
  everything below it starts out closer to the first screen and is downloaded too.
- **A CSS background:** `loading="lazy"` does nothing there. Make it an `<img>` that fills the section:
```html
<section class="signup"><img class="signup-photo" src="signup.jpg" loading="lazy" alt="">...</section>
```
```css
.signup { position: relative; isolation: isolate; }
.signup-photo { position: absolute; inset: 0; z-index: -1; width: 100%; height: 100%; object-fit: cover; }
```
- **Page weight may not go down in the audit.** Chrome fetches a lazy picture before it is on screen: from 1,250 px
  away on 4G, and from 3,000 px in Lighthouse, where it doesn't know the connection yet (measured on a test page with a
  picture every 100 px). A visitor who doesn't scroll saves more than the report shows.

## Pictures nobody can see
`hidden-images` lists every `<img>` that was downloaded although `display: none` hides it or something around it: closed
tabs, menus and dialogs, the picture for the other color scheme, the desktop's version on a phone.
- **Add `loading="lazy"`.** Chrome doesn't download a hidden lazy picture until it shows (checked with `display: none` on
  the picture, on its parent, and in a closed `<details>`). It works for tabs and for a light/dark button alike.
- **`visibility: hidden` and `opacity: 0` are not enough** for that: the picture still has a place on the page and is
  downloaded when that place comes near.
- **For the biggest picture on the first screen** don't use `loading="lazy"`. Let the browser choose the file instead:
  `<picture>` with `<source media="(min-width: 800px)" srcset="...">`, or `media="(prefers-color-scheme: dark)"` when
  the site has no light/dark button of its own (a button can't change what `<picture>` picks).
- Open the tab or menu, and switch the color scheme, after the change: the picture must appear.

On the home page of Quarto's docs the closed tabs of one example held three screenshots, 419 KB of its 2.1 MB.

## Avatars and photos from another server
Some servers send a picture in the size its address asks for, so there is no file to convert. Ask for twice the width it has
on the page, for sharp screens:

| From | Add to the address | Checked on one picture |
| --- | --- | --- |
| `avatars.githubusercontent.com` | `s=128` | 451 KB as it is, 12 KB with `s=64` |
| `gravatar.com/avatar/...` | `s=128` | 435 KB with `s=800`, 6 KB with `s=64` |
| `images.unsplash.com` | `w=800&auto=format` | 4.6 MB as it is, 22 KB with `w=400&q=80&auto=format` |

Start with `?`, or with `&` when the address has a `?` already: `.../u/280420?v=4&s=128`. A list of contributors made from
GitHub's API (`site.github.contributors` in Jekyll, `avatar_url` elsewhere) has these addresses in full size:
`src="{{ contributor.avatar_url }}&s=128"`. Add `loading="lazy"` too.

## A picture that is a CSS background
`lcp-background` gives the file, its size in pixels and the box it fills on the measured screen. `srcset` doesn't work
in CSS, so make two files and let a media query choose. A phone's box is usually taller than the picture, and
`background-size: cover` cuts the sides off: cut them off in the file.
```bash
# -crop x y width height: the middle square of a 1440x900 picture; check your own picture's size first
cwebp -q 75 -crop 270 0 900 900 -resize 800 0 banner.jpg -o banner-phone.webp
cwebp -q 75 banner.jpg -o banner.webp
```
```css
#banner { background-image: url("banner.webp"); }
@media (max-width: 736px) { #banner { background-image: url("banner-phone.webp"); } }
```
- Put the phone rule after the first one, and at the width where the box changes shape. Browsers download only the
  one that applies. If the picture isn't centered (`background-position`), crop the part that shows.
- **"Downloaded for the same element and never shown"** means the CSS names one picture and a script then sets another
  (HTML5 UP's templates copy the `<img>` in the banner to its background). Write the right one in the HTML,
  `<section id="banner" style="background-image: url('images/pic07.webp')">`: it wins over the stylesheet, so the
  first one is never downloaded, and it no longer waits for the script.
- On HTML5 UP's [Forty](../examples/html5up-forty.md) the smaller banner alone took the page from 84 to 92 and LCP from
  4.4 s to 3.2 s. Its banner is a blurry color gradient, which shrinks far more than a photo does.

## The site's icon
`big-site-icon`: the picture in the browser's tab is shown at 16 to 32 px, and every new visitor downloads it. Write small ones from the big
file, which stays where it was for other uses:
```bash
ffmpeg -i logo.png -vf scale=32:32 favicon-32.png && ffmpeg -i logo.png -vf scale=180:180 apple-touch-icon.png
```
Then `<link rel="icon" href="/favicon-32.png" sizes="32x32">` and `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`. An SVG icon works
in Chrome, Edge and Firefox, and stays small when it is a drawing and not a photo saved as SVG. Look at the tab afterwards: browsers keep old icons for long.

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
- **React Router / Remix / TanStack Start:** there is no image component. The app is built with Vite, so `vite-imagetools`
  (`import hero from "./hero.jpg?w=800;1600&format=avif;webp&as=picture"`) or the `<picture>` markup above works.
- **WordPress:** an image optimisation plugin, or serve WebP through the CDN.
- **Docusaurus:** Markdown images already get `width`, `height` and `loading="lazy"` (checked), so only their files
  need work: convert them to WebP or AVIF at the width they are shown. For author photos from GitHub, add
  `?size=96` to `image_url` in `authors.yml` (283 KB -> 19 KB for one photo on the starter).
- **VuePress:** files in `.vuepress/public/` are copied as they are, so make them small yourself. The default theme shows the
  home page's `heroImage` at most 320 px wide. On a new site with VuePress's own logo as the hero, a 154 KB PNG of 600 px, one
  WebP for the hero (`cwebp -q 80 -resize 640 0`) and one of 80 px for the navbar `logo` made the page 124 KB lighter
  (337 to 213 KB), with LCP from 2.7-3.2 s to 2.2-3.0 s. A preload of the hero in `head` on top changed nothing.
- **Hugo:** put images in the page bundle (next to `index.md`) or `assets/`, not `static/`, so Hugo can process
  them. For Markdown images, a render hook `layouts/_markup/render-image.html` (Hugo 0.146+; older sites:
  `layouts/_default/_markup/render-image.html`) can print each one as WebP with its size:
  `{{ with .PageInner.Resources.Get .Destination }}{{ $i := cond (gt .Width 800) (.Process "resize 800x webp") (.Process "webp") }}<img src="{{ $i.RelPermalink }}" width="{{ $i.Width }}" height="{{ $i.Height }}" alt="{{ $.PlainText }}" loading="lazy" decoding="async">{{ end }}`
  (checked on Hugo 0.171). Shortcodes that print `<img>` can use the same `.Process`, `.Width` and `.Height`.
- **Zola:** `resize_image` makes smaller files while building and knows their size. In a template or a shortcode:
  `{% set i = resize_image(path="img/hero.jpg", width=1600, op="fit_width", format="webp", quality=80) %}`, then
  `<img src="{{ i.url }}" width="{{ i.width }}" height="{{ i.height }}" alt="...">`. Always give `quality` with `webp`: without it
  Zola writes lossless files, which are bigger for photos. Call it once per width for a `srcset`.
- **Jekyll:** Jekyll copies images as they are (it can't resize them without a plugin, and GitHub Pages allows none
  that can). Resize and convert them before they go in `assets/img/`, at twice the size they are shown:
  `cwebp -q 80 -resize 384 0 thumb.png -o thumb.webp`, then change the path in the front matter or `_config.yml`.
  On [beautiful-jekyll](../examples/beautiful-jekyll.md) a post thumbnail shown at 192 px was a 396 KB PNG; as a
  384 px WebP it is 15 KB, and the home page went from 82 to 94.
- **Quarto:** pictures get no `loading="lazy"`, not even in closed tabs. A filter adds it to all of them. Save `lazy.lua`:
  ```lua
  function Image(el)
    el.attributes.loading = el.attributes.loading or "lazy"
    return el
  end
  ```
  and add `filters: [lazy.lua]` to `_quarto.yml`. Write `![](hero.png){loading=eager}` for the big picture at the top of a page
  (checked: the filter leaves it alone). On [Quarto's own docs](../examples/quarto-docs.md) lazy pictures took 422 KB off the
  home page. Files are copied as they are: convert and resize them first.
- **MkDocs / Zensical:** a Markdown picture (`![](img/a.png)`) becomes an `<img>` with no size and no lazy loading, and
  files are copied as they are. Turn on `attr_list` under `markdown_extensions` and write
  `![Help screen](img/help.webp){ loading=lazy width="2175" height="1837" }`, or write the `<img>` tag with `srcset` in the
  Markdown. Convert first: `cwebp -q 80 -resize 1400 0 help.png -o help.webp`. On [HTTPX's docs](../examples/httpx-docs.md) the logo and two
  screenshots went from 1.2 MB to 121 KB on a phone, the score from 75 to 97 and LCP from 8.4 s to 2.4 s.
- **Angular / Analog:** `<img ngSrc="/hero.webp" width="1200" height="450">` (`NgOptimizedImage`) loads lazily unless it has `priority`, and
  asks for a size. It makes no smaller files: without an image service (`provideImageKitLoader` and others) convert them
  yourself and write a plain `<img>` with `srcset` and `sizes`.

## Don't
- Don't delete or replace images the design needs. Make them smaller, not different.
- Don't commit huge originals next to the optimised ones unless the project already keeps originals.
- Don't change `alt` text.

## Check
Re-audit. `image-delivery-insight` should be gone or much smaller, and LCP should drop if the main image was fixed.
