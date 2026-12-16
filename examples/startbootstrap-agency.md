# Example: Start Bootstrap Agency (plain HTML + Bootstrap)

A real run of vitalsfix on [StartBootstrap/startbootstrap-agency](https://github.com/StartBootstrap/startbootstrap-agency),
a one-page Bootstrap 5 theme, at commit `b2d5d5c` (Bootstrap 5.2.3). The repo ships its built page in `dist/`
(made from Pug and Sass in `src/`), which was served as it is with `npx serve`. Measured on 2026-12-16 with vitalsfix
and Lighthouse 13.6.0, phone settings, median of 5 runs, on `127.0.0.1`.

It is the first example built the way many plain HTML sites are: no framework, Bootstrap from npm, and Font Awesome,
Google Fonts and Bootstrap's JavaScript linked from other servers. The page loads three of those in the `<head>`.

## The audit

```
$ npx vitalsfix audit http://127.0.0.1:5101/ --runs 5

vitalsfix http://127.0.0.1:5101/ (mobile)
Score 65/100

  First paint          4.4 s
  Largest paint (LCP)  8.4 s
  Page weight          1.6 MB

  LCP element          body#page-top > header.masthead

10 things to fix, biggest first
  1. Files are not cached, so every visit downloads them again (Est savings of 999 KiB)
  2. Scripts and styles block the page from showing (Est savings of 2,730 ms)
       - https://use.fontawesome.com/releases/v6.3.0/js/all.js (from another server: ...) 3.7 s lost
       - https://fonts.googleapis.com/css?family=Montserrat:400,700 (from another server: ...) 867 ms lost
       - http://127.0.0.1:5101/css/styles.css 752 ms lost
  3. The biggest element on screen starts loading too late
  4. Files wait on other files before they start loading
  5. An icon script with every icon in the set is downloaded for the few this page shows (1 icon script, 520 KB)
       fix: vitalsfix recipe fonts
       - https://use.fontawesome.com/releases/v6.3.0/js/all.js (Font Awesome) 520 KB
  6. Images are bigger than they need to be (Est savings of 145 KiB)
  ...
```

(Shortened. Problem 5 is a new check, written for this page: see below.)

The page waits for Font Awesome's `all.js` before it shows anything. It is the SVG + JavaScript version of Font
Awesome: 1.4 MB of JavaScript (520 KB to download) holding about 2,000 icons, which turns each `<i class="fa-...">`
into an `<svg>` in the browser. The page shows 10 icons. Lighthouse lists the file as render-blocking, but not that
nearly all of it is icons the page never uses, so vitalsfix now has its own `icon-script` check for it.

## Three fixes, measured twice

Each fix was made on a copy of `dist/`, on top of the one before, and all four builds were served side by side. They
were measured once in this order and once in reverse order, 5 runs each:

| Build | Score | First paint | LCP | Page weight |
|---|---|---|---|---|
| As shipped | 64 / 65 | 4.5 s / 4.3 s | 7.9 s / 8.0 s | 1.6 MB |
| 1. Icons drawn as SVG at build time | 82 / 82 | 1.5 s / 1.7 s | 4.9 s / 4.8 s | 1.1 MB |
| 2. + fonts copied to the site | 82 / 82 | 1.05 s / 1.05 s | 4.9 s / 4.9 s | 1.1 MB |
| 3. + smaller images | 99 / 99 | 1.05 s / 1.05 s | 1.96 s / 2.1 s | 391 KB |

```
$ npx vitalsfix compare before.json fix3.json

Score 65 -> 99 +34

  First paint             4.3 s ->    1.1 s  -3.3 s
  Largest paint (LCP)     8.0 s ->    2.1 s  -5.9 s
  Blocking time           24 ms ->     0 ms  -24 ms
  Layout shift (CLS)      0.007 ->    0.005  -0.002
  Speed index             4.3 s ->    1.1 s  -3.3 s
  Page weight            1.6 MB ->   391 KB  -1.2 MB

Fixed:
  - An icon script with every icon in the set is downloaded for the few this page shows (icon-script)
  - Images are bigger than they need to be (image-delivery-insight)
  - Text stays invisible while web fonts load (font-display-insight)

No regression.
```

The page looks the same before and after (checked in Chrome: the header, the 31 icons including the stacked ones in
"Services", the fonts and every image).

### Fix 1: draw the icons when building, not in the browser

The fonts recipe's step 7 has a script for this (`vitalsfix recipe fonts`). It reads the built pages, replaces each
`<i class="fas fa-...">` with the icon's `<svg>` from Font Awesome's own packages (same version, 6.3.0), writes Font
Awesome's CSS for those SVGs to `css/fontawesome-svg.css` (21 KB, 3 KB gzipped) and removes the `all.js` tag:

```
$ node fa-inline.mjs dist
1 pages, 10 icons: fab facebook-f, fab linkedin-in, fab twitter, fas bars, fas circle, fas laptop, fas lock, fas plus, fas shopping-cart, fas xmark
```

**Score 64 → 82, first paint 4.5 s → 1.5 s, LCP 7.9 s → 4.8-4.9 s**, about 515 KB less. Putting the icon CSS into
`styles.css` instead of its own file measured the same (82, LCP 4.88 s either way), so the script keeps it separate.

### Fix 2: copy the two Google Fonts to the site

The page linked two Google Fonts stylesheets in the `<head>`, asking for Roboto Slab in four weights. In Chrome only
three font files are used: Montserrat 400 and 700 and Roboto Slab 400. Those three Latin WOFF2 files (47 KB) went
into `assets/fonts/`, with their `@font-face` rules (`font-display: swap`) at the top of `styles.css`, and both
Google links were removed. **First paint 1.5 s → 1.05 s** in both rounds. LCP didn't move: the largest element is
the header's background image, which comes next. CLS stayed at 0.005 with `swap`.

### Fix 3: smaller images, the header's first

The LCP element is `header.masthead`, whose CSS background is a 1900 × 1250 JPEG of 233 KB. It became WebP: 13 KB at
960 px wide for phones, and 56 KB at full size from 768 px up, with a `min-width` media query in the CSS. Further
down: the team photos (500 px shown at 224 px) became 400 px WebP (159 → 43 KB), the portfolio and timeline images
WebP (210 → 84 KB) with `width`, `height` and `loading="lazy"`, and the contact section's map background a lossless
WebP (356 → 209 KB; it has transparency). **Score 82 → 99, LCP 4.9 s → about 2 s, page weight 1.1 MB → 391 KB.**

## Tried and not kept: preloading the header image

vitalsfix still says "fetchpriority=high should be applied" for the header, which only a
`<link rel="preload" as="image" fetchpriority="high">` can give a CSS background. Measured twice, 5 runs each:

- with the original 233 KB JPEG, the preload moved LCP from 4.88 s to 4.73 s (score 82 → 83);
- with the small WebP files it didn't help: 2.1 s in all 10 runs, where without it runs gave 1.95 or 2.1 s.

Making the image small did far more than the preload. The lcp-image recipe now says to do that first, and to keep a
preload only when a compare shows it helps.

## What's left

- **Caching:** `npx serve` sends no long cache header. On a real host, give `assets/`, `css/` and `js/` a long
  cache time (`vitalsfix recipe caching`), and rename a file when it changes.
- **`styles.css` blocks the first paint and isn't minified:** it is all of Bootstrap (250 KB, 34 KB gzipped). The
  theme's Sass build can import only the Bootstrap parts the page uses and write compressed CSS.
- **The contact form's script redirects:** `sb-forms-latest.js` answers with a redirect to `sb-forms-0.4.1.js`.
  vitalsfix now shows this in the request-chain finding ("reached through a redirect") instead of listing the same
  file twice. It loads at the end of the page, so it doesn't hold back the first paint.
- **The four client logos are SVGs without `width` and `height`**, so the layout-shift check still lists them.

## What vitalsfix learned from this site

- A new check, `icon-script`: icon scripts that carry their whole set (Font Awesome's `all.js`, `solid.js`,
  `brands.js`, and the browser builds of Feather and Lucide), and fonts recipe step 7 to draw the icons when building.
- `vitalsfix init`, `recipe` and the audit's start hint now recognize a plain HTML site whose pages are built into
  `dist/` (or `build/`, `_site/`, `out/`), as Start Bootstrap's templates are, and suggest
  `npm run build && npx serve dist`. Before, the project wasn't recognized at all.
- Render-blocking files are sorted by the time they cost even when Lighthouse gives one of them no time (one of the
  two Google Fonts stylesheets here).
- A redirect in a request chain is shown once, with a note to link the final address.
- The lcp-image recipe: shrink a CSS background hero before preloading it, with the numbers above.
