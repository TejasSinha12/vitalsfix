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
jump. A second day (below) copied the CDN stylesheets and fonts to the site: **first paint from 1.8 s to 1.35 s on
every page**, the post's **LCP from 5.5 s to 4.7 s**, and **CLS down to 0.002-0.004**. A third day cut Font
Awesome down to the 14 icons the site shows: the home page went from **85 to 96**, its **LCP from 4.4 s to 2.7 s**,
and every page **about 285 KB lighter**.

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

## Day two: the CDN stylesheets and the fonts (2026-12-14)

Same commit, same setup (Jekyll 4.4.1, `npx serve`, 5 runs per page), starting from the build with fix 1. Four
builds were served side by side and measured twice: once in the order below, once in reverse. The tables give the
first round; the second agreed within 0.2 s on every number shown, except where noted.

First, a correction. Measured again today, the fix 1 build's home page gave **83 and LCP 4.5 s** in both rounds, not
94 and 2.8 s. Its 5 runs went from 2.8 s to 4.5 s: the largest element switches between the subheading (drawn early)
and the first post's text in Lora (drawn when the font arrives). The 2.8 s above was a set of runs where the
subheading won. The about page did the same (3.1 s in one round, 4.0 s in the other).

### Fix 2: Bootstrap and Font Awesome from the site (kept)

The audit listed Bootstrap 4.4.1 (stackpath.bootstrapcdn.com) and Font Awesome 6.5.2 (cdnjs.cloudflare.com) as
blocking the page for 1.2-1.3 s each, and now marks both "from another server". The same files came from npm
(`npm pack bootstrap@4.4.1 @fortawesome/fontawesome-free@6.5.2`); Bootstrap's file has the exact `integrity` hash the
theme used for the CDN. They went into `assets/vendor/` (Font Awesome's `css/` and `webfonts/` folders side by side)
and moved from `common-ext-css` to `common-css` in `_layouts/base.html`.

| Page | First paint | LCP | Score |
|---|---|---|---|
| home | 1.8 s -> **1.5 s** | 4.5 s -> 4.5 s | 83 -> 84 |
| post | 1.76 s -> **1.62 s** | 5.5 s -> 5.6 s | 79 -> 79 |
| about | 1.78 s -> **1.5 s** | 3.1 s -> 4.1 s | 93 -> 87 |

First paint moved on every page, in both rounds. LCP didn't: it waits for the Lora text, and Lora still came from
Google Fonts with no `font-display`, so the text stayed invisible until the font arrived. (The about page's 3.1 s
was its early-subheading case; the other round gave 4.0 s before and 4.1 s after.) A CDN also tells browsers to
cache these files for a year; `npx serve` doesn't, so the `caching` check now lists them. Set a long cache time for
`assets/vendor/` on the real host.

### Tried: Lora and Open Sans from the site with `font-display: swap` (not kept: the page jumps)

The two Google Fonts links were replaced by `assets/css/fonts.css`, linked first: one `@font-face` per weight the
theme uses (Lora 400/700 and their italics, Open Sans 300-800 and their italics, 14 rules), each with
`font-display: swap` and the Latin WOFF2 file from the Fontsource packages (296 KB on disk; each page loads only the
ones it uses).

| Page | First paint | LCP | CLS |
|---|---|---|---|
| home | 1.5 s -> 1.36 s | 4.5 s -> 4.2 s | 0.046 -> **0.099** |
| post | 1.62 s -> 1.35 s | 5.6 s -> 5.0 s | 0.004 -> **0.116** |
| about | 1.5 s -> 1.35 s | 4.1 s -> 4.1 s | 0.004 -> **0.066** |

Faster, but the text is drawn in Times New Roman and Arial first, and moves when Lora and Open Sans replace them. The
audit's layout-shift finding now says why: every cause Chrome gave was "Web font" (the Lora files), so it points to
the `fonts` recipe instead of `layout-shift`.

### Fix 3: the same, with fallbacks sized like the fonts (kept)

Capsize (`@capsizecss/core` and `@capsizecss/metrics`) printed two `@font-face` rules: "Lora Fallback" (local Times
New Roman with `size-adjust: 115.2%`, `ascent-override: 87.3264%`, `descent-override: 23.7847%`,
`line-gap-override: 0%`) and "Open Sans Fallback" (local Arial, 105.1479% / 101.6519% / 27.8625% / 0%). They went at
the end of `fonts.css`, and each name right after its font in the theme's variables:
`--body-font: 'Lora', 'Lora Fallback', 'Times New Roman', serif` and the same for `--header-font`.

| Page | First paint | LCP | CLS | Score |
|---|---|---|---|---|
| home | 1.5 s -> **1.35 s** | 4.5 s -> 4.2 s | 0.046 -> **0.004** | 84 -> 86 |
| post | 1.62 s -> **1.35 s** | 5.6 s -> **4.7 s** | 0.004 -> **0.002** | 79 -> **83** |
| about | 1.5 s -> **1.35 s** | 4.1 s -> 4.1 s | 0.004 -> 0.003 | 87 -> 87 |

In the second round the home page's LCP was 4.4 s with or without the fallbacks. Screenshots of the post page before
and after look the same once the fonts have loaded, and `document.fonts` shows Lora, Open Sans and both Font Awesome
fonts loaded from the site.

### After day two

From the fix 1 build (as measured today) to fixes 1-3:

| Page | Score | First paint | LCP | CLS | Weight |
|---|---|---|---|---|---|
| home | 83 -> 86 | 1.8 s -> 1.35 s | 4.5 s -> 4.2 s | 0.054 -> 0.004 | 524 KB -> 525 KB |
| post | 79 -> 83 | 1.76 s -> 1.35 s | 5.5 s -> 4.7 s | 0.004 -> 0.002 | 731 KB -> 703 KB |
| about | 93 -> 87 | 1.78 s -> 1.35 s | 3.1 s -> 4.1 s | 0.004 -> 0.003 | 469 KB -> 486 KB |

The about page's score depends on which element wins LCP in the old build (93 in the first round, 86 in the second);
in the new build it is steady at 87, LCP 4.05-4.06 s in every run. What still blocks: Bootstrap and Font Awesome's
CSS (750 ms each in the simulated slow-phone load), most of it unused on each page (23.5 KB and 22.5 KB unused), and
Font Awesome's icon fonts (153 KB and 115 KB) for a handful of icons. Cutting those down means changing how the
theme is built.

## Day three: Font Awesome down to the icons the site shows (2026-12-15)

Same commit and setup, rebuilt from scratch with fixes 1-3 (Jekyll 4.4.1, Ruby 4.0, `npx serve`, 5 runs per page).
The rebuild gave the day two numbers again: home 85 (LCP 4.4 s), post 83 (4.7 s), about 87 (4.1 s), 524 / 702 /
486 KB. Each pair of builds was served side by side and measured twice, the second time in reverse order.

The new `icon-font` check lists the two Font Awesome fonts on the home page: "2 icon fonts, 268 KB"
(`fa-solid-900.woff2` 153 KB, `fa-brands-400.woff2` 115 KB, about 2,000 icons). The built site uses 14:
`grep -rhoE "fa-[a-z0-9-]+" _site --include="*.html" | sort -u` lists them, with helper classes like `fa-stack`.

### Fix 4: icon fonts with only those icons (kept)

The fonts recipe's step 6 looks up each icon's code in Font Awesome's CSS and cuts both fonts down with fonttools
(`pyftsubset fa-solid-900.ttf --unicodes=U+f111,U+f0e0,... --flavor=woff2`), keeping the file names. The two fonts
went from 274 KB to 3 KB (1.1 KB and 1.6 KB). The CSS was not changed.

| Page | Score | LCP | Weight |
|---|---|---|---|
| home | 85 -> **95** | 4.4 s -> **2.9 s** | 524 KB -> **260 KB** |
| post | 83 -> **89** | 4.7 s -> **3.7 s** | 702 KB -> **439 KB** |
| about | 87 -> **97** | 4.1 s -> **2.6 s** | 486 KB -> **221 KB** |

The reverse round gave the same, except the post page: 92 and 3.3 s (over both rounds its runs went from 2.7 s to
4.5 s). First paint didn't move (1.35 s): the icon fonts don't block it. The LCP is text in Lora (the home page's
first post), which waits for its font file; most likely the icon fonts slowed that file down by downloading at the
same time on the simulated slow connection. The post page also lost the "Text stays invisible while web fonts load"
finding (Font Awesome uses `font-display: block`; a 1 KB font probably no longer blocks long enough to count).

Checked in Chrome after the change: the footer's 8 icons draw (screenshot), and `document.fonts` shows both Font
Awesome fonts loaded. A page that shows an icon the list missed would get an empty box, so run the step again after
adding one.

### Fix 5: the icon CSS too (kept)

Font Awesome's `all.min.css` blocks the page, and almost all of it is one rule per icon. The recipe's script keeps
every rule except those for icons no built page uses: 103 KB -> 17 KB (22.6 KB -> 2.7 KB gzipped). Against fix 4:

| Page | Score | First paint | LCP | Weight |
|---|---|---|---|---|
| home | 95 -> 96 | 1.35 s -> **1.2 s** | 2.86 s -> **2.71 s** | 260 KB -> 239 KB |
| post | 89 -> 89 | 1.35 s -> **1.2 s** | 3.7 s -> 3.7 s | 439 KB -> 418 KB |
| about | 97 -> 97 | 1.35 s -> **1.2 s** | 2.6 s -> 2.46 s | 222 KB -> 201 KB |

First paint moved on every page in both rounds. In the reverse round the post page was 93 and 3.2 s, and the about
page's LCP 2.6 s, so only the home page's LCP change held in both.

### After day three

From fixes 1-3 (as rebuilt today) to fixes 1-5:

| Page | Score | First paint | LCP | CLS | Weight |
|---|---|---|---|---|---|
| home | 85 -> **96** | 1.35 s -> 1.2 s | 4.4 s -> **2.7 s** | 0.004 -> 0.004 | 524 KB -> **239 KB** |
| post | 83 -> 89-93 | 1.35 s -> 1.2 s | 4.7 s -> 3.2-3.7 s | 0.003 -> 0.002 | 702 KB -> **418 KB** |
| about | 87 -> **97** | 1.35 s -> 1.2 s | 4.1 s -> **2.5-2.6 s** | 0.003 -> 0.003 | 486 KB -> **201 KB** |

The post page gave 89 or 93 depending on the round (the ranges above are the two rounds); its LCP moves between 3.0 s and 4.4 s from run to run. Still
left: Bootstrap's CSS (23 KB unused on each page) blocks the page, and nothing is cached for long by `npx serve`.

### Checked: the sized-fallback note

With the fallbacks still declared in `fonts.css` but taken out of `--body-font` and `--header-font` (a slip that is
easy to make), the post page jumped again (CLS 0.116-0.117), and the audit's font layout-shift finding now starts
with: "The page has sized fallbacks ("Lora Fallback", "Open Sans Fallback") but no font-family list names them". Its
first version also asked for fallbacks for Font Awesome; icon fonts are now left out.

## What vitalsfix learned from this site

- Jekyll is detected (`_config.yml` with a Gemfile, Jekyll's folders or a theme), `init` prints
  `JEKYLL_ENV=production bundle exec jekyll build && npx serve _site`, and recipes show Jekyll fixes.
- `jekyll serve` sends every file uncompressed and with `Cache-Control: no-store`, from Ruby's WEBrick. vitalsfix
  now says so when it measures one, with or without `--livereload`.
- `font-display: swap` is not free: check CLS after adding it. With fallbacks sized by Capsize it was free here.
- The layout-shift finding says what made each element move, and sends shifts caused only by web fonts to the fonts
  recipe.
- Blocking files from another server are marked as such, and the render-blocking recipe shows how to copy a CDN's
  stylesheet to the site and check it's the same file.
- Icon fonts are their own check (`icon-font`): Lighthouse sees two compressed, cached fonts, not 2,000 icons for 14.
  Cutting them down was the biggest change of the three days (home 85 -> 95).
- When text jumps because of web fonts, the audit says whether the CSS has sized fallbacks, which fonts lack one, or
  that no font-family list names them.
