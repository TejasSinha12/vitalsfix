# Example: React Router starter (create-react-router)

A real run of vitalsfix on the default app made by `npx create-react-router@latest` (React Router 8.5.3, Vite 8,
Tailwind 4), created on 2026-12-07. Measured the same day with vitalsfix and Lighthouse 13.6.0, phone settings, median
of 5 runs, against the production server (`npm run build`, then `npm start`, which runs `react-router-serve` on
`localhost:8003`). Only the home page exists.

This is a starter, not a finished site, but it's what many React Router apps begin from, so its problems end up in
real apps. One change made the page show **0.7 s sooner**. One that looks like it should help didn't, and LCP didn't
move at all.

## Before

```
$ npx vitalsfix audit http://localhost:8003/ --runs 5 --out .vitalsfix/before.json

vitalsfix http://localhost:8003/ (mobile, React Router project)
Score 99/100

  First paint          1.5 s
  Largest paint (LCP)  2.0 s
  Blocking time        0 ms
  Layout shift (CLS)   0.000
  Speed index          1.5 s
  Page weight          202 KB

5 things to fix, biggest first
  1. Most of the JavaScript sent is never used (Est savings of 65 KiB)
       fix: vitalsfix recipe unused-code
  2. The biggest element on screen starts loading too late
       fix: vitalsfix recipe lcp-image
       - fetchpriority=high should be applied to the image preload request
  3. Files wait on other files before they start loading
       fix: vitalsfix recipe request-chains
       - https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap
       - https://fonts.gstatic.com/s/inter/v20/UcCo3FwrK3iLTcviYwYZ8UA3.woff2
  4. Scripts and styles block the page from showing (Est savings of 840 ms)
       fix: vitalsfix recipe render-blocking
       - https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap 859 ms lost
       - http://localhost:8003/assets/root-w3SWnYCO.css 152 ms lost
  5. Images have no width and height, so the page jumps when they load
       fix: vitalsfix recipe layout-shift
```

(Shortened. The Google Fonts files were loaded from Google during the runs, as the page asks for them.)

## Fix 1: self-host the font (kept)

The template's `app/root.tsx` loads Inter from Google Fonts with a `<link rel="stylesheet">`. That stylesheet is on
another server and blocks drawing until it arrives. Following the fonts recipe, Inter comes from Fontsource instead
and is bundled with the app's own CSS:

```bash
npm i @fontsource-variable/inter
```

```tsx
// app/root.tsx: the Google Fonts preconnect and stylesheet links are removed
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/inter/wght-italic.css";
import "./app.css";

export const links: Route.LinksFunction = () => [];
```

```css
/* app/app.css: Fontsource names the variable font "Inter Variable" */
--font-sans: "Inter Variable", ui-sans-serif, system-ui, sans-serif, ...
```

```
$ npx vitalsfix compare .vitalsfix/before.json .vitalsfix/after-font.json
Score 99 -> 99 ±0

  First paint             1.5 s ->   758 ms  -703 ms
  Largest paint (LCP)     2.0 s ->    2.0 s  same
  Speed index             1.5 s ->   758 ms  -703 ms
  Page weight            202 KB ->   177 KB  -24.6 KB
```

**First paint went from 1,461 ms to 758 ms.** Both the regular and italic styles are kept, as the Google link had them.

## Fix 2: one logo, with its size and priority (kept, small)

The header has two `<img>` tags, a light and a dark logo, and CSS hides one. A hidden `<img>` is still downloaded, and
neither had a width and height. A `<picture>` picks one file by colour scheme:

```tsx
<picture>
  <source srcSet={logoDark} media="(prefers-color-scheme: dark)" />
  <img src={logoLight} alt="React Router" width={1080} height={174} fetchPriority="high" className="block w-full h-auto" />
</picture>
```

```
  Largest paint (LCP)     2.0 s ->    2.0 s  same
  Page weight            177 KB ->   175 KB  -2.5 KB

Fixed:
  - The biggest element on screen starts loading too late (lcp-discovery-insight)
  - Images have no width and height, so the page jumps when they load (unsized-images)
```

Two problems gone and 2.5 KB less, but no time saved: the logo is a 6 KB SVG.

## Tried and not kept: preloading the font

The fonts recipe suggested preloading the main font file from the root's `links` export:

```tsx
import interLatin from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
export const links: Route.LinksFunction = () => [
  { rel: "preload", as: "font", type: "font/woff2", href: interLatin, crossOrigin: "anonymous" },
];
```

Measured 5 runs: first paint, LCP and page weight all **the same** (757 ms, 2.0 s, 175 KB). Fontsource uses
`font-display: swap`, so text is drawn in a fallback font straight away and doesn't wait for the file. The preload was
removed, and the fonts recipe now says to preload only when the font is needed for the first paint.

## What didn't move: LCP

LCP stayed at 2.0 s through every change. vitalsfix says most of it is "drawing" time. The problems left are the two
JavaScript bundles (`entry.client`, 222 KB, and `jsx-runtime`, 124 KB, before compression; 65 KB of them unused on this
page), which hold mostly React, React DOM and React Router, and the app's CSS file holding back the first paint for
about 150 ms. Those are the framework's own files, so going further means changing how the app loads its JavaScript,
not a quick fix.

## After

| | Before | After |
| --- | --- | --- |
| Score | 99 | 99 |
| First paint | 1,461 ms | 757 ms |
| LCP | 1,955 ms | 1,957 ms |
| Page weight | 202 KB | 175 KB |

## What vitalsfix learned from this app
- The React Router dev server (`react-router dev`) has no `/@vite/client` tag, so vitalsfix didn't warn when it was
  measured. It's recognised now, along with Next.js 16's Turbopack dev server and Gatsby's.
- The fonts recipe now has the measured React Router numbers, and says when a preload doesn't help.
- The images recipe says to use `<picture>` for light and dark versions instead of hiding one `<img>` with CSS.
