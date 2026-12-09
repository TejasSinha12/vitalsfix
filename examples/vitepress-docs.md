# Example: Vite PWA docs (VitePress)

A real run of vitalsfix on [vite-pwa/docs](https://github.com/vite-pwa/docs) (commit `cb8886e`), the documentation
site of vite-plugin-pwa, built with VitePress 2.0 (alpha 12). Measured on 2026-12-09 with vitalsfix and Lighthouse
13.6.0, phone settings. The site was built with `vitepress build` and served from `.vitepress/dist` by a small local
server that compresses text files and caches `/assets/` for a year, like Netlify, where the real site is hosted.
(`vitepress preview` caches `/assets/` too but sends everything uncompressed, so it would show a compression problem
the real host doesn't have.)

The home page went from **97 to 99**, its **LCP from 2.7 s to 2.2 s**, and it downloads **47 KB less (234 KB to
187 KB)**. Two changes did it, and two others that looked likely were measured and did nothing.

## Before

```
$ npx vitalsfix audit http://127.0.0.1:4173/ http://127.0.0.1:4173/guide/ --runs 5 --out .vitalsfix/before

  Page   Score      LCP     CLS      TBT    Weight  Problems
  home      97    2.7 s   0.000     1 ms    234 KB  5
  guide     99    1.1 s   0.060     0 ms    187 KB  4
```

The home page's LCP element is the hero logo (`img.VPImage`, a 2.6 KB SVG). On the real trace it was drawn after
91 ms, at the same moment as the first text, but Lighthouse's phone simulation put it at 2.6 to 2.7 s. In that
simulation, every file that starts downloading before the largest paint slows it down, and on this page almost every
file starts in the first 30 ms.

## Tried: `fetchpriority="high"` on the hero (not kept)

vitalsfix's first finding was "fetchpriority=high should be applied". VitePress passes extra frontmatter fields
through to the `<img>`:

```yaml
hero:
  image:
    light:
      src: /icon_light.svg
      alt: Vite PWA Logo
      fetchpriority: high
```

The attribute was in the built HTML, and the LCP stayed at **2.6 s** (3 runs). Undone.

## Tried: dropping the Google Fonts stylesheet (not kept)

The site loads Fira Code from Google Fonts on every page. It was already loaded without blocking (a `preload` that
turns into a stylesheet on load). Removing it: LCP **2.7 s**, no change (3 runs). Put back.

## Fix 1: lazy-load the images below the first screen (kept)

The home page shows team avatars, integration logos and a Netlify badge far below the first screen, and they all
downloaded at once. One attribute in the team member component and one on the badge:

```html
<img class="avatar-img" loading="lazy" ...>
<img loading="lazy" src="/netlify.svg" ...>
```

Home: score 97 -> **98**, LCP 2.6 s -> **2.3 s**, 234 KB -> **201 KB** (3 runs).

## Fix 2: remove the prefetch links (kept)

`.vitepress/scripts/transformHead.ts` added four `<link rel="prefetch">` tags: the two hero logos, which the page
already shows (so each was downloaded twice), and two banner images that no page of the site uses. A prefetch in the
HTML starts at once, next to the page's own files. Removing the four lines:

Home: score 98 -> **99**, LCP 2.3 s -> **2.0 s**, 201 KB -> **186 KB** (3 runs).

vitalsfix didn't flag this at first. Now it has a check for it, `early-prefetch`. On the original build it reports:

```
  3. Files for later pages are prefetched while this page is still loading (4 files)
       fix: vitalsfix recipe page-weight
       - http://127.0.0.1:4173/icon_light.svg is also used by this page, so it is downloaded twice 1.4 KB
       - http://127.0.0.1:4173/icon_dark.svg is also used by this page, so it is downloaded twice 1.4 KB
       - http://127.0.0.1:4173/banner_light.svg 4.3 KB
```

## After (both fixes, 5 runs)

```
$ npx vitalsfix compare .vitalsfix/before .vitalsfix/after

home
Score 97 -> 99 +2
  Largest paint (LCP)     2.7 s ->    2.2 s  -478 ms
  Page weight            234 KB ->   187 KB  -47.3 KB

guide
Score 99 -> 100 +1
  Page weight            187 KB ->   184 KB  -2.8 KB
```

| Home page | Before | After |
| --- | --- | --- |
| Score | 97 | 99 |
| LCP | 2.7 s | 2.2 s |
| Page weight | 234 KB | 187 KB |

The guide page only lost the two duplicate logo downloads (2.8 KB). Its first paint showed 1.1 s before and 634 ms
after, but the same unchanged build gave 634 ms in an earlier 3-run audit, so that difference is noise and isn't
counted.

## What vitalsfix learned from this site
- VitePress is detected (it was treated as a plain Vite app, which got single-page app advice). `init` prints
  `npx vitepress build && npx vitepress preview`, and every recipe has a VitePress fix.
- The new `early-prefetch` check, and a page-weight recipe step with these numbers.
- The lcp-image recipe says `fetchpriority` on a VitePress hero changed nothing here, and what did.
