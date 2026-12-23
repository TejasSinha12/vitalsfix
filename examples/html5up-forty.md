# Example: HTML5 UP Forty (plain HTML, jQuery)

A real run of vitalsfix on Forty, a free template from [HTML5 UP](https://html5up.net) with a picture behind its first
screen, in the copy at [zce/html5up](https://github.com/zce/html5up), commit `f32c95c`. There is no build: the folder
was served with `npx serve`. Measured on 2026-12-23 with vitalsfix and Lighthouse, phone settings, on `127.0.0.1`: the
home page, and `landing.html`, which has another banner picture.

**Home page: score 84 to 100, first paint 1.6 s to 0.9 s, LCP 4.4 s to 1.8 s, 639 KB to 109 KB.** One visible change: the opening animation is gone.

**Read the picture sizes with care.** The template comes with blurry color gradients in place of real photos, and those
shrink to almost nothing: the 192 KB banner became 2 to 6 KB as WebP, and the 11 other pictures went from 574 KB to
20 KB. Real photos save far less. What carries over is which file held the page back, and that Lighthouse didn't say so.

## The audit

```
$ npx vitalsfix audit http://127.0.0.1:4431/landing.html

12 things to fix, biggest first
  1. The picture behind the first screen is a CSS background, and heavier than it needs to be
       - images/pic07.jpg (1440x575 JPEG in a box of 721x548 screen pixels, 2.1 times what it can show; WebP or AVIF is smaller) 124 KB
       - images/banner.jpg (downloaded for the same element and never shown: the CSS asks for it, then a script puts another picture there) 192 KB
  3. Files wait on other files before they start loading
       - https://fonts.googleapis.com/css?family=... (found through @import in main.css: link it in the HTML so it starts right away)
  4. Scripts and styles block the page from showing (Est savings of 990 ms)
  8. Icon fonts with thousands of icons are downloaded for the few this page shows (1 icon font, 76 KB)
 10. The page stays hidden until everything on it has loaded
       - #banner is under a solid layer (#banner:after) until then: Lighthouse counts it as shown, visitors don't see it yet
```

(Shortened.) Number 1 is new from this run. Lighthouse's own image check passed on both pages.

## Five fixes, measured twice

Each fix is on top of the one before. Every build was measured with 5 runs, twice, on the same day. Where the medians of
the two rounds differ, both are shown.

Home page:

| Build | Score | First paint | LCP | Speed index | CLS | Weight |
|---|---|---|---|---|---|---|
| 0. As downloaded | 84 | 1.61 s | 4.43 s / 4.44 s | 2.00 s / 1.97 s | 0.000 | 639 KB |
| 1. + small banner picture | 92 | 1.63 s | 3.24 s / 3.23 s | 2.02 s | 0.000 | 449 KB |
| 2. + no `@import`, fonts on the site | 91 | 0.91 s / 0.90 s | 3.46 s | 1.65 s / 2.28 s | 0.000 | 449 KB |
| 3. + icon font cut to the used icons | 94 | 0.92 s / 0.90 s | 3.03 s / 3.09 s | 1.73 s / 1.65 s | 0.000 | 376 KB |
| 4. + not hidden while loading | 94 | 0.91 s | 3.09 s | 0.91 s | 0.002 | 376 KB |
| 5. + tile pictures as WebP, banner picture in the HTML | 100 | 0.91 s / 0.90 s | 1.81 s / 1.80 s | 0.91 s / 0.90 s | 0.002 | 109 KB |

`landing.html`:

| Build | Score | First paint | LCP | Speed index | CLS | Weight |
|---|---|---|---|---|---|---|
| 0. As downloaded | 84 | 1.62 s / 1.61 s | 4.51 s | 2.00 s / 1.97 s | 0.000 | 624 KB |
| 4. Fixes 1 to 4 | 92 | 0.91 s / 0.90 s | 3.31 s / 3.30 s | 0.91 s / 0.90 s | 0.001 | 361 KB |
| 5. All five | 100 | 1.23 s / 0.91 s | 1.68 s / 1.66 s | 1.23 s / 0.91 s | 0.001 | 105 KB |

In builds 2 to 5 single runs gave a first paint of either 0.9 s or 1.4 s, so a difference of that size between those
builds is noise.

### 1. A small banner picture, and a smaller one for phones

`banner.jpg` is 1440x900. On the measured phone it fills a box of 721x777 screen pixels, so the sides are never seen.
It became `banner.webp`, and `banner-phone.webp` (the middle square, 800x800) behind `@media (max-width: 736px)`.

### 2. Google Fonts and Font Awesome without `@import`

`main.css` started with two `@import` lines. Font Awesome's CSS got its own `<link>`, and the four Source Sans Pro files
(from Fontsource) went into `assets/fonts/` with `font-display: swap`. The first paint came 0.7 s sooner, but LCP got
**worse** (3.24 s to 3.46 s in the first round), as on other sites: the fonts now download next to the pictures.

### 3. The icon font, with the icons the template uses

Font Awesome 4's font is 75 KB. Cut to the icons in the template's pages with `pyftsubset` it is 2.3 KB.

### 4. Show the page before everything has loaded

The `is-preload` class was deleted from the `<body>` tags, with the lines in `main.js` that take it off after `load`. Until
then the header and the banner's text were transparent, and a solid layer covered the banner picture. LCP didn't move,
because Lighthouse had counted the covered picture as shown all along; the speed index went from
1.73 s to 0.91 s. This removes the opening animation, so on a real site it is the owner's choice.

### 5. The other pictures

The home page's six tiles are below the banner, but their JPEGs (277 KB) downloaded alongside it and held it back. As
WebP the page went to 100. On `landing.html` a script copies the banner's `<img>` to its CSS background, so phones
downloaded two banners and showed one; with the picture in a `style` attribute in the HTML only one is downloaded.

## Caching doesn't change the score

The first audit had caching in first place, with 2.6 s of LCP to win. With a year of caching on every file, 5 runs gave
the same score (84) and the same LCP (4.43 s): Lighthouse always measures a first visit. It is still worth doing for
people who come back, and now it is ranked near the end.

## Checked by hand

In Chrome at 412 and 1350 px wide, the original and the last build next to each other, both pages: once the opening
animation has ended, every element has the same place and size (133 on the home page, 122 on `landing.html`), and the
pictures look the same. On `landing.html` at 412 px the menu opens and closes, and the contact and social icons draw.

## Not fixed

- **`main.css` is not minified** (3 KB) and **caching** (`npx serve` sends no long cache headers).

## What vitalsfix got wrong or missed, fixed in this run

1. Nothing said the banner was too heavy. New check: `lcp-background`.
2. Caching was ranked first.
3. `npx serve` sends `/landing.html` on to `/landing`. That made vitalsfix call the server slow, ranked 5th with 0 ms to
   win, and list the page itself as a file that waits on another. It is now called a redirect, with the final address.
4. The layer over the banner went unnoticed. `hidden-until-load` lists it now.
