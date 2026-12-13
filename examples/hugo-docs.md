# Example: the Hugo docs site

A real run of vitalsfix on [gohugoio/hugoDocs](https://github.com/gohugoio/hugoDocs) (commit `eec94aa`), the
documentation site of Hugo: 792 pages, Tailwind CSS, Alpine.js and 700 processed images. Measured on 2026-12-12 with
vitalsfix and Lighthouse 13.6.0, phone settings, 5 runs per page. Built with Hugo 0.171.1 the way the site's own
`netlify.toml` builds it (`hugo --gc --minify`) and served from `public/` with `npx serve`, which compresses text and
font files.

Every page already scored **100** and loaded in about 1.4 s, so there was no time to win. But each page downloaded
**40 KB too much**, and the home page **122 KB too much (463 KB to 341 KB)**, because of how its two fonts were sent.
Lighthouse 13 doesn't check font formats any more; this example is where vitalsfix's `old-font-format` check comes
from.

## Before

```
$ npx vitalsfix audit http://localhost:3000 --pages pages.txt --runs 5 --out .vitalsfix/before

  Page                                 Score      LCP     CLS      TBT    Weight  Problems
  home                                   100    1.4 s   0.000    29 ms    463 KB  5
  content-management-image-processing    100    1.3 s   0.000    17 ms    458 KB  5
  getting-started-quick-start            100    1.4 s   0.000    42 ms    457 KB  5
  functions-images-filter                100    1.4 s   0.000    20 ms    491 KB  6
```

`pages.txt` lists `/`, `/content-management/image-processing/`, `/getting-started/quick-start/` and
`/functions/images/filter/`. The problems on every page:

```
  2. Fonts are sent as TTF, OTF or WOFF instead of the smaller WOFF2 (2 fonts, 198 KB)
       fix: vitalsfix recipe fonts
       - http://localhost:3000/fonts/Mulish-Italic-VariableFont_wght.ttf (TTF) 103 KB
       - http://localhost:3000/fonts/Mulish-VariableFont_wght.ttf (TTF) 95.2 KB
```

The site uses Mulish, a variable font, in two files (regular and italic), both TTF and both preloaded in
`layouts/_partials/layouts/head/head.html`. Fonts were about 40% of every page's download.

## Fix 1: WOFF2 instead of TTF

Converted both files with fontTools (`pip install fonttools brotli`), which keeps the font itself unchanged:

```
python -c "from fontTools.ttLib import TTFont; f=TTFont('Mulish-VariableFont_wght.ttf'); f.flavor='woff2'; f.save('Mulish-VariableFont_wght.woff2')"
```

| File | TTF | TTF gzipped (as sent) | WOFF2 |
| --- | --- | --- | --- |
| Mulish regular | 212 KB | 97 KB | 77 KB |
| Mulish italic | 220 KB | 105 KB | 84 KB |

Then `src: url("../fonts/Mulish-VariableFont_wght.woff2") format("woff2")` in `assets/css/components/fonts.css`, and
the two preloads changed to the `.woff2` files with `type="font/woff2"`. Every page: **40 KB less** (463 -> 423 KB on
the home page). On the real host, `netlify.toml` caches `/*.ttf` for a year, so it needs the same rule for `/*.woff2`.

The first measurement of this step showed blocking time going up by about 95 ms on three pages. Measured again in
the opposite order (this build first, then the original), it was 42, 49 and 21 ms against 52, 34 and 14 ms: the
machine was busy the first time, the fonts had nothing to do with it.

## Fix 2: preload only the regular font

The home page has no italic text, but the italic font was preloaded on every page, so every visitor downloaded it.
Removing its preload line:

- home page: 423 -> **341 KB** (82 KB less)
- `/functions/images/filter/`: 451 -> **370 KB**
- pages with italic text (`<em>`) still load it when the text is drawn: 418 KB and 417 KB, no change, and CLS stayed
  at 0.000 on all four pages.

This was found by reading the page by hand. vitalsfix's `unused-preload` check (added on 2026-12-13) now finds it:
run on the original build, the home page lists "Files are preloaded that this page doesn't use (1 file, 103 KB)",
the italic TTF with "no text on this page uses this font", while `/getting-started/quick-start/`, which has italic
text, lists nothing.

## Fix 3: width and height on the docs' example images

`/functions/images/filter/` also had `unsized-images`: the site's `img` shortcode (`layouts/_shortcodes/img.html`)
printed `<img src alt>` with no size. Hugo knows every processed image's size, so the shortcode now prints
`width="{{ $i.Width }}" height="{{ $i.Height }}"`, and for a filtered image it asks the filtered image for its own
size (a padding filter makes the image bigger: 384 x 256 becomes 464 x 296, checked in the build). That one change
covers the 29 pages that use the shortcode. CLS was already 0.000 on the measured page (the images are below the first
screen), so this removes a jump only for visitors who scroll down before the images load.

## After

Measured right before the original build again, back to back:

```
  Page                                 Score      LCP     CLS      TBT    Weight  Problems
  home                                   100    1.4 s   0.000    21 ms    341 KB  4
  content-management-image-processing    100    1.4 s   0.000    63 ms    418 KB  4
  getting-started-quick-start            100    1.4 s   0.000    34 ms    417 KB  4
  functions-images-filter                100    1.4 s   0.000    33 ms    370 KB  4
```

| Page | Before | After |
| --- | --- | --- |
| home | 463 KB | **341 KB** |
| content-management/image-processing | 458 KB | **418 KB** |
| getting-started/quick-start | 457 KB | **417 KB** |
| functions/images/filter | 491 KB | **370 KB** |

Times didn't change: LCP is a text element drawn with `font-display: swap`, so it never waited for the fonts.
Smaller fonts help visitors on slow or metered connections, and the real font shows sooner after the swap.

## Left alone

- **Render-blocking CSS** (`styles.min.css`, about 150 ms on the simulated phone): it is the site's only stylesheet,
  built by Tailwind and fingerprinted. Inlining it would add it to every page's HTML.
- **Unused JavaScript**: 77 KB of Google Analytics (`gtag.js`). That's the site owner's choice.
- **Caching**: `serve` sends no `Cache-Control`. The real host does (`netlify.toml` caches fonts, images, CSS and JS
  for a year), so that finding comes from the local server.
- **Request chains**: the only file listed is the same stylesheet (the page waits for it, then the fonts it uses).
