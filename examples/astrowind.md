# Example: AstroWind (Astro)

A real run of vitalsfix on [onwidget/astrowind](https://github.com/onwidget/astrowind), a popular Astro and Tailwind CSS
website template (Astro 7, view transitions, link prefetching), at commit `14e1a69`. The template is a full site with its
demo pages. It was built with `npm run build` and served with `npx serve`. Measured on 2026-12-25 with vitalsfix and
Lighthouse 13, phone settings, on `localhost`. The demo photos come from Unsplash's servers, as in the template.

AstroWind is already fast: the six pages audited scored 97 to 100. So this run was about two questions: is there anything
left to win, and does vitalsfix put the right thing first on a site like this?

## Four changes, one that helped

Each page was measured in two rounds, one run per round, the second in reverse order. The two rounds are shown as "a / b".

| Build | Home page | A post | Blog list |
|---|---|---|---|
| 0. As built | FCP 903 / 903 ms, LCP 2.10 / 2.10 s, 171 KB | FCP 903 / 903 ms, LCP 2.25 / 2.24 s, 208 KB | FCP 904 / 903 ms, LCP 1.96 / 1.80 s, 411 KB |
| 1. Build 0 with Astro's two prefetch scripts in one file | FCP 907 / 904 ms, LCP 2.11 / 2.10 s | FCP 904 / 903 ms, LCP 2.25 / 2.24 s | not measured |
| 2. Build 0 with `fetchpriority="high"` on the first picture of posts and lists, not lazy | no change to this page | FCP 908 / 904 ms, LCP 2.25 / 2.24 s | FCP 904 / 904 ms, LCP 1.95 / 1.95 s |
| 3. Build 2 with all CSS in the HTML | FCP 784 / 783 ms, LCP 1.95 / 1.95 s, 171 KB | FCP 751 / 761 ms, LCP 2.25 / 2.25 s, **262 KB** | FCP 775 / 752 ms, LCP 1.95 / 1.95 s, **501 KB** |
| 4. Build 3 with links prefetched on hover | FCP 752 / 784 ms, LCP 1.95 / 1.95 s, 171 KB | FCP 752 / 779 ms, LCP 2.26 / 2.25 s, **167 KB** | FCP 811 / 759 ms, LCP 1.96 / 1.95 s, **347 KB** |

The score was 99 in nearly every run, before and after. Build 4 shows something 90 to 150 ms sooner on every page, and the
post and the blog list download 41 and 64 KB less than as built.

### CSS in the HTML, and what it does to prefetching

The template has one stylesheet (19 KB compressed) that blocks the first paint. `build: { inlineStylesheets: 'always' }`
in `astro.config.ts` puts it in the HTML, which saves the round trip.

But the blog list then went from 411 to 501 KB. The template also prefetches every link that comes into view
(`prefetch: { prefetchAll: true, defaultStrategy: 'viewport' }`), and each of those pages now carries its own copy of
the CSS: five prefetched pages, about 18 KB more each. With `defaultStrategy: 'hover'` a page is prefetched when a visitor
points at its link, and the blog list came to 347 KB.

The trade: on a phone there is no hover, so there most pages are no longer downloaded ahead of the tap. If your visitors
click through many pages, keep `'viewport'` and leave the CSS in its file, where it is cached once.

### What made no difference

- **Astro's prefetch scripts.** `page.<hash>.js` (47 bytes) imports `prefetch.<hash>.js` (2.5 KB). Lighthouse calls that a
  chain, and vitalsfix ranked it 1st or 2nd on all six pages. In one file, no number moved.
- **`fetchpriority="high"`** on the first picture. The pictures are plain `<img>` tags near the top of the HTML, which the
  browser finds at once anyway.
- **`crossorigin` on the preconnect.** The template opens an early connection to `images.unsplash.com` without
  `crossorigin`, while its pictures are requested with it. That looks like a wasted connection, but in 5 loads each way
  the first picture took the same time to connect (43 to 49 ms) with and without it.

## Does it still look the same?

`vitalsfix look --sitemap http://localhost:4701 --limit 5` noted five pages of the original build on a phone and a desktop.
Compared with build 4, every text and picture on all five had the same place, size and color.

## Not fixed

- **Images a little bigger than they need to be**: 5 to 52 KB per page, on photos from Unsplash.
- **Caching**: `npx serve` sends no cache headers; the template has a `_headers` file for hosts that read one.

## What vitalsfix got wrong, fixed in this run

1. Astro's prefetch scripts stood at the top of the list. They are now marked "only Astro's link prefetching" and ranked
   last.
2. `look` said the home page had changed when it had not: its numbers count up when they are scrolled to, and one was
   caught at "1.6K" on the way. `look` now waits until the page stops changing.
3. `--sitemap http://localhost:4701` said "No sitemap found" when the server had not started yet. It now says that nothing
   is answering.
