# Example: a React portfolio (Create React App)

A real run of vitalsfix on [soumyajit4419/Portfolio](https://github.com/soumyajit4419/Portfolio), a popular
developer portfolio template built with Create React App, at commit `60c3c08`. Measured on 2026-12-03 with vitalsfix
and Lighthouse 13.6.0, phone settings, against the production build (`react-scripts build`). The build was served
the way a typical host serves it: gzip for text files and a one-year cache header on `/static/`. Median of 3 runs
for each step, 5 runs for the final result.

Only the home page was measured.

## Before

```
$ npx vitalsfix audit http://127.0.0.1:4173/ --runs 3 --out before.json
Score 68/100

  First paint          3.5 s
  Largest paint (LCP)  4.2 s
  Blocking time        405 ms
  Layout shift (CLS)   0.001
  Speed index          3.8 s
  Page weight          432 KB

  LCP element          div.home-content > div.row > div.col-md-5 > img.img-fluid
  LCP time goes to     server 1%, waiting to start 64%, downloading 2%, drawing 32%
                       mostly waiting to start (Resource load delay): vitalsfix recipe lcp-image

9 things to fix, biggest first
  1. Most of the JavaScript sent is never used (Est savings of 184 KiB)
       fix: vitalsfix recipe unused-code
       - http://127.0.0.1:4173/static/js/main.82be21ed.js 184 KB wasted
  2. Scripts and styles block the page from showing (Est savings of 1,180 ms)
       fix: vitalsfix recipe render-blocking
       - https://fonts.googleapis.com/css2?family=Outfit&family=PT+Mono&display=swap 879 ms lost
       - http://127.0.0.1:4173/static/css/main.f9f35fc4.css 309 ms lost
  ...
```

The home page's main image can't start loading until the whole JavaScript bundle has downloaded and run, and that
bundle carries every page of the site. A Google Fonts `@import` in the CSS also holds the page back for almost a
second.

## Step 1: split the bundle by page (68 → 84)

`unused-code` pointed at the bundle. In `src/App.js`, the About, Projects and Resume pages became lazy imports, so
the home page no longer downloads them:

```js
import React, { useState, useEffect, lazy, Suspense } from "react";

const About = lazy(() => import("./components/About/About"));
const Projects = lazy(() => import("./components/Projects/Projects"));
const Resume = lazy(() => import("./components/Resume/ResumeNew"));

// ...
<Suspense fallback={null}>
  <Routes>...</Routes>
</Suspense>
```

`src/components/Home/Home.js` also imported two About components it never used (`Techstack`, `Github`); those imports
were removed.

```
Score 68 -> 84 +16

  First paint             3.5 s ->    2.7 s  -845 ms
  Largest paint (LCP)     4.2 s ->    3.2 s  -919 ms
  Blocking time          405 ms ->   227 ms  -178 ms
  Layout shift (CLS)      0.001 ->    0.001  same
  Speed index             3.8 s ->    3.3 s  -531 ms
  Page weight            432 KB ->   283 KB  -149 KB
```

## Step 2: self-host the font (84 → 85)

`render-blocking` named the Google Fonts `@import` in `src/index.css`. The CSS only uses PT Mono; Outfit was loaded
but never used. The `@import` was removed, PT Mono was installed with Fontsource (`npm i @fontsource/pt-mono`) and
imported in `src/index.js`:

```js
import "@fontsource/pt-mono/400.css";
```

First paint went from 2.7 s to 2.2 s and LCP from 3.2 s to 2.9 s (score 85). The page weight rose slightly, to
300 KB, because the font file now comes from the site instead of Google.

## Tried and undone: preloading the main image (85 → 79-81)

`lcp-image` suggested making the main image load earlier. The image was moved to `public/`, given
`fetchpriority="high"`, and a `<link rel="preload">` for it was added to `public/index.html`.

The score **went down**: 81 over 3 runs, 79 over 5 runs, with LCP 2.9 s → 3.2 s. The "drawing" part of the LCP time
went up to 90%. In a client-rendered app, the image is only drawn after React renders it, so preloading it just
takes bandwidth from the JavaScript that has to run first. The preload was removed, and the `lcp-image` recipe
now says this and tells you to check a preload with a 3-run compare before keeping it.

## Final result (68 → 83)

Without the preload (the image stays in `public/` with `fetchpriority="high"`), and with `width` and `height` on the three images so the browser knows their size before they
load:

```
$ npx vitalsfix compare before.json after.json
Score 68 -> 83 +15

  First paint             3.5 s ->    2.3 s  -1.2 s
  Largest paint (LCP)     4.2 s ->    2.9 s  -1.3 s
  Blocking time          405 ms ->   375 ms  -30 ms
  Layout shift (CLS)      0.001 ->    0.001  same
  Speed index             3.8 s ->    3.1 s  -762 ms
  Page weight            432 KB ->   300 KB  -132 KB

Fixed: legacy-javascript-insight, unsized-images

No regression.
```

**The main content shows 1.3 s sooner on a phone and the page downloads 30% less**, with no change to how the site
looks. Step 2 scored 85 over 3 runs and the final 83 over 5 runs; a point or two either way is normal run-to-run
noise for this site.

## Measured again with a slowed connection (2026-12-30)

JavaScript draws this page, and for such pages Lighthouse's calculated times can leave out part of the wait for the scripts. The start and the
final version, but without the changes to the images, were built again and measured with `--throttled`, which slows Chrome down for real
(3 runs each): score 73 to 85, first paint 3.5 to 2.6 s, LCP 4.4 to 3.6 s. The gain is real, though smaller than calculated (LCP 4.3 to
2.9 s on the same day). Prerendering is what would take it further.

What's left: the bundle still has about 56 KB of unused JavaScript, and the hero image is still only drawn after
React runs. Putting the home page into the static HTML (prerendering) is the next big step, and a bigger change
than these.

## What vitalsfix learned from this site
- It didn't recognize Create React App projects. It now does, with the right build folder and serve command, and
  the caching, fonts, render-blocking, request-chains, server and third-parties recipes have Create React App fixes.
- The `lcp-image` recipe now warns that a preload can make a client-rendered app slower, with these numbers.
