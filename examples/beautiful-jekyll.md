# Example: beautiful-jekyll

A real run of vitalsfix on [daattali/beautiful-jekyll](https://github.com/daattali/beautiful-jekyll) (commit
`7286eb8`, theme version 6.0.1), one of the most used Jekyll themes for GitHub Pages blogs. Built with Jekyll 4.4.1
on Ruby 4.0 (`JEKYLL_ENV=production bundle exec jekyll build`; Ruby 3.4+ needs `bigdecimal`, `csv`, `logger` and
`base64` added to the Gemfile) and served from `_site/` with `npx serve`. Measured on 2026-12-13 with vitalsfix and
Lighthouse 13.6.0, phone settings, 5 runs per page.

The theme loads Bootstrap, Font Awesome, jQuery and two Google Fonts stylesheets from CDNs, so every run also
downloads files from the internet and the numbers move more than on a fully local site. Each version below was
built side by side and measured right after the others.

The home page went from **82 to 94**, its **LCP from 4.7 s to 2.8 s**, and its download from **913 KB to 524 KB**,
with one kind of change: images. Two more changes were measured and not kept, one of them because it made the page
jump.

## Before

```
$ npx vitalsfix audit http://localhost:3000 --pages pages.txt --runs 5 --out .vitalsfix/before

  Page                        Score      LCP     CLS      TBT    Weight  Problems
  home                           82    4.7 s   0.054     0 ms    913 KB  7
  2020-02-28-sample-markdown     85    4.1 s   0.004     0 ms    748 KB  8
  aboutme                        93    3.0 s   0.004     0 ms    486 KB  7

On several pages, so probably in the shared layout (one fix covers them all)
  - Scripts and styles block the page from showing (3 of 3 pages)  fix: vitalsfix recipe render-blocking
  - Files are not cached, so every visit downloads them again (3 of 3 pages)  fix: vitalsfix recipe caching
  - Images are bigger than they need to be (3 of 3 pages)  fix: vitalsfix recipe images
  - Files wait on other files before they start loading (3 of 3 pages)  fix: vitalsfix recipe request-chains
  - Most of the CSS sent is never used (3 of 3 pages)  fix: vitalsfix recipe unused-code
  - Images have no width and height, so the page jumps when they load (3 of 3 pages)  fix: vitalsfix recipe layout-shift
  - Text stays invisible while web fonts load (3 of 3 pages)  fix: vitalsfix recipe fonts
```

`pages.txt` lists `/`, `/2020-02-28-sample-markdown/` and `/aboutme/`. The home page's 5 runs gave an LCP anywhere
from 4.7 s to 5.7 s. Measured a few minutes earlier, the same build gave 80 / 82 / 93.

## Fix 1: smaller images with their sizes (kept)

The biggest file on the home page was `assets/img/thumb.png`, a post thumbnail: a 424 px PNG of 396 KB, shown in a
192 px box (`.post-image` is 12rem). The navbar avatar was a 512 px PNG (19 KB) shown at 50 to 100 px. Jekyll copies
images as they are, so they were converted by hand at twice their largest shown size:

```
cwebp -q 80 -resize 384 0 assets/img/thumb.png -o assets/img/thumb.webp          # 396 KB -> 15 KB
cwebp -q 80 -resize 200 0 assets/img/avatar-icon.png -o assets/img/avatar-icon.webp  # 19 KB -> 2 KB
```

The paths changed in the post's front matter (`thumbnail-img`) and `_config.yml` (`avatar`). Both `<img>` tags got
`width` and `height` (`_layouts/home.html`, `_includes/nav.html`). The avatar's CSS sets only `width: 100%`, so it
also needed `height: auto`, or the 200 px height attribute stretches it.

| Page | Score | LCP | CLS | Weight |
|---|---|---|---|---|
| home | 82 -> **94** | 4.7 s -> **2.8 s** | 0.054 -> **0** | 913 KB -> **524 KB** |
| post | 85 -> 86 | 4.1 s -> 4.0 s | 0.004 -> 0.004 | 748 KB -> 732 KB |
| about | 93 -> 93 | 3.0 s -> 3.0 s | 0.004 -> 0.004 | 486 KB -> 469 KB |

The home page's LCP also became steady: 2.8 s to 3.0 s over 5 runs, instead of 4.7 s to 5.7 s. The post page loads
two of its images from beautifuljekyll.com, which a local change can't touch.

## Tried: `defer` on the search script and `preconnect` to Google Fonts (not kept)

The search include loads `simple-jekyll-search@latest` from unpkg with a plain `<script>` inside the nav, so it
blocks everything after it, and `@latest` costs a redirect. Pinned to `@1.10.0`, given `defer`, with its setup moved
into a `DOMContentLoaded` listener, plus `preconnect` links to `fonts.googleapis.com` and `fonts.gstatic.com`. Against
fix 1 alone: home 94 -> 92 (LCP 2.8 s -> 3.1 s), post 86 -> 86 (4.0 s -> 4.0 s), about 93 -> 95 (3.0 s -> 2.8 s). No
page clearly better, so not kept. The CDN stylesheets (Bootstrap and Font Awesome, 1.2 to 1.3 s of blocking each)
are the bigger problem, and moving them is a bigger change than this example makes.

## Tried: `&display=swap` on the Google Fonts links (not kept: the page jumps)

The fonts recipe's first step is `font-display: swap`, and vitalsfix listed "Text stays invisible while web fonts
load" on every page. Adding `&display=swap` to both Google Fonts links (on top of the step above) did make the
largest paint a little sooner, but the text is drawn again when Lora and Open Sans arrive, and the page jumps.
Measured twice, back to back with the same build without it:

| Page | Without swap | With swap |
|---|---|---|
| home | 92, LCP 3.1 s, CLS 0.054 | 94, LCP 2.8 s, CLS 0.067 |
| post | 86, LCP 4.0 s, CLS **0.004** | 85, LCP 3.7 s, CLS **0.117** |
| about | 95, LCP 2.8 s, CLS 0.004 | 95, LCP 2.7 s, CLS 0.050 |

The post page's CLS went over the 0.1 limit (vitalsfix then lists `cls-culprits-insight`: the heading and the first
paragraph). Not kept. The fonts recipe now says to check CLS after adding swap.

## After

Kept: fix 1 only.

| Page | Score | LCP | CLS | Weight |
|---|---|---|---|---|
| home | 82 -> 94 | 4.7 s -> 2.8 s | 0.054 -> 0 | 913 KB -> 524 KB |
| post | 85 -> 86 | 4.1 s -> 4.0 s | 0.004 -> 0.004 | 748 KB -> 732 KB |
| about | 93 -> 93 | 3.0 s -> 3.0 s | 0.004 -> 0.004 | 486 KB -> 469 KB |

## What vitalsfix learned from this site

- Jekyll is detected (`_config.yml` with a Gemfile, Jekyll's folders or a theme), `init` prints
  `JEKYLL_ENV=production bundle exec jekyll build && npx serve _site`, and recipes show Jekyll fixes.
- `jekyll serve` sends every file uncompressed and with `Cache-Control: no-store`, from Ruby's WEBrick. vitalsfix
  now says so when it measures one, with or without `--livereload`.
- `font-display: swap` is not free: check CLS after adding it.
