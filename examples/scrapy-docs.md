# Example: Scrapy's docs (Sphinx, Read the Docs theme)

A real run of vitalsfix on the documentation of [Scrapy](https://github.com/scrapy/scrapy), a Python web crawler, commit
`7fe6b3c`: Sphinx 9.2.0 with the Read the Docs theme (`sphinx_rtd_theme` 3.1.1), which many Python projects use. Built with
`sphinx-build` and served with `npx serve`. Measured on 2026-12-27 with vitalsfix and Lighthouse, phone settings, on `127.0.0.1`.

**Home page: score 82 to 98, LCP 4.7 s to 1.8 s, 601 KB to 187 KB. The long Selectors page: 75 to 97-98, LCP 7.1 s to 2.0 s,
997 KB to 269 KB.** One word in the CSS did almost all of the first part: `font-display: swap`.

## The audit

```
$ npx vitalsfix audit http://127.0.0.1:5420/

8 things to fix, biggest first
  1. Text stays invisible while web fonts load (3 fonts, 426 KB to wait for)
       - lato-bold.woff2 (Lato, font-display: block) 181 KB
       - lato-normal.woff2 (Lato, font-display: block) 179 KB
       - Roboto-Slab-Bold.woff2 (Roboto Slab, font-display: block) 66 KB
  2. Fonts are sent with every language's characters, for a page that uses a few (3 fonts, 426 KB)
       - lato-bold.woff2 (2,163 characters, this page uses 66) 181 KB
  3. Scripts and styles block the page from showing (Est savings of 1,210 ms)
  4. Files wait on other files before they start loading
  5. Most of the CSS sent is never used (Est savings of 20 KiB)
  6. Icon fonts with thousands of icons are downloaded for the few this page shows (1 icon font, 76 KB)
```

(Shortened.) The first two are new checks, written because of this site: before them, the audit started at number 3 and said nothing
about what made the page slow.

## What was measured

Each build adds one change to the one above it. 3 runs each, twice, the second time in reverse order; where the medians of the two
rounds differ, both are shown.

| Build | Home: score | LCP | Weight | Selectors: score | LCP | Weight |
|---|---|---|---|---|---|---|
| 0. As published | 82 | 4.66 s | 601 KB | 75 | 7.06 s | 997 KB |
| 1. `font-display: swap` | 98 | 1.84 s | 601 KB | 98 | 2.01 s | 997 KB |
| 2. 1 + fonts cut to Latin characters | 98 | 1.84 s | 260 KB | 97 / 98 | 2.03 s / 2.01 s | 342 KB |
| 3. 2 + icon font cut to 13 icons | 98 | 1.84 s | 187 KB | 98 | 2.01 s | 269 KB |
| 4. 3 + scripts moved to the end of the page | 98 | 1.81 s / 1.84 s | 187 KB | 98 | 1.96 s / 1.98 s | 269 KB |
| 5. 4 + CSS in the HTML | 99 | 1.66 s | 184 KB | 98 | 1.82 s / 1.81 s | 265 KB |
| **3 again, as Sphinx builds it** | 98 | 1.84 s / 1.82 s | 187 KB | 97 / 98 | 2.04 s / 1.98 s | 269 KB |

First paint was 1.8 s on the home page and 2.0 s on Selectors up to build 4: from build 1 on, the largest text shows with the first
paint. CLS was between 0 and 0.035 in every build, as published too.

### 1. `font-display: swap`

The theme's CSS says `font-display: block`, so the text stays invisible until Lato has arrived. On a phone's connection that is
179 KB for the home page's first paragraph. With `swap` it is drawn at once in the reader's own font, and again when Lato is there.

### 2 and 3. Smaller fonts

The theme sends Lato with 2,163 characters (Cyrillic, Greek, Vietnamese...), 181 to 191 KB for each of four files. With the Latin
characters only (hinting kept in this run) they are 31 to 33 KB, and Roboto Slab went from 66 to 21 KB. The icon font went from 75 to 2 KB. After `swap` this no longer
changes LCP, but it is 414 KB less on the home page and 728 KB less on Selectors, and the right font arrives sooner.

One icon was nearly lost: Sphinx writes the link sign next to each heading (U+F0C1) straight into the HTML. A search for icon class
names doesn't find it.

### 4 and 5. Not kept

Moving the scripts won at most 50 ms. The CSS in the HTML won 0.15 to 0.2 s of first paint, but adds 35 KB (gzip) to every page
of a site where people read many pages, and both need an extension that rewrites the built HTML. Preloading the two Lato files (on top of
build 3, one round) changed nothing: 1.83 s and 2.03 s.

## The change

No theme file was edited. The cut fonts have the theme's file names and are in `docs/_static/css/fonts/`; Sphinx copies them over the
theme's. Six rules like this one were added to `docs/_static/custom.css`, which the site already had:

```css
@font-face { font-family: "Lato"; font-weight: 400; font-style: normal; font-display: swap; src: url(css/fonts/lato-normal.woff2) format("woff2"); }
```

`vitalsfix recipe fonts` has the commands.

## Checked

`vitalsfix look` compared both pages on a phone and a desktop: all texts and pictures (2,007 on Selectors) have the same place, size and
color as in the published ones. The icons were also checked by eye.

## Another Sphinx theme

The [Python Packaging guide](https://github.com/pypa/packaging.python.org) (commit `df6a126`) uses Furo, which has no web fonts. Its home page
and a long guide were at 100 with nothing changed.

## What vitalsfix got wrong or missed, fixed in this run

1. It said nothing about `font-display: block`: Lighthouse measures the wait on this machine, where a font takes milliseconds.
2. It said nothing about fonts with thousands of characters too many.
3. It didn't know Sphinx: no build command, no fixes, no warning on `sphinx-autobuild`.
4. With the fonts fixed, it ranked "a stylesheet, then its font" 2nd. Nothing waits for that font any more; it is last now.
5. The Packaging guide opened with a `/` too many at the end lost all its CSS and still got 100. The audit now says when a page's
   files are missing.
