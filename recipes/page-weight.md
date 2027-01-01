# Recipe: page-weight

**Fixes:** `total-byte-weight` (the page downloads too much in total), `offscreen-videos` (vitalsfix's own check: a video
further down the page downloads before anyone scrolls to it, see Videos below), `search-index` (a Docsify search box downloads
every page of the site, see By framework), `early-prefetch` (files for later pages
are prefetched while this page is still loading), `heavy-html` (pictures or data inside the HTML itself, see below) and `unused-preload` when it lists stylesheets, scripts or images
(preloaded files the page doesn't use).
Lighthouse adds up every file the page downloads. Over about 2.6 MB the check starts failing; the typical page is
about 4 MB. A heavy page is slow on phones and costs visitors mobile data, even when each file looks fine by itself.

## Find it
The audit lists the biggest files first, with their size. Sort them into groups and fix the biggest group first:
- **Images and video** are usually most of it: go to `vitalsfix recipe images`.
- **JavaScript**: go to `vitalsfix recipe unused-code` and `vitalsfix recipe modern-javascript`.
- **Fonts**: more than 2 to 4 font files, or full fonts with every language: `vitalsfix recipe fonts`.
- **Third-party files** (other domains): `vitalsfix recipe third-parties`.
- **3D models** (`.gltf` with its `.bin` and texture files, `.glb`, `.hdr`): see step 4. A model exported from
  Blender or Sketchfab is often 5 to 20 MB, mostly full-size textures and uncompressed geometry.

## Fix, in this order
1. **Don't load what isn't seen.** Images below the first screen get `loading="lazy"` (never the main/LCP image).
   Videos: see below.
2. **Shrink each big image**: modern format (AVIF/WebP), the size it is shown at, `srcset` for phones. This is
   usually the biggest saving.
3. **Swap autoplay GIFs for video.** A GIF is often 5 to 10 times bigger than the same clip as MP4/WebM:
   `<video autoplay muted loop playsinline>`.
4. **Compress 3D models.** One command packs a `.gltf` and its files into a single `.glb`, compresses the geometry
   and shrinks the textures:
   `npx @gltf-transform/cli optimize scene.gltf scene.glb --compress meshopt --texture-compress webp --texture-size 1024`.
   Then load `scene.glb` instead of `scene.gltf`. Meshopt needs its decoder in the loader: three.js
   `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)`; `useGLTF` from `@react-three/drei` sets it by default. On a real
   three.js portfolio this took a desk scene from 15.7 MB to 1.4 MB and a planet from 3.0 MB to 485 KB; the page went
   from 17.2 MB to 2.6 MB and Blocking time from 406 to 228 ms, and the models looked the same. Use
   `--compress draco` only if the loader already has a Draco decoder (drei's loads it from Google's CDN).
5. **Cut fonts**: WOFF2 only, subset to the languages you use, drop weights you don't use (or use one variable font).
6. **Split JavaScript** so each page loads only its own code, and remove libraries you don't need. Load a 3D canvas
   with a lazy `import()` so three.js doesn't hold up the text on the first screen.
7. **Turn on compression** (Brotli or gzip) for HTML, CSS, JS, JSON and SVG: `vitalsfix recipe server`.
8. **Remove `<link rel="prefetch">` tags that start during the page load** (`early-prefetch`). A prefetch in the
   HTML downloads at once and shares the connection with the page's own files. Delete the ones for files no page
   shows, and the ones for files this page already loads (they are downloaded twice). Keep a prefetch only for the
   page most visitors open next, and add it after load instead (framework link prefetching on hover or in view does
   this). On a real VitePress site, removing four prefetched images (12 KB) moved LCP from 2.3 s to 2.0 s.
9. **Remove `<link rel="preload">` tags the page doesn't use** (`unused-preload`). A preload downloads at once with
   high priority, ahead of the page's own images. Chrome lists a preloaded file the page didn't use within 3 seconds
   of loading: delete the tag, or fix its `as` value (`as="style"` for a stylesheet, `as="script"` for a script) if
   the page does use the file. Unused font preloads are in `vitalsfix recipe fonts`.

## Videos
- **A video that starts when the visitor presses play** costs almost nothing before that: with no `preload` attribute or
  with `preload="metadata"`, Chrome read 5 KB of a 9 MB file. Add a `poster` image so the space isn't empty.
- **A muted video that plays by itself** (`autoplay muted loop`) is downloaded at once, also when it is far below the first
  screen. In a test page with a 9 MB one at the bottom, 3 MB arrived while the page loaded, and `preload="none"` or `loading="lazy"` on the tag
  didn't stop that. Started only when it comes into view, that was 36 KB (the poster):
  ```html
  <video data-src="/tour.mp4" poster="/tour.jpg" width="960" height="408" muted loop playsinline preload="none"></video>
  <script type="module">
    const seen = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        seen.unobserve(target);
        target.src = target.dataset.src;
        target.play().catch(() => {});
      }
    });
    document.querySelectorAll("video[data-src]").forEach((video) => seen.observe(video));
  </script>
  ```
- **Make the file smaller.** 20 seconds of a real site's video (960x408) went from 2.0 MB to 512 KB and stayed very close to it
  (SSIM 0.99): `ffmpeg -i tour.mp4 -c:v libx264 -crf 28 -preset slow -pix_fmt yuv420p -movflags +faststart -an small.mp4`.
  `-an` drops the sound: only for a video that is always muted. AV1 (`-c:v libsvtav1 -crf 40`) made it 458 KB, but older iPhones can't
  play it, so it needs the MP4 beside it as a second `<source>`.
- Give the `<video>` a `width` and `height`, or the page jumps when it loads.

## Pictures and data inside the HTML
`heavy-html` lists what the HTML carries. The browser downloads all of it before whatever comes after in the page, on every visit, and
`loading="lazy"` does nothing for it. On a test page, one 290 KB picture far below the first screen made the first paint 2.1 s instead of 0.6 s.
- **Pictures as `data:` addresses:** save them as files and link them, with `loading="lazy"` below the first screen. They often come from an
  editor that pastes pictures into the text, or from a build setting: Vite's `build.assetsInlineLimit` (4 KB by default), webpack's `url-loader`
  limit. Small icons under 2 to 4 KB can stay.
- **Data for scripts** (`__NEXT_DATA__`, `self.__next_f`, `__NUXT__`, JSON in a `<script>`): the page's loader returns more than the page shows.
  Return only the fields it draws (`{ id, title }` of each post, not the whole post), and load long lists when someone opens them.
- **SVG drawings:** link a big one as a file (`<img src="map.svg">`) unless CSS or JavaScript changes its parts. For an icon used many times, keep
  one `<symbol>` and repeat `<use href="#icon">`. `npx svgo` takes out what editors leave in.

## By framework
- **Next.js:** `next/image` resizes and serves AVIF/WebP; `next/font` subsets and self-hosts fonts. Check
  `@next/bundle-analyzer` for big client bundles.
- **Nuxt:** `@nuxt/image` (`<NuxtImg>`) and `@nuxt/fonts`; `npx nuxi analyze` shows bundle sizes.
- **Astro:** `<Image />` / `<Picture />` from `astro:assets` for images; Astro ships no JavaScript by default, so
  check which components use `client:*` directives.
- **SvelteKit:** `@sveltejs/enhanced-img` for images; `vite-bundle-visualizer` for bundle sizes.
- **Vite / React Router / Remix / TanStack Start:** `vite-imagetools` or `vite-plugin-image-optimizer` for images;
  `rollup-plugin-visualizer` shows what fills the bundle; lazy-load routes with `import()`.
- **Create React App:** `npx source-map-explorer 'build/static/js/*.js'` shows what fills the bundle; convert images
  with `npx sharp-cli` and split routes with `React.lazy`.
- **Gatsby:** `gatsby-plugin-image` for images; `gatsby-plugin-webpack-bundle-analyser-v2` shows what fills the
  bundles. Big JSON in page queries ends up in `/page-data/`: query only the fields the page shows.
- **WordPress:** an image plugin that serves WebP/AVIF and right-sized images (WordPress already adds `srcset`);
  turn off plugins that add scripts and styles to every page.
- **Docsify:** the search plugin makes its index in each visitor's browser, and for that it downloads every page the sidebar links to while the
  first page is still loading (`search-index`; again after a day). Add this to `plugins` in `window.$docsify`: the pages are then downloaded when
  someone clicks into the search box.
  ```js
  function (hook) {
    hook.init(() => {
      const get = Docsify.get;
      const waiting = [];
      let used = false;
      Docsify.get = (...args) =>
        used ? get(...args) : new Promise((done, failed) => waiting.push(() => get(...args).then(done, failed)));
      addEventListener("focusin", (e) => {
        if (used || !e.target.closest(".search")) return;
        used = true;
        waiting.forEach((run) => run());
      });
    });
  },
  ```
  Checked on 4.6, 4.13 and 5.1: the same results as before for the same word. On a site of 52 pages it took 49 requests and 80 KB off every first
  visit. The score and LCP stayed the same, so do it for the visitors' data, after the bigger problems. Another plugin of yours
  that calls `Docsify.get` would wait too.
- **Plain HTML:** convert images with `npx sharp-cli` or Squoosh, add `width`/`height` and `loading="lazy"` below the
  fold, and use `<video>` instead of GIFs.
- **VuePress:** 1.x puts a `rel="prefetch"` link to the script of every page of the site in every page. Turn that off with
  `shouldPrefetch: () => false` in `.vuepress/config.js`. On a copy of a page of VuePress 1's own docs, 121 links fewer took
  the download from 887 to 509 KB; the score stayed the same. 2.x prefetches only the pages a page links to, and
  `shouldPrefetch: false` stops that too.
- **VitePress:** images in `public/` are copied as they are; images linked from Markdown with a relative path are
  hashed but not compressed, so convert them before committing. Check `transformHead` and `head` for
  `rel="prefetch"` links: each one downloads a file while the page loads. On a real VitePress site, removing four
  prefetched images (two never shown, two already on the page) and lazy-loading the team avatars took the home page
  from 234 KB to 187 KB and LCP from 2.7 s to 2.2 s.
- **Docusaurus:** blog `authors.yml` with `image_url: https://github.com/<name>.png` downloads the full-size GitHub
  photo for a small circle: add `?size=96`. On the classic starter that took a blog post from 633 KB to 361 KB (one
  photo was 283 KB). Images in Markdown are copied as they are: converting the starter's 1500 px, 94 KB JPEG banner
  to a 1000 px WebP (20 KB) took the post to 283 KB.
- **Hugo:** images in page bundles or `assets/` can be resized and converted with `.Process "resize 800x webp"`
  (`static/` files can't), and fonts in `static/fonts/` should be WOFF2. On the [Hugo docs](../examples/hugo-docs.md),
  WOFF2 fonts and dropping an italic font preload took the home page from 463 KB to 341 KB.
- **Jekyll:** images are copied as they are, so a big PNG in `assets/img/` is sent whole. On
  [beautiful-jekyll](../examples/beautiful-jekyll.md) one post thumbnail was 396 KB of the home page's 913 KB; as a
  384 px WebP the page is 524 KB.
- **Angular:** `ng build` prints the size of every file; `ng build --stats-json` writes what is in them (open `stats.json` on
  [esbuild.github.io/analyze](https://esbuild.github.io/analyze/)). Keep `budgets` in angular.json, so a build that grows fails.
- **Analog:** `vite build` prints the size of every file. Pages are split already; what every page pays for is imported in `src/app/app.ts` and
  `src/app/app.config.ts`. Files in `public/` are copied as they are, so convert pictures before you add them.

## Don't
- Don't lazy-load the main (LCP) image or anything on the first screen.
- Don't remove images, videos or features to get under the limit. Ask first; make them smaller instead.
- Don't go below `--texture-size 1024` for a model that fills the screen without looking at it first: textures get
  blurry. Compare the model before and after in a browser.

## Check
Re-audit. The total size in `total-byte-weight` should drop; LCP usually drops with it on a phone.
