# Example: Hugo theme Stack (Hugo)

A real run of vitalsfix on [CaiJimmy/hugo-theme-stack](https://github.com/CaiJimmy/hugo-theme-stack), a card-style
Hugo blog theme, at commit `47070e3` (release 4.0.4). Its `demo/` folder is a full site: posts with cover images, an
image gallery, Markdown samples, four languages. It was built with Hugo 0.171.1 (`hugo --gc --minify`, the theme used
from the clone instead of as a Go module, Dart Sass from npm's `sass-embedded`) and served with `npx serve`.
Measured on 2026-12-19 with vitalsfix and Lighthouse 13.6.0, phone settings, median of 5 runs, on `127.0.0.1`.

Stack is already fast: the three pages measured scored 97 to 100 as built. It loads Lato from Google Fonts, and
every post's cover image, the largest element on the page, has `loading="lazy"`.

## The audit

```
$ npx vitalsfix audit http://127.0.0.1:8080/p/image-gallery/ --runs 3

vitalsfix http://127.0.0.1:8080/p/image-gallery/ (mobile, Hugo project)
Score 97/100

  First paint          753 ms
  Largest paint (LCP)  2.5 s
  Page weight          157 KB

  LCP element          header.article-header > div.article-image > a > img

6 things to fix, biggest first
  1. The biggest element on screen starts loading too late
       - fetchpriority=high should be applied
       - LCP resources shouldn’t use loading=lazy
  2. Files wait on other files before they start loading
       - https://cdn.jsdelivr.net/npm/photoswipe@5.4.4/dist/photoswipe.css
  3. Scripts and styles block the page from showing (Est savings of 910 ms)
       - https://fonts.googleapis.com/css2?family=Lato:wght@300;400;700&display=swap (from another server: ...) 911 ms lost
  ...
  6. Animations make the browser redraw the page on every frame (1 animated element found)
       - div.container > main.main > aside > div.subsection-list: subsection-left-fade: Custom CSS properties cannot be animated on the compositor: --left-edge-fade-size; ...
```

(Shortened.) Two things vitalsfix said about these pages were wrong, and were fixed first; see the end.

## Three fixes, measured twice

Each fix was made in the demo site (never in the theme) and built into its own folder; the builds were served side
by side. Builds 0 and 1 were measured once in order and once in reverse order, 5 runs each, then builds 1 and 2,
then 2 and 3. Two pages: the image gallery post and the Markdown syntax post. The home page was added from build 1
on.

| Build | Gallery post | Markdown post | Home page |
|---|---|---|---|
| 0. As built | 97 / 97, LCP 2.51 / 2.50 s, CLS 0.010 | 98 / 98, LCP 2.43 / 2.43 s, CLS 0.025 | |
| 1. Cover image not lazy, fetchpriority high | 100 / 100, LCP 1.50 / 1.50 s | 98-99, LCP 2.27 / 2.28 s | 98 / 98, LCP 2.28 / 2.43 s, CLS 0.048 |
| 2. + Lato on the site (Fontsource files) | 100 / 100, LCP 1.51-1.58 s, CLS 0 | 100 / 100, LCP 1.65-1.80 s, CLS 0 | 100 / 100, LCP 1.43 s, CLS 0 |
| 3. + Lato without hinting (Google's files for Android) | 100 / 100, LCP 1.43 / 1.43 s | 100 / 100, LCP 1.65 / 1.65 s | 100 / 100, LCP 1.35 / 1.35 s |

First paint was 0.75 s on the posts and 0.93 s on the home page in every build. Page weight: the gallery post was
161 KB in builds 0 and 1, 179 KB in build 2 and 161 KB in build 3; the Markdown post 100, 118 and 100 KB.

### 1. The cover image: not lazy, high priority

Stack prints each post's cover with `"loading" "lazy"` in `layouts/_partials/article/components/header.html`. The
same partial draws the covers in lists, where lazy is right. A copy of the file in the demo's own
`layouts/_partials/article/components/` (Hugo uses the site's file instead of the theme's) changes one line into two:

```go-html-template
"loading" (cond $IsList "lazy" "eager")
"fetchpriority" (cond $IsList "auto" "high")
```

The gallery post went from 97 to 100 and LCP from 2.5 s to 1.5 s. The Markdown post moved less (2.43 to 2.27 s):
after the fix, 91% of its LCP time on the machine was drawing ("Element render delay"), with the Google Fonts
stylesheet still blocking.

### 2. Lato on the site

Stack links Google Fonts from `layouts/_partials/head/custom-font.html`. The demo's copy of that partial is now a
preload of the regular weight and a `<style>` with three `@font-face` rules (300, 400, 700, the `latin` range, with
`font-display: swap`) for files in `static/fonts/`, first the ones from the `@fontsource/lato` npm package. The
Markdown post and the home page went from 98 to 100, LCP 2.3 s to 1.7 s and 2.3-2.4 s to 1.43 s, and CLS went from 0.010-0.048 to 0
on every page.

The home page's LCP in build 1 depended on the run: 1.5 s in some, 2.4-2.5 s in others (vitalsfix's report has both
in `runs`), so its median was 2.28 s in one round and 2.43 s in the other. From build 2 on, every run gave 1.43 s.

### 3. The same fonts without hinting

The pages got 18 KB heavier in build 2. Fontsource's Lato files are 23 KB each, the ones Google Fonts had sent
Chrome on Android 14 KB, with the same 224 glyphs. fonttools showed why: Fontsource's files carry hinting
(instructions that only Windows uses for small text: the `fpgm`, `prep` and `cvt` tables and code in every glyph),
and Google sends those only to Windows (asked as Chrome on Windows, it sent the 23.6 KB file). With Google's Android
files in `static/fonts/` the pages weighed what they did with Google Fonts, and LCP improved again: gallery 1.58 to
1.43 s, home 1.43 to 1.35 s. fonttools' `--no-hinting` makes files of that size from Fontsource's (13.7 KB for Lato 400),
see [fonts recipe step 9](../recipes/fonts.md).

## Not fixed

- The home page lazy-loads its first post's cover, which is its LCP element (the list keeps `"lazy"` in fix 1).
  Tried on 2026-12-20, and it changed nothing: copies of `home.html`, `article-list/default.html` and the header
  partial that pass the loop's `$index` down and print the first cover with `loading="eager"` and
  `fetchpriority="high"`. Lighthouse's "loading too late" finding went away, but the time moved to drawing. With
  Google Fonts still linked, LCP was 2.37 s and 2.38 s without and with it. With Lato on the site (unhinted
  Fontsource files), it was 1.35 s and 1.20 s without it and 1.35 s with it (two rounds of 5 runs each, the order
  swapped). It was left out.
- The gallery post's images are bigger than shown (49 KB, Lighthouse's estimate), and its lightbox script loads
  `photoswipe.css` from jsDelivr. That stylesheet is added by a script after the page loads, so nothing on screen
  waits on it; the audit now puts it last ("only a lightbox's files") instead of 2nd.
- No file has a cache lifetime: `npx serve` sends none (only an ETag). Set it on the real host
  ([caching recipe](../recipes/caching.md)).

## What vitalsfix got wrong here, and now gets right

- **The edge fade was called an animation that redraws every frame.** Stack fades the edges of its sideways list of
  categories with a scroll-driven animation (`animation-timeline: scroll(self inline)`): it only moves while that
  list scrolls. The audit now reads the CSS, marks such rows "scroll-driven" and puts the finding last.
- **A 1.6 KB script was ranked first on the post page.** The "chain" was `/ts/gallery.js`, imported by an inline
  module script: one file the page links itself, which nothing else waits on, and Lighthouse gave it no LCP
  savings. It came above the Google Fonts stylesheet; it now goes last with "only a script the page links itself".
- **New check `font-hinting`.** vitalsfix reads each WOFF2 font on the site and says how much its hinting costs. On
  build 2 it said "about 18 KB" (9.2 KB for Lato 400, 8.6 KB for Lato 700); the measured difference between builds 2
  and 3 was 18,498 bytes. Google Fonts' files and fonts without hinting give no finding.
