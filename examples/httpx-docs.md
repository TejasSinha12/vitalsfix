# Example: HTTPX's docs (MkDocs, Material theme)

A real run of vitalsfix on the documentation of [HTTPX](https://github.com/encode/httpx), a Python HTTP client, commit
`e347fb5`: MkDocs 1.6.1 with Material for MkDocs 9.6.18, the versions the project pins. Built with `mkdocs build` and
served with `npx serve`. Measured on 2026-12-26 with vitalsfix and Lighthouse, phone settings, on `127.0.0.1`.

**Home page: score 75 to 99, first paint 1.5 s to 0.8 s, LCP 8.4 s to 2.0 s, 1.6 MB to 258 KB.** The pictures alone took it to
97. The rest includes one visible change, system fonts instead of Roboto, which is the site owner's choice.

## The audit

```
$ npx vitalsfix audit http://127.0.0.1:5400/ --runs 5

  LCP element          div.md-content > article.md-content__inner > p > img

11 things to fix, biggest first
  1. Images are bigger than they need to be (Est savings of 1,110 KiB)
       - (butterfly.png) 628 KB wasted
       - (httpx-help.png) 323 KB wasted
       - (httpx-request.png) 159 KB wasted
  2. Pictures below the first screen are downloaded before anyone scrolls to them (2 pictures, 557 KB)
  3. The biggest element on screen starts loading too late
  4. Files wait on other files before they start loading
       - assets/javascripts/bundle.92b07e13.min.js
       - https://api.github.com/repos/encode/httpx/releases/latest (data a script fetches from another server ...)
  5. Scripts and styles block the page from showing (Est savings of 820 ms)
       - https://fonts.googleapis.com/css?family=Roboto... 879 ms lost
       - assets/stylesheets/main.7e37652d.min.css 456 ms lost
```

(Shortened.) The home page is the project's README, so its logo comes from `raw.githubusercontent.com`: a 1038x675 PNG of
668 KB, shown 350 px wide.

## What was measured

Every build was measured with 5 runs, twice, the second time in reverse order. Where the medians of the two rounds
differ, both are shown.

| Build | Score | First paint | LCP | CLS | Weight |
|---|---|---|---|---|---|
| 0. As published | 75 | 1.49 s / 1.48 s | 8.43 s / 8.61 s | 0.002 | 1.58 MB |
| 0b. Only the logo copied to the site, same file | 75 | 1.48 s / 1.57 s | 8.33 s | 0.002 | 1.57 MB |
| 1. Smaller pictures | 97 / 98 | 1.48 s / 1.56 s | 2.46 s / 2.39 s | 0.002 | 411 KB / 409 KB |
| 2a. 1 + `privacy` plugin | 92 / 93 | 1.21 s / 1.41 s | 3.27 s / 3.22 s | 0.000 | 413 KB |
| 3. 2a + no request for the stars | 92 | 1.21 s / 1.23 s | 3.28 s / 3.32 s | 0.000 | 411 KB |
| 4. 3 + CSS in the HTML | 93 / 94 | 0.82 s / 0.79 s | 3.16 s / 3.14 s | 0.000 | 409 KB |
| 2b. 1 + `font: false` | 99 | 1.06 s / 1.05 s | 2.10 s / 2.05 s | 0.004 | 262 KB |
| 5. 2b + no request for the stars, CSS in the HTML | 99 | 0.83 s / 0.78 s | 2.02 s / 1.98 s | 0.004 | 258 KB |

### 1. The pictures: 75 to 97

The logo and both screenshots became WebP with `cwebp`: the logo 700 px wide (41 KB), the screenshots 800 px for phones
and 1400 px for bigger screens, with `srcset`, their size and `loading="lazy"`. The logo is loaded from the site, with
`fetchpriority="high"`. The sponsor's picture in the menu, which phones download with the menu closed, went from 113 KB to
13 KB.

Copying the logo to the site without making it smaller (build 0b) changed almost nothing: the size was the problem, not the
server.

### 2. Google Fonts: two ways

The theme links Roboto and Roboto Mono from Google with a stylesheet that blocks the page.

- **2a, the built-in `privacy` plugin**, copies them to the site when it is built. The page looks the same and nothing is
  asked from Google. The first paint came sooner, but **LCP went up by 0.8 s and the score down from 97 to 92**. The page
  uses four font files (155 KB: Roboto and Roboto Mono, upright and italic), and from the same server they share the
  connection with the logo.
- **2b, `font: false`**, uses the reader's system fonts: 150 KB less, and a lower LCP than any build with Roboto. The text looks different.

### 3. No request for the repository's stars: no difference

On every visit Material asks GitHub's API for the stars and the latest version. Without it the numbers stayed the same.

### 4 and 5. The stylesheets in the HTML

A small MkDocs hook (in `vitalsfix recipe render-blocking`) puts the CSS files in each page. The first paint went to 0.8 s, with
the fonts on the site (4) and with system fonts (5). The home page's HTML grew from 7 KB to 32 and 30 KB (gzip).

## A page of text

The QuickStart page has no pictures in its text. 3 runs each, one round:

| Build | Score | First paint | LCP | CLS | Weight |
|---|---|---|---|---|---|
| 0. As published | 93 | 1.59 s | 3.15 s | 0.000 | 302 KB |
| 1. Smaller pictures | 96 | 1.60 s | 2.70 s | 0.000 | 202 KB |
| 2b. 1 + `font: false` | 100 | 1.39 s | 1.39 s | 0.000 | 130 KB |
| 5. All | 100 | 1.08 s | 1.08 s | 0.000 | 126 KB |

## Checked

`vitalsfix look` compared the home page on a phone and a desktop: with the smaller pictures (1), and with the `privacy` plugin
(2a), all 182 texts and pictures have the same place, size and color as in the published one. With system fonts (5) most
text is a few pixels wider or narrower and the page is 51 px taller on a phone. The smaller pictures were also checked by
eye on a phone screen: the logo and the text in the screenshots are sharp.

## Not fixed

- **Unused CSS and older JavaScript** in the theme's own files (17 KB and 10 KB): they come with Material.
- **Caching:** GitHub Pages, where this site lives, sends every file with 10 minutes and has no setting for it.

## What vitalsfix got wrong or missed, fixed in this run

1. It didn't know MkDocs: no build command, no fixes for it, and no warning on `mkdocs serve`, which sends every file
   uncompressed. It does now, and Zensical too.
2. It didn't say that the logo was on another server.
3. It ranked the request for the repository's stars 4th, and 2nd once the pictures were fixed. It is now ranked last.
4. Once the pictures were fixed, it put 22 to 50 ms of forced layouts first. They are now ranked by the time they take.
