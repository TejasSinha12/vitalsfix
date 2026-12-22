# Example: HTML5 UP Dimension (plain HTML, jQuery)

A real run of vitalsfix on Dimension, a free one-page template from [HTML5 UP](https://html5up.net), in the copy that
[cloudacademy/static-website-example](https://github.com/cloudacademy/static-website-example) uses, at commit
`00b7876` (an older version of the template, with Font Awesome 4). There is no build: the folder was served with
`npx serve`. Measured on 2026-12-22 with vitalsfix and Lighthouse, phone settings, on `127.0.0.1`.

**Score 81-84 to 100, LCP 2.9-3.2 s to 0.9 s, CLS 0.18-0.19 to 0.002, 246 KB to 163 KB.** One visible change: the
opening animation is gone.

## The audit

```
$ npx vitalsfix audit http://127.0.0.1:4401/

9 things to fix, biggest first
  1. Scripts and styles block the page from showing (Est savings of 1,100 ms)
       - https://fonts.googleapis.com/css?family=Source+Sans+Pro:300italic,600italic,300,600 (from another server: ...) 1.0 s lost
  2. Text jumps when the web fonts arrive, because the fallback font has other sizes
  3. Files wait on other files before they start loading
       - http://127.0.0.1:4401/assets/css/main.css
       - https://fonts.googleapis.com/css?family=... (found through @import in main.css: link it in the HTML so it starts right away)
  4. The page stays hidden until everything on it has loaded (the largest element is hidden too)
       - #header > * is hidden while the page has the class "is-loading", which a script removes after the load event
  ...
  7. Icon fonts with thousands of icons are downloaded for the few this page shows (1 icon font, 70 KB)
```

(Shortened.) The `@import` note and number 4 are new from this run; see the end.

## Five fixes, measured twice

Each fix is on top of the one before. Every build was measured with 5 runs, once in order and once in reverse order.
The two numbers are the medians of the two rounds.

| Build | Score | First paint | LCP | Speed index | CLS | Weight |
|---|---|---|---|---|---|---|
| 0. As downloaded | 81 / 84 | 1.76 / 1.65 s | 3.2 / 2.9 s | 4.3 / 4.0 s | 0.193 / 0.181 | 246 KB |
| 1. + not hidden while loading | 70 / 71 | 1.68 / 1.64 s | 3.0 / 2.9 s | 1.7 / 1.6 s | 0.766 / 0.766 | 246 KB |
| 2. + no `@import`, fonts on the site | 76 / 76 | 1.40 / 0.90 s | 1.4 / 0.9 s | 1.4 / 0.9 s | 0.824 / 0.824 | 246 KB |
| 3. + icon font cut to the used icons | 76 / 76 | 1.38 / 1.27 s | 1.4 / 1.3 s | 1.4 / 1.3 s | 0.745 / 0.824 | 177 KB |
| 4. + articles hidden in the HTML | 97 / 97 | 0.91 / 0.90 s | 0.9 / 0.9 s | 0.9 / 0.9 s | 0.105 / 0.105 | 163 KB |
| 5. + sized fallback font | 100 / 100 | 0.91 / 0.90 s | 0.9 / 0.9 s | 0.9 / 0.9 s | 0.002 / 0.002 | 163 KB |

In builds 2 to 5 single runs gave a first paint of either 0.9 s or 1.3-1.4 s, so a difference of that size between
those builds is noise. The icon font (fix 3) shows only in the weight.

**After fix 1 alone the score went down, by 11 to 13 points.** Compared one fix at a time, `vitalsfix compare` would
have said to undo it. It didn't cause the jump, it uncovered it: hidden elements that move don't count as layout shift.

### 1. Show the page before everything has loaded

`main.js` puts `is-loading` on `<body>`, the CSS makes everything in the header transparent and its box 0 high, and
100 ms after the `load` event the class goes and the header opens. Until then a visitor sees the background and thin
lines. The lines that add and remove the class were deleted. This removes the template's opening animation, so on a
real site it is the owner's choice.

### 2. Google Fonts and Font Awesome without `@import`

`main.css` started with two `@import` lines, so both files waited for `main.css`, and Google's also for a new
connection. Font Awesome's CSS got its own `<link>`, and the four Source Sans Pro files (300 and 600, normal and
italic, from Fontsource) went into `assets/fonts/` with `font-display: swap`.

### 3. The icon font, with 8 icons

Font Awesome 4's font is 70 KB. The page and its CSS use 8 icons; cut to those with `pyftsubset` it is 1.6 KB.

### 4. The articles hidden in the HTML, not by a script

`main.js` calls `$main.hide()` on the articles below the header. Until it runs they take part in the layout, and
hiding them moved the header 102 px down, after it had been drawn. `<div id="main" style="display: none">` starts the
page the way the script leaves it, and `noscript.css` shows it again for visitors without JavaScript. As a bonus the
italic font is no longer downloaded before an article is opened.

### 5. A fallback font with the same sizes

What was left (0.105) was text changing from Arial to Source Sans Pro. Two `@font-face` rules on local Arial with
`size-adjust` and `ascent-override` took it to 0.002.

## Checked by hand

In Chrome at 412 and 1350 px wide, before and after: the header is in the same place once the animation has ended,
an article opens at the same place and size and closes again, all icons draw, and with JavaScript off the articles
still show.

## Not fixed

- **Images** (17 KB too much, all inside closed articles) and **caching** (`npx serve` sends no long cache headers).

## What vitalsfix got wrong or missed, fixed in this run

1. Nothing said that the page was hidden until it had loaded; the largest element only had "drawing 100%". New check:
   `hidden-until-load`.
2. In build 2 Lighthouse named no cause for the biggest layout shift, 0.74. When a page jumps, vitalsfix now loads it
   once more on slow 4G and says what a script changed right before: "header#header moved 102 px down (CLS 0.74) right
   after a script hid div#main".
3. The CSS behind `@import` was never read, so the font checks saw no `@font-face` at all. It is followed now, and a
   request chain says which step was found through it.
4. Five runs of build 3 gave CLS 0.105 to 0.824 and nothing warned about it. The audit and `compare` now do.

Still open: in the page as downloaded, the script runs at almost the same moment as the first paint, and the extra
load doesn't always see the shift. The audit then still says fonts are the cause.
