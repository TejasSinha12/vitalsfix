# Example: a 3D developer portfolio (Vite + React + three.js)

A real run of vitalsfix on [adrianhajdin/project_3D_developer_portfolio](https://github.com/adrianhajdin/project_3D_developer_portfolio),
a popular portfolio with a 3D desk scene, a 3D planet and animated sections, built with Vite, React and
three.js (`@react-three/fiber`), at commit `9985e4b`. Measured on 2026-12-04 with vitalsfix and Lighthouse 13.6.0,
phone settings, against the production build (`vite build`). The build was served the way a typical host serves
it: gzip for text files and a one-year cache header on `/assets/`. Median of 3 runs for each step, 5 runs for the
final result.

Only the home page was measured (the site is one page).

## Before

```
$ npx vitalsfix audit http://127.0.0.1:4173/ --runs 3 --out before.json
Score 77/100

  First paint          3.0 s
  Largest paint (LCP)  3.0 s
  Blocking time        443 ms
  Layout shift (CLS)   0.003
  Speed index          3.0 s
  Page weight          22.6 MB

  LCP element          section.relative > div.absolute > div > p.text-[#dfd9ff]
                       not in the HTML the server sends: JavaScript draws it, so it waits for the scripts
                       put it in the HTML (prerender or server-render): vitalsfix recipe client-rendering
  LCP time goes to     server 1%, drawing 99%
                       mostly drawing (Element render delay): vitalsfix recipe render-blocking

8 things to fix, biggest first
  1. Scripts and styles block the page from showing (Est savings of 1,020 ms)
       fix: vitalsfix recipe render-blocking
       - https://fonts.googleapis.com/css2?family=Poppins:wght@100;200;300;400;500;600;700;800;900&display=swap 868 ms lost
  2. Most of the JavaScript sent is never used (Est savings of 139 KiB)
       fix: vitalsfix recipe unused-code
       - http://127.0.0.1:4173/assets/index-92083d0b.js 139 KB wasted
  3. JavaScript takes too long to run (2.5 s)
  ...
  6. Images are bigger than they need to be (Est savings of 5,038 KiB)
  7. The page downloads too much in total (Total size was 23,138 KiB)
       fix: vitalsfix recipe page-weight
       - http://127.0.0.1:4173/desktop_pc/scene.bin 4.1 MB
       - http://127.0.0.1:4173/assets/tripguide-892dd3b1.png 3.3 MB
       - http://127.0.0.1:4173/desktop_pc/textures/Material_baseColor.jpeg 2.8 MB
```

The page downloads 22.6 MB, mostly 3D models and full-size screenshots. The headline (the LCP element) isn't in the
HTML at all: it appears only after the whole 338 KB (gzip) JavaScript bundle, including all of three.js, has
downloaded and run. The "not in the HTML" line is new in vitalsfix, added because of this site. (vitalsfix now also points the
"mostly drawing" line at `client-rendering` in this case, since the drawing waits for JavaScript, not CSS.)

## Step 1: self-host the font (77 → 82)

`render-blocking` named the Google Fonts `@import` at the top of `src/index.css`, which loads all nine Poppins
weights. The site uses five (400, 500, 600, 700, 900). The `@import` was removed and those weights were installed
with Fontsource (`npm i @fontsource/poppins`) and imported in `src/main.jsx`:

```js
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "@fontsource/poppins/900.css";
```

First paint and LCP: 3.0 s → 2.6 s.

## Tried and undone: a copy of the headline in index.html (82 → 56)

The idea: put the headline's HTML inside `<div id="root">` in `index.html`, so it shows before the JavaScript runs.
First paint did drop, from 2.6 s to 0.75 s. But **LCP went from 2.6 s to 11.2 s and the score from 82 to 56.**
The app starts with `createRoot(...).render()`, which throws the copy away and draws a new headline later, and that
new element becomes the LCP. The change was undone, and the `client-rendering` recipe now warns against it with
these numbers.

## Step 2: load what's below the first screen later (82 → 87)

The client-rendering recipe's next step is to make the JavaScript the first screen needs smaller. Everything below
the first screen moved into one lazy-loaded component, and the 3D desk on the first screen became a lazy import
too, so three.js no longer holds up the headline. In `src/App.jsx`:

```jsx
import { lazy, Suspense } from "react";
import Hero from "./components/Hero";
import Navbar from "./components/Navbar";

// everything below the first screen (and all of three.js in it) loads after the hero is drawn
const Rest = lazy(() => import("./Rest")); // About, Experience, Tech, Works, Feedbacks, Contact, StarsCanvas

// ...
<Suspense fallback={null}>
  <Rest />
</Suspense>
```

and in `src/components/Hero.jsx`:

```jsx
const ComputersCanvas = lazy(() => import("./canvas/Computers"));
// ...
<Suspense fallback={null}>
  <ComputersCanvas />
</Suspense>
```

The first-screen bundle went from 338 KB to 95 KB (gzip). LCP: 2.6 s → 0.75 s. Speed index got worse, 2.8 s →
4.4 s, because the 3D desk now appears later; step 3 brings it back down.

## Step 3: right-size the images (87 → 89)

`images` listed the project screenshots, now with their file names (`tripguide-892dd3b1.png` 3.2 MB wasted, and
others). They were PNGs up to 4320 pixels wide, shown in cards about 360 pixels wide. The three project images and
the hero background were converted to WebP with sharp (1000 pixels wide for the cards, 1920 for the background,
quality 80) and the imports in `src/assets/index.js` and `tailwind.config.cjs` were pointed at the `.webp` files.
`tripguide.png` went from 3.3 MB to 55 KB.

Page weight: 22.6 MB → 17.2 MB. Speed index: 4.4 s → 3.2 s. The score change (+2) is within run-to-run noise.

## Step 4: compress the 3D models (89 → 95)

`page-weight` now listed the 3D models as the biggest files. Each model was a `.gltf` with a `.bin` and dozens of
full-size texture images. One command per model:

```
npx @gltf-transform/cli optimize public/desktop_pc/scene.gltf public/desktop_pc/scene.glb \
  --compress meshopt --texture-compress webp --texture-size 1024
```

The desk went from 15.7 MB to 1.4 MB and the planet from 3.0 MB to 485 KB. `useGLTF("./desktop_pc/scene.glb")`
loads them; `@react-three/drei` already includes the meshopt decoder. Both models were checked in a browser next to
the original build and looked the same.

Page weight: 17.2 MB → 2.6 MB. Blocking time: 406 ms → 228 ms (less to decode on the main thread).

## Final result (77 → 95)

```
$ npx vitalsfix compare before.json after.json
Score 77 -> 95 +18

  First paint             3.0 s ->   753 ms  -2.3 s
  Largest paint (LCP)     3.0 s ->   753 ms  -2.3 s
  Blocking time          443 ms ->   227 ms  -216 ms
  Layout shift (CLS)      0.003 ->    0.003  same
  Speed index             3.0 s ->    3.1 s  +41 ms
  Page weight           22.6 MB ->   2.6 MB  -20.0 MB

Fixed: total-byte-weight

No regression.
```

(After: median of 5 runs.) **By this calculation the headline shows 2.3 s sooner on a phone (1.3 s with a slowed connection, see below), and the page downloads 20 MB less**, with
the same 3D scenes. Speed index is unchanged, because the 3D desk still appears after three.js loads.

## Measured again with a slowed connection (2026-12-30)

The times above are the ones Lighthouse calculates from a load at full speed. For a page that JavaScript draws they can leave out part of the
wait for the scripts, so the start and steps 1 and 2 were built again and measured with `--throttled`, which slows Chrome down for real (3 runs
each, both on the same day):

| | LCP, calculated | LCP with `--throttled` |
|---|---|---|
| Before | 3.0 s | 3.2 s |
| After steps 1 and 2 | 0.9 s | 1.9 s |

The headline does come 1.3 s sooner, but not in under a second. With the original pictures and models (about 20 MB) the slowed page was
still loading at Lighthouse's time limit, so there is no score for these two.

What's left: three.js still takes about 1.2 s of main-thread time, and the headline is still drawn by JavaScript.
Prerendering the first screen is the next step, and a bigger change than these.

## What vitalsfix learned from this site
- The audit now says when the LCP element is not in the HTML the server sends, and points to a new
  `client-rendering` recipe with fixes for every framework.
- That recipe's first draft suggested a placeholder copy in `index.html`. Measured here, it made LCP four times
  slower, so the advice was replaced with what worked (lazy-loading below the first screen).
- The `page-weight` recipe now covers 3D models (gltf-transform), with these numbers.
- The audit now shows how long each script runs, names the file next to look-alike images, shows repeated items
  once with a count, and leaves out time Lighthouse can't tie to any file.
