# Example: Start Bootstrap Grayscale (plain HTML + Bootstrap)

A real run of vitalsfix on [StartBootstrap/startbootstrap-grayscale](https://github.com/StartBootstrap/startbootstrap-grayscale),
a one-page Bootstrap 5 theme, at commit `d974402` (Bootstrap 5.2.3). The repo ships its built page in `dist/`, which was
served as it is with `npx serve`. Measured on 2026-12-24 with vitalsfix and Lighthouse 13.6.0, phone settings, median of
5 runs, on `127.0.0.1`.

The page is mostly photos: 218 KB behind the first screen, and 873 KB further down, 523 KB of it a CSS background near
the end of the page.

## The audit

```
$ npx vitalsfix audit http://127.0.0.1:5300/ --runs 5

Score 64/100

  First paint          4.6 s
  Largest paint (LCP)  8.9 s
  Page weight          1.7 MB

  LCP element          body#page-top > header.masthead
```

It listed Font Awesome's 520 KB script and Google Fonts blocking the page, the photo behind the first screen (1900x1188
in a box of 721x1180 screen pixels) and pictures that are too big. It said nothing about when the pictures further down
are downloaded, and neither did Lighthouse, which dropped that check in version 13. vitalsfix now has its own:

```
Pictures below the first screen are downloaded before anyone scrolls to them (4 pictures, 873 KB)
  - bg-signup.jpg (2176 px below the first screen, a CSS background of section#signup: loading="lazy" needs an <img>) 523 KB
  - ipad.png (288 px below the first screen: add loading="lazy") 231 KB
  - demo-image-02.jpg (1540 px below the first screen: add loading="lazy") 103 KB
```

(Addresses shortened.)

## Three fixes, measured twice

Each fix was made on top of the one before, and each build was measured twice, 5 runs each: the first two in one pair of
rounds, the last two in another, and in reverse order the second time.

| Build | Score | First paint | LCP | Page weight |
|---|---|---|---|---|
| As shipped | 64 / 64 | 4.6 s / 4.5 s | 8.9 s / 8.8 s | 1.7 MB |
| 1. Pictures below the first screen load late | 64 / 64 | 4.5 s / 4.5 s | 8.0 s / 7.9 s | 1.7 MB |
| 2. + WebP at the size each one is shown | 72 / 71 | 4.5 s / 4.5 s | 4.7 s / 4.8 s | 743 KB |
| 3. + icons as SVG, fonts on the site | 100 / 100 | 1.05 s / 1.05 s | 1.88 s / 1.80 s | 182 KB |

### 1. Pictures below the first screen load late

The `<img>` tags got `loading="lazy"`, `width` and `height`. The photo behind the sign-up form was a CSS background, where
`loading="lazy"` does nothing, so it became an `<img loading="lazy">` that fills the section (`object-fit: cover`), with
the dark gradient in a `::before` over it.

Chrome gave the four `<img>` files "Medium" priority, although none is on the first screen, so they shared the connection
with the photo that is. Lazy ones get "Low". One of the five runs of the shipped page in the second round had LCP 7.5 s,
the others about 8.8 s.

**Page weight didn't move**, which looks like a fix that failed. Lighthouse's Chrome downloads lazy pictures up to 3,000 px
below the screen; Chrome on a 4G connection starts at 1,250 px. In an ordinary load of the same build in Chrome, the 523 KB
photo wasn't downloaded. `audit` and `compare` now say how much of the weight that is.

On the last build, loading the same pictures at once again took LCP from 1.8-1.9 s to 2.1 s in both rounds (score 99),
though the first paint came 0.15 s sooner (0.90 s).

The sizes matter too. With `loading="lazy"` but no `width` and `height`, `demo-image-02.jpg` was still downloaded in
Chrome: the pictures above it are 0 px high until they arrive, so it starts out closer to the screen. With sizes it wasn't.

### 2. WebP, at the size each picture is shown

The first photo went from 218 KB to 13 KB for phones (the middle part, 721 px wide) and 52 KB for wide screens. The others
became WebP with a smaller file for phones in `srcset`.

The first try made the page look different. `ipad.png` had no `width` in the HTML, so an 800 px file in its place was
drawn 800 px wide on a desktop. No speed number shows that, so vitalsfix has a new command for it:

```
$ npx vitalsfix look .vitalsfix/look.json http://127.0.0.1:5309/

Phone: every text and picture has the same place and size
Desktop: looks different, the page is 69 px shorter
  other size, from the top down: #about 1335x669 -> 1335x600, image ipad 1044x295 -> 800x226
  moved: #projects 69 px up, image bg-masthead 69 px up, "Shoreline" 68 px up and 20 more
```

The old size in `width` and `height`, with the big file in `srcset`, fixed it.

### 3. Icons as SVG in the HTML, fonts on the site

The same as on [Agency](startbootstrap-agency.md): the page shows 8 icons, and Font Awesome's script holds about 2,000.
Google's two stylesheets were replaced by two font files on the site; Nunito's 14 styles are one variable font, and its
italic was only downloaded because the icons were `<i>` tags.

## Tried on the last build, and not kept

Each one alone, measured twice, 5 runs each. The last build itself gave 1.88 s and 1.80 s.

| Change | LCP |
|---|---|
| A preload for the first photo (`fetchpriority="high"`, one per screen size) | 1.88 s / 1.88 s |
| The form script linked at its final address instead of through a redirect | 1.88 s / 1.80 s |
| `styles.css` minified (33 → 30 KB as sent) | 1.81 s / 1.88 s |

None of them made a difference that can be told from noise. The audit had the first two at the top of its list for this
build.

## Checked by hand

`vitalsfix look` finds no difference between the original and the last build. Compared in Chrome element by element (101 of
them, and the 8 icons), every one has the same place and size at 1350 px; at 412 px one picture is 1 px taller, because its
smaller file has a slightly different ratio. Every picture loads, and full-page screenshots look alike.

## What vitalsfix got wrong or missed, fixed in this run

1. Nothing said that pictures far down the page were downloaded at once. New check: `offscreen-images`.
2. Page weight stayed the same after they were made lazy, with no word on why.
3. 6 KB of spaces in the CSS stood level with 622 KB of pictures that are too big.
4. A preload for a CSS background, and a redirect in front of a script nothing waits for, were ranked first.
5. Nothing noticed the picture that was drawn smaller. New command: `look`.

## Not fixed

- **Unused CSS** (30 KB of the 33 KB in `styles.css`) and **caching** (`npx serve` sends no long cache headers).
