# Example: SvelteKit blog starter

A real run of vitalsfix on [josh-collinsworth/sveltekit-blog-starter](https://github.com/josh-collinsworth/sveltekit-blog-starter)
(commit `6a1873d`), a Markdown blog built with SvelteKit 2.55, Svelte 5.55, Vite 8.4 and mdsvex, prerendered with
adapter-static. Measured on 2026-12-10 with vitalsfix and Lighthouse 13.6.0, phone settings, 5 runs per page. The
`build/` folder was served by a small local server that compresses text files and caches `/_app/immutable/` for a
year, like Netlify or Vercel.

Three pages: the home page, the blog list and a post with a cover photo. The post went from **95 to 97**, its
**LCP from 2.9 s to 2.4 s**, and the blog list downloads **139 KB instead of 432 KB**. Two changes did it. A third
was measured and moved nothing.

The final numbers below come from building the original, the halfway step and the final version side by side and
measuring them one right after the other. Measured at different times, this site's first paint moved by about 600 ms
with nothing changed (see "Runs that disagree" below).

## Before

```
$ npx vitalsfix audit http://127.0.0.1:4302/ http://127.0.0.1:4302/blog \
    http://127.0.0.1:4302/blog/syntax-highlighting-example --runs 5 --out .vitalsfix/before

  Page                              Score      LCP     CLS      TBT    Weight  Problems
  home                                100    1.5 s   0.000     0 ms    214 KB  2
  blog                                 99    1.8 s   0.000     0 ms    432 KB  4
  blog-syntax-highlighting-example     95    2.9 s   0.001     0 ms    292 KB  4

On several pages, so probably in the shared layout (one fix covers them all)
  - Files wait on other files before they start loading (3 of 3 pages)  fix: vitalsfix recipe request-chains
  - Scripts and styles block the page from showing (3 of 3 pages)  fix: vitalsfix recipe render-blocking
  - The biggest element on screen starts loading too late (2 of 3 pages)  fix: vitalsfix recipe lcp-image
  - Images are bigger than they need to be (2 of 3 pages)  fix: vitalsfix recipe images
```

The blog list's LCP is the least steady number here: its 5 runs gave anything from 1.8 s to 3.5 s.

## Fix 1: bundle the 12 stylesheets (kept)

The layout linked 12 CSS files from `static/css/` in `<svelte:head>`. Files in `static/` are copied as they are: no
bundling and no hash in the name, so each one is a separate request that blocks the page, and none can be cached for
long. Moving them to `src/lib/assets/css/` and importing them in `src/routes/+layout.svelte` makes Vite bundle them
into one hashed file in `/_app/immutable/`:

```svelte
<script>
	import '$lib/assets/css/vars.css';
	import '$lib/assets/css/root.css';
	import '$lib/assets/css/fonts.css';
	// ...the other nine, in the same order as the <link> tags
</script>
```

First paint (5 runs, before and after measured back to back):

| Page | Before | After |
|---|---|---|
| home | 1533 ms | 1365 ms |
| blog | 1680 ms | 753 ms |
| post | 1532 ms | 1363 ms |

But the LCP didn't follow. On the blog list it went from 1.8 s to 3.2 s, and on the post from 2.9 s to 3.0 s.
With the CSS out of the way, the slow part was now the cover photos: 1920 px wide JPEGs shown at most 672 px wide.
Kept, and fixed the photos next.

## Fix 2: responsive AVIF/WebP covers with `<enhanced:img>` (kept)

vitalsfix's images recipe for SvelteKit names `@sveltejs/enhanced-img`. It needs imported images, and here the
cover path comes from each post's frontmatter (`coverImage: "/images/....jpg"`). So the photos moved from
`static/images/` to `src/lib/assets/images/`, and one small module imports them all:

```js
// src/lib/coverImages.js
const images = import.meta.glob('/src/lib/assets/images/*.jpg', {
	eager: true,
	import: 'default',
	query: { enhanced: true, w: '1344;1008;672;480' }
});

export const cover = (path) => images['/src/lib/assets/images/' + path.split('/').pop()];
```

```svelte
<enhanced:img src={cover(post.coverImage)} alt="" sizes="(min-width: 42rem) 42rem, 100vw" />
```

`enhancedImages()` goes before `sveltekit()` in `vite.config.js`. The build makes AVIF, WebP and JPEG at four widths,
with `width` and `height` set.

After fix 1 -> after fix 2 (5 runs each):
- blog: LCP 3.2 s -> **2.1 s**, 427 KB -> **139 KB**
- post: LCP 3.0 s -> **2.4 s**, 287 KB -> **199 KB**

## Tried: `fetchpriority="high"` on the cover (no change)

vitalsfix also said "fetchpriority=high should be applied" on the blog list and the post. Added to the post's cover
and to the first image of the list only. The check passed, but no number moved: blog LCP 2.1 s -> 2.1 s, post
2.5 s -> 2.4 s (5 runs). Kept, since it costs nothing and is what the browser should do, but it is not where the
time came from.

## After

```
$ npx vitalsfix compare .vitalsfix/before .vitalsfix/after

3 pages compared
  blog-syntax-highlighting-example   95 ->  97 +2
  blog                               99 ->  99 ±0
  home                              100 -> 100 ±0

No page got slower.
```

| Page | Score | First paint | LCP | Weight |
|---|---|---|---|---|
| home | 100 -> 100 | 1533 -> 1364 ms | 1.5 s -> 1.4 s | 214 KB -> 210 KB |
| blog | 99 -> 99 | 1680 -> 753 ms | 1.8 s (1.8 to 3.5 s over 5 runs) -> 2.1 s (steady) | 432 KB -> 139 KB |
| post | 95 -> 97 | 1532 -> 1368 ms | 2.9 s -> 2.4 s | 292 KB -> 199 KB |

The blog list's median LCP is 0.3 s higher than before, but the before runs spread from 1.8 s to 3.5 s and the
after runs were all 2.1 s, so it is steadier rather than slower. Its first paint is 927 ms sooner.

## Runs that disagree

While measuring, the home page showed a first paint of 756 ms in one set of runs and about 1.4 s in every set
after that, with no change to the page. In the final set, 5 runs of the post gave 753 ms in some and 1.4 s in
others. Lighthouse simulates a slow phone starting from the real page load on this machine, and which files count
toward the first paint depends on how that real load went (here, probably the Fira Code font in the request chain).

vitalsfix now records the lowest and highest first paint and LCP of each set of runs, warns when they are far apart,
and `compare` says when a change could be that noise. That is why every number above comes from versions measured
back to back.

## Left alone

- The Fira Code font (103 KB) is in a request chain on every page: the bundled CSS has to arrive before the browser
  knows it needs it. A preload would start it sooner, but the font is only for code blocks, so it would compete with
  the cover photo.
- The one bundled stylesheet still blocks the first paint for about 150 ms. Inlining it would save that on the first
  visit and send it again with every page.

## What vitalsfix learned from this site

- Recipes: the render-blocking recipe tells SvelteKit sites to import their CSS instead of linking it from `static/`,
  and the images recipe shows how to use `<enhanced:img>` when image paths come from frontmatter. Both with these
  numbers.
- A bug: the audit said the post's cover and the home page's first list item were "not in the HTML" on these
  prerendered pages. Lighthouse shortens long image addresses with "…", and text that runs into a tag
  (`<strong>hydration</strong>.`) got an extra space. Both fixed.
- The "runs disagree" warning described above.

The clone and its build were deleted after measuring.
