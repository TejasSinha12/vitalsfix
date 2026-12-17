# Example: Start Bootstrap Creative (plain HTML + Bootstrap)

A real run of vitalsfix on [StartBootstrap/startbootstrap-creative](https://github.com/StartBootstrap/startbootstrap-creative),
a one-page Bootstrap 5 theme, at commit `b1762d8` (Bootstrap 5.2.3, Bootstrap Icons 1.5.0). Like
[Agency](startbootstrap-agency.md), the repo ships its built page in `dist/` (made from Pug and Sass in `src/`), which
was served with `npx serve`. Measured on 2026-12-17 with vitalsfix and Lighthouse 13.6.0, phone settings, median of 5
runs, on `127.0.0.1`.

The page links four stylesheets from other servers in the `<head>`: Bootstrap Icons, two Google Fonts and the CSS of
SimpleLightbox, the picture viewer that opens when a portfolio photo is clicked. The largest element is the header,
whose CSS background is a 507 KB JPEG.

## The audit

```
$ npx vitalsfix audit http://127.0.0.1:5210/ --runs 5

vitalsfix http://127.0.0.1:5210/ (mobile)
Score 77/100

  First paint          1.8 s
  Largest paint (LCP)  5.8 s
  Page weight          1.2 MB

  LCP element          body#page-top > header.masthead

11 things to fix, biggest first
  1. Files are not cached, so every visit downloads them again (Est savings of 859 KiB)
  2. Images are bigger than they need to be (Est savings of 210 KiB)
       - body#page-top > header.masthead (bg-masthead.jpg) 115 KB wasted
  3. The biggest element on screen starts loading too late
  ...
  7. Icon fonts with thousands of icons are downloaded for the few this page shows (1 icon font, 89 KB)
       - https://cdn.jsdelivr.net/npm/bootstrap-icons@1.5.0/font/fonts/bootstrap-icons.woff2?... (Bootstrap Icons) 88.8 KB
  8. Most of the CSS sent is never used (Est savings of 30 KiB)
  9. Icon tags make the browser download the italic Merriweather font
       fix: vitalsfix recipe fonts
       - 5 icons are written as <i> tags, which are italic, and no text on the page is: add [class^="bi-"], [class*=" bi-"] { font-style: normal; } to the CSS
 10. Text stays invisible while web fonts load (Est savings of 170 ms)
 11. Scripts and styles block the page from showing (Est savings of 170 ms)
       - https://fonts.googleapis.com/css?family=Merriweather+Sans:400,700 (from another server: ...) 902 ms lost
       - https://cdnjs.cloudflare.com/ajax/libs/SimpleLightbox/2.1.0/simpleLightbox.min.css (a lightbox, only used after a click: load it without blocking the page) 833 ms lost
       - https://cdn.jsdelivr.net/npm/bootstrap-icons@1.5.0/font/bootstrap-icons.css (from another server: ...) 814 ms lost
```

(Shortened. Problem 9 and the lightbox note in problem 11 are new, written for this page: see below.)

## Six fixes, measured twice

Each fix was made on a copy of `dist/`, on top of the one before, and the builds were served side by side. They were
measured once in order and once in reverse order, 5 runs each. Fixes 5 and 6 were measured later the same way, with
build 4 measured again next to them (96, 1.2 s, 2.71 s, the same as before).

| Build | Score | First paint | LCP | Page weight |
|---|---|---|---|---|
| As shipped | 78 / 77 | 1.5 s / 1.8 s | 5.86 s / 5.86 s | 1.2 MB |
| 1. Lightbox CSS loaded without blocking | 78 / 78 | 1.65 s / 1.6 s | 5.8 s / 5.9 s | 1.2 MB |
| 2. + icons and fonts on the site | 77 / 77 | 1.05 s / 1.05 s | 6.9 s / 6.9 s | 1.1 MB |
| 3. + smaller images | 93 / 93 | 1.2 s / 1.2 s | 3.15 s / 3.16 s | 454 KB |
| 4. + icon tags set to font-style: normal | 96 / 96 | 1.2 s / 1.2 s | 2.71 s / 2.71 s | 355 KB |
| 5. + compressed CSS | 97 / 97 | 1.2 s / 1.2 s | 2.56 s / 2.63 s | 352 KB |
| 6. + only the Bootstrap parts the page uses | 97 / 97 | 1.05 s / 1.05 s | 2.56 s / 2.56 s | 342 KB |

```
$ npx vitalsfix compare before.json fix6.json

Score 77 -> 97 +20

  First paint             1.8 s ->    1.1 s  -758 ms
  Largest paint (LCP)     5.8 s ->    2.6 s  -3.2 s
  Blocking time            4 ms ->     0 ms  same
  Layout shift (CLS)      0.009 ->    0.017  0.008
  Speed index             2.5 s ->    1.1 s  -1.4 s
  Page weight            1.2 MB ->   342 KB  -879 KB

Fixed:
  - Images are bigger than they need to be (image-delivery-insight)
  - CSS is not minified (unminified-css)
  - Images have no width and height, so the page jumps when they load (unsized-images)
  - Icon fonts with thousands of icons are downloaded for the few this page shows (icon-font)
  - Text stays invisible while web fonts load (font-display-insight)

No regression.
```

The page looks the same before and after: checked in Chrome at phone and desktop sizes (header, the 5 icons, fonts,
the portfolio photos, and the lightbox opening, styled, on a click). For fixes 5 and 6 every element's position, size,
colors and font were compared with build 4, on a phone, with the phone menu open, and on a desktop: none changed.

### Fix 1: load the lightbox CSS without blocking

SimpleLightbox's CSS only styles the viewer that opens on a click, so it became
`<link rel="preload" as="style" onload="this.onload=null;this.rel='stylesheet'">` with a `<noscript>` copy. **On its
own this changed nothing** (first paint 1.5-1.8 s before, 1.6-1.65 s after): three other stylesheets from other
servers still blocked the page, and the browser was waiting for them anyway. It matters once they are gone. Build 2
with the lightbox CSS blocking again gave a first paint of 1.42 s and 1.44 s, against 1.05 s with it not blocking.
vitalsfix now marks lightbox and gallery stylesheets (SimpleLightbox, GLightbox, Fancybox, PhotoSwipe and others) in
the render-blocking finding.

### Fix 2: Bootstrap Icons and the fonts on the site

Bootstrap Icons' CSS and font came from the same version on npm (`npm pack bootstrap-icons@1.5.0`; the CSS is the
same file the CDN sends) and were cut to the page's 5 icons with the fonts recipe's step 6, which now takes `P=bi`:
the font went from 89 KB to 1 KB and the CSS from 66 KB to under 1 KB. Google Fonts serves Merriweather and
Merriweather Sans as variable fonts; the three Latin files Chrome downloaded (normal, italic, and the sans) went into
`assets/fonts/` with `font-display: swap`, and both Google links were removed. **First paint 1.6 s → 1.05 s.**

But **LCP got worse, 5.9 s → 6.9 s.** The three font files (231 KB) now came from the same server as the header
image and were found at the same moment, so they shared the download with it. From Google they had started later,
after a separate connection. This is why the fonts recipe now says to check LCP after moving fonts.

### Fix 3: smaller images

The header's 1900 × 1267 JPEG (507 KB) became WebP: 16 KB at 800 px wide for phones, and 94 KB at full size from
801 px up, with a `min-width` media query in the CSS. The six portfolio thumbnails became WebP (317 KB → 134 KB) with
`width="650" height="350"` and `loading="lazy"`. **Score 77 → 93, LCP 6.9 s → 3.15 s, 1.1 MB → 454 KB.** First paint
went from 1.05 s to 1.2 s here, in both rounds; Lighthouse then also listed `js/scripts.js` as blocking, which it
hadn't before. We didn't find why.

### Fix 4: don't let the icons download the italic font

Chrome downloaded the italic Merriweather although no text on the page is italic. The icons are written as
`<i class="bi-gem">`, and `<i>` is italic: even an empty one makes the browser load its font in italic to lay out the
line. Font Awesome's CSS sets `font-style: normal` on the icon tag; Bootstrap Icons sets it only on the `::before`
that draws the icon. One line fixed it:

```css
[class^="bi-"], [class*=" bi-"] { font-style: normal; }
```

The italic file (98 KB) is no longer downloaded. **Score 93 → 96, LCP 3.23 s → 2.71 s** (build 3 measured again
next to it, twice). vitalsfix has a new check for
this, `icon-italic`, which reads the page's HTML and CSS: empty `<i>` icon tags whose CSS doesn't set font-style on
the tag, an italic text font in the CSS, and no italic text on the page.

### Fixes 5 and 6: the theme's own Sass build

The CSS is built by `scripts/render-scss.js` from `src/scss/styles.scss`, which imports all of Bootstrap, expanded
(245 KB, 31 KB gzipped). Fixes 2-4's CSS changes were moved into the Sass files, giving the same CSS as build 4. Then:

- Fix 5: `outputStyle: 'compressed'` in `sass.renderSync`: 203 KB, 29 KB gzipped. LCP 2.71 s → 2.56-2.63 s, first
  paint the same.
- Fix 6: `@import "bootstrap/scss/bootstrap.scss"` replaced by 18 of its 38 imports (functions, variables, maps,
  mixins, utilities, root, reboot, type, images, containers, grid, forms, buttons, transitions, nav, navbar, helpers,
  utilities/api). Tables, cards, modals, dropdowns, carousels and the other components appear in no class on the
  page: 129 KB, 19 KB gzipped. **First paint 1.2 s → 1.05 s.**

## Tried and not kept

- **Fonts from Google Fonts, not on the site.** Build 3 with the Google links back gave score 97, LCP 2.33 s and first
  paint 1.8 s, against 93, 3.15 s and 1.2 s. Fix 4 closed most of that LCP gap; with fix 6 the page is 97 with the
  fonts on the site and a first paint 0.75 s sooner.
- **Preloading the header image** (with `media` for the two sizes and `fetchpriority="high"`) on build 3: LCP 3.08 s
  in both rounds against 3.15 s, score 94 against 93. Removing the italic font did more.

## What's left

- **Caching:** `npx serve` sends no long cache header. On a real host, give `assets/`, `css/` and `js/` a long cache
  time (`vitalsfix recipe caching`).
- **The contact form's script redirects** (`sb-forms-latest.js` to `sb-forms-0.4.1.js`), as on Agency. It loads at the
  end of the page.
- **Bootstrap's utilities** are still most of the CSS; Bootstrap's `$utilities` map can drop the ones no page uses.
  Not measured yet.

## What vitalsfix learned from this site

- A new check, `icon-italic`, and fonts recipe step 8: icon `<i>` tags that make the browser download the italic font.
- The render-blocking finding marks lightbox and gallery stylesheets as only needed after a click, and the recipe says
  how to load them without blocking, and that it helps only once the other blocking files are gone.
- The fonts recipe's step 6 commands work for Bootstrap Icons as well as Font Awesome (one class prefix, `P`), checked
  to give the same result as before on Font Awesome's CSS.
- The unused-code recipe: import only the Bootstrap parts a Sass-built site uses; the modern-javascript recipe: ask
  Sass for compressed CSS.
- The fonts recipe: after moving fonts to the site, check LCP as well as the first paint.
