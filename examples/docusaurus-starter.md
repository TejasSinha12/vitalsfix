# Example: Docusaurus classic starter

A real run of vitalsfix on the site made by `npx create-docusaurus@latest my-site classic --javascript` (Docusaurus
3.10.2) on 2026-12-09: the home page, the first doc page and the "Welcome" blog post. Measured the same day with
vitalsfix and Lighthouse 13.6.0, phone settings, median of 5 runs. The site was built with `npm run build` and
served from `build/` by a small local server that compresses text files and caches `/assets/` for a year, like a
real static host. (`docusaurus serve` sends no compression and no cache header at all, so it would show problems a
real host doesn't have. `vitalsfix init` now suggests `npx serve build` for Docusaurus.)

All three pages scored 100 already. Three small changes made the blog post **55% lighter (633 KB to 283 KB)** and
gave every page's logo a size. No time moved: the images that shrank are below the first screen.

## Before

```
$ npx vitalsfix audit http://127.0.0.1:3010/ http://127.0.0.1:3010/docs/intro http://127.0.0.1:3010/blog/welcome --runs 5 --out .vitalsfix/before

  Page          Score      LCP     CLS      TBT    Weight  Problems
  home            100   901 ms   0.000    30 ms    222 KB  4
  docs-intro      100   902 ms   0.000    34 ms    222 KB  4
  blog-welcome    100   902 ms   0.000    17 ms    633 KB  6
```

The blog post's findings included:

```
  3. Files are not cached, so every visit downloads them again (Est savings of 287 KiB)
       fix: vitalsfix recipe caching
       - https://avatars.githubusercontent.com/u/1315101?v=4 283 KB wasted
  4. Images are bigger than they need to be (Est savings of 368 KiB)
       fix: vitalsfix recipe images
       - div.col > div.avatar > a.avatar__photo-link > img.avatar__photo (1315101) 293 KB wasted
       - article > div#__blog-post-container > p > img.img_ev3q (docusaurus-plushie-banner-....jpeg) 75.4 KB wasted
```

## Fix 1: ask GitHub for small author photos (kept)

`blog/authors.yml` points each author at `https://github.com/<name>.png`, which is the full-size photo. One of the
two was 283 KB, for a small circle next to the title. GitHub takes a size:

```yaml
image_url: https://github.com/yangshun.png?size=96
```

Blog post: 633 KB -> **361 KB** (3 runs). Every blog page with that author gets the same saving. (The caching
problem for these photos is GitHub's header, not something the site controls; with small photos it matters less.)

## Fix 2: a smaller banner, as WebP (kept)

The post shows `docusaurus-plushie-banner.jpeg`, 1500 x 500 px and 94 KB, inside a column well under 1000 px wide.

```
cwebp -q 80 -resize 1000 0 docusaurus-plushie-banner.jpeg -o docusaurus-plushie-banner.webp
```

20 KB, and the Markdown now links the `.webp`. Docusaurus already gave the image `width`, `height` and
`loading="lazy"`. Blog post: 361 KB -> **287 KB** (3 runs).

## Fix 3: give the navbar logo a size (kept)

Every page listed "Images have no width and height" for the logo. Two lines in `docusaurus.config.js`:

```js
logo: { alt: 'My Site Logo', src: 'img/logo.svg', width: 32, height: 32 },
```

The problem is gone on all three pages. CLS was already 0 here (the logo is small and the navbar has a fixed
height), so no number moved; it keeps the page from jumping if the logo or navbar changes.

## After (all three fixes, 5 runs)

```
$ npx vitalsfix compare .vitalsfix/before .vitalsfix/after

blog-welcome
  Page weight            633 KB ->   283 KB  -350 KB
Fixed:
  - Images have no width and height, so the page jumps when they load (unsized-images)

docs-intro
Fixed:
  - Images have no width and height, so the page jumps when they load (unsized-images)

home
Fixed:
  - Images have no width and height, so the page jumps when they load (unsized-images)

No page got slower.
```

| Blog post | Before | After |
| --- | --- | --- |
| Score | 100 | 100 |
| LCP | 902 ms | 903 ms |
| Page weight | 633 KB | 283 KB |

## Left alone

- The only file that blocks the first paint is the theme's CSS (`styles.<hash>.css`, 150 to 300 ms of the 0.9 s
  first paint). Docusaurus builds it from the theme and every page's CSS, and the starter's own `custom.css` is tiny,
  so there was nothing to cut without changing Docusaurus itself.
- "Most of the JavaScript sent is never used" (about 59 KB of `main.js`): that is Docusaurus's own app code.

## What vitalsfix learned from this site
- Docusaurus is detected (it wasn't before), gets the React fixes, and every recipe has a Docusaurus fix.
- `docusaurus serve` sends no compression and no cache header, so `init` suggests `npx serve build` instead.
- Markdown images in Docusaurus are lazy-loaded automatically: the lcp-image recipe shows how to write a top-of-page
  image as JSX with `fetchPriority="high"` instead (checked in a build).
