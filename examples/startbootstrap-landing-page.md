# Example: Start Bootstrap Landing Page (plain HTML + Bootstrap)

A real run of vitalsfix on [StartBootstrap/startbootstrap-landing-page](https://github.com/StartBootstrap/startbootstrap-landing-page),
a one-page Bootstrap 5 theme, at commit `247a46a` (Bootstrap 5.2.3, Bootstrap Icons 1.5.0). Like
[Agency](startbootstrap-agency.md) and [Creative](startbootstrap-creative.md), the repo ships its built page in
`dist/`, which was served with `npx serve`. Measured on 2026-12-18 with vitalsfix and Lighthouse 13.6.0, phone
settings, median of 5 runs, on `127.0.0.1`.

The page links Bootstrap Icons and Google Fonts' Lato from other servers. The largest element is the header, whose
CSS background is a 961 KB JPEG (1900 × 1216); the same image is the background of the sign-up section further
down.

## The audit

```
$ npx vitalsfix audit http://127.0.0.1:5302/ --runs 5

vitalsfix http://127.0.0.1:5302/ (mobile)
Score 75/100

  First paint          1.5 s
  Largest paint (LCP)  11.0 s
  Page weight          2.2 MB

  LCP element          body > header.masthead

11 things to fix, biggest first
  1. Files are not cached, so every visit downloads them again (Est savings of 2,065 KiB)
  2. Images are bigger than they need to be (Est savings of 1,389 KiB)
       - body > header.masthead (bg-masthead.jpg) 563 KB wasted
  3. The biggest element on screen starts loading too late
  4. Files wait on other files before they start loading
  5. Scripts and styles block the page from showing (Est savings of 850 ms)
       - https://fonts.googleapis.com/css?family=Lato:300,400,700,300italic,400italic,700italic (from another server: ...) 897 ms lost
       - https://cdn.jsdelivr.net/npm/bootstrap-icons@1.5.0/font/bootstrap-icons.css (from another server: ...) 815 ms lost
       - http://127.0.0.1:5302/css/styles.css 602 ms lost
  ...
  8. Icon fonts with thousands of icons are downloaded for the few this page shows (1 icon font, 89 KB)
  ...
 10. Icon tags make the browser download the italic Lato font (15 KB)
       - 6 icons are written as <i> tags, which are italic, and no text on the page is: add [class^="bi-"], [class*=" bi-"] { font-style: normal; } to the CSS
       - https://fonts.gstatic.com/s/lato/v25/S6u8w4BMUTPHjxsAXC-qNiXg7Q.woff2 14.5 KB
```

(Shortened.) Three things in this output were wrong or missing before this site, and were fixed first; see the end.

## Four fixes, measured twice

Each fix was made on a copy of `dist/`, on top of the one before, and the builds were served side by side. Builds
0-3 were measured once in order and once in reverse order, 5 runs each; then builds 2-4 the same way. Build 2's first
paint was 1.62-1.63 s in the first two rounds and 1.5 s in the next two; the other numbers repeated exactly.

| Build | Score | First paint | LCP | Page weight |
|---|---|---|---|---|
| As shipped | 75 / 75 | 1.5 s / 1.51 s | 11.03 s / 11.03 s | 2.2 MB |
| 1. Icon tags set to font-style: normal | 74 / 75 | 1.62 s / 1.5 s | 11.03 s / 11.03 s | 2.2 MB |
| 2. + smaller images | 98 / 98 | 1.5-1.63 s | 2.33 s / 2.33 s | 335 KB |
| 3. + Lato and Bootstrap Icons on the site | 96 / 96 | 1.2 s / 1.2 s | 2.78 s / 2.78 s | 337 KB |
| 4. + only the 6 icons the page uses | 98 / 98 | 1.2 s / 1.2 s | 2.25 s / 2.25 s | 242 KB |

```
$ npx vitalsfix compare before.json fix4.json

Score 75 -> 98 +23

  First paint             1.5 s ->    1.2 s  -297 ms
  Largest paint (LCP)    11.0 s ->    2.3 s  -8.8 s
  Blocking time            0 ms ->     0 ms  same
  Layout shift (CLS)      0.000 ->    0.001  0.001
  Speed index             1.5 s ->    1.2 s  -297 ms
  Page weight            2.2 MB ->   242 KB  -2 MB

Fixed:
  - Icon fonts with thousands of icons are downloaded for the few this page shows (icon-font)
  - Icon tags make the browser download the italic font (icon-italic)
  - Text stays invisible while web fonts load (font-display-insight)

No regression.
```

Build 4 was checked in Chrome at phone size: the header and its phone-sized image, all 6 icons drawn, the three
photos, and only Lato's normal 300, 400 and 700 loaded (no italic).

### Fix 1: don't let the icons download the italic font

The same as on Creative: the icons are `<i class="bi-...">` tags and Bootstrap Icons sets `font-style: normal` only
on `::before`, so Chrome downloaded the italic Lato for them. The line the audit gives was added at the end of
`css/styles.css`. The 15 KB file is gone, but **nothing measurable moved** (75 and 74 against 75 and 75): here the
italic file was small and the 961 KB header image decided everything. On Creative it was 98 KB and worth 3 points.

### Fix 2: smaller images

The header's JPEG became WebP with `cwebp -q 75`: 54 KB at full size, and 13 KB at 800 px wide for phones, set in a
`max-width: 800px` media query on `header.masthead` and `.call-to-action`. The three showcase backgrounds and the
three testimonial photos became WebP too (1.1 MB to 120 KB). **Score 75 → 98, LCP 11.0 s → 2.33 s, 2.2 MB → 335 KB.**

### Fix 3: Lato and Bootstrap Icons on the site

The six Latin Lato faces in Google's CSS (files and rules) went into `css/fonts/` with their `@font-face` rules in
`css/lato.css` (Google's CSS, asked for as Chrome), and Bootstrap Icons' CSS and fonts came from the same 1.5.0
release. **First paint 1.5 s → 1.2 s**, in both rounds. But **LCP got worse, 2.33 s → 2.78 s** (score 98 → 96): the
89 KB icon font now came from the same server as the header image, and was found at the same moment.

### Fix 4: only the icons the page uses

The fonts recipe's step 6 commands, run as written with `P=bi`, kept the page's 6 icons: the font went from 89 KB to
1.2 KB (WOFF2) and the icon CSS from 66 KB to 829 bytes. **LCP 2.78 s → 2.25 s, score 96 → 98**, first paint still
1.2 s: the better first paint of fix 3 without its cost.

## What's left

- **Caching:** `npx serve` sends no long cache header. On a real host, give `assets/` and `css/` a long cache time
  (`vitalsfix recipe caching`).
- **The testimonial photos** are still 500 px wide; the audit lists 35 KB to save. They also have no `width` and
  `height`.
- **The contact form's script redirects** (`sb-forms-latest.js` to `sb-forms-0.4.1.js`), as on Agency and Creative.

## What vitalsfix learned from this site

- The audit said the header was "not in the HTML the server sends: JavaScript draws it". It is plain HTML: Lighthouse
  gives the header's visible text as "Generate more leads…!" and "Submit" on two lines, and vitalsfix looked for both
  together, while the HTML has the form's hidden labels between them. It now looks up the first line on its own, and
  says nothing when Lighthouse's label is only a selector (as on Start Bootstrap's New Age, an empty phone frame).
- Render-blocking files were ranked by Lighthouse's estimate for the whole check, which was missing in a 3-run audit
  here (150 ms on Creative), so they came below "CSS is not minified" (6 KB). Loading the two files from other servers without blocking took the first paint
  from 1.5-1.6 s to 0.9 s, close to the costliest file's 895 ms, which is now what ranks them when it is more.
- vitalsfix fetched the page's stylesheets without a browser's user agent, and Google Fonts then answers with `.ttf`
  files, so `icon-italic` couldn't match the italic file Chrome downloaded or say its size. Stylesheets are now asked
  for as Chrome. On New Age, which declares italic Newsreader, Mulish and Kanit, the finding now names only Mulish,
  the one the icons made Chrome download.
- The fonts recipe: when you move an icon font to your site, cut it down in the same change.
