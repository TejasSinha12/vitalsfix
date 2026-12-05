# Example: eleventy-base-blog (Eleventy starter)

A real run of vitalsfix on [eleventy-base-blog](https://github.com/11ty/eleventy-base-blog), the official Eleventy
blog starter, at commit `abe400c` (2026-12-01). Measured on 2026-12-05 with vitalsfix and Lighthouse 13.6.0, phone
settings, median of 5 runs, against the production build (`npx @11ty/eleventy`, then `npx serve _site -l 8091`) on
`localhost`.

This is the first example measured with several pages in one audit. The starter is small and well built: all three
pages scored **100** before any change. vitalsfix still found one real fix, and one that only looks like a fix.

## Three pages at once

```
$ npx vitalsfix audit http://127.0.0.1:8091/ http://127.0.0.1:8091/blog/fourthpost/ http://127.0.0.1:8091/blog/firstpost/ --runs 5 --out .vitalsfix/before

3 pages

  Page             Score      LCP     CLS      TBT    Weight  Problems
  home               100   624 ms   0.000     0 ms      9 KB  2
  blog-fourthpost    100    1.1 s   0.000     0 ms     30 KB  3
  blog-firstpost     100   602 ms   0.000     2 ms     10 KB  2

On several pages, so probably in the shared layout (one fix covers them all)
  - Files wait on other files before they start loading (3 of 3 pages)  fix: vitalsfix recipe request-chains
  - Files are not cached, so every visit downloads them again (3 of 3 pages)  fix: vitalsfix recipe caching
```

The "not cached" problem comes from the local test server (`npx serve` sends no long cache headers); on a real host
the starter's hashed `/dist/` files should get a one-year header, as the caching recipe says. The other two are below.

## The fix: the post's image was lazy-loaded

The post page with an image had a problem the other pages didn't:

```
  LCP element          main#main > heading-anchors > picture > img
  1. The biggest element on screen starts loading too late
       fix: vitalsfix recipe lcp-image
       - fetchpriority=high should be applied
       - LCP resources shouldn’t use loading=lazy
```

The starter sets up the `eleventy-img` transform with `loading: "lazy"` for every image. That is a good default for
images further down, but on a phone this image is the biggest thing on the first screen, so the browser waited to
load it. Attributes written on the tag win over the plugin's defaults, so the fix is one line in the post's Markdown:

```html
<img src="./possum.png" loading="eager" fetchpriority="high" alt="...">
```

```
$ npx vitalsfix compare .vitalsfix/before/blog-fourthpost.json .vitalsfix/after.json
Score 100 -> 100 ±0

  First paint            601 ms ->   602 ms  same
  Largest paint (LCP)     1.1 s ->   904 ms  -148 ms
  Blocking time            0 ms ->     0 ms  same
  Layout shift (CLS)      0.000 ->    0.000  same
  Speed index            601 ms ->   602 ms  same
  Page weight             30 KB ->    30 KB  same

Fixed: lcp-discovery-insight
```

**LCP on the post page went from 1,052 ms to 904 ms (14% faster)**, median of 5 runs each. The score was already 100,
so the time is where the win shows. Only posts whose first screen shows an image are affected.

## Tried and not kept: inlining the small script

The request chain on every page is one 2 KB `type="module"` script the layout loads from `/dist/`. With the bundle
plugin it can be put into the page instead (`<script type="module">{% getBundle "js" %}</script>`). Measured on all
three pages, 5 runs each, with vitalsfix's new folder compare:

```
$ npx vitalsfix compare .vitalsfix/before .vitalsfix/after

3 pages compared
  blog-firstpost   100 -> 100 ±0
  blog-fourthpost  100 -> 100 ±0
  home             100 -> 100 ±0

No page got slower.
```

Both shared problems were gone from the report, but no number moved: first paint and LCP stayed the same on the home
page and the first post (the post page's LCP gain is the image fix above), and every page got about 1.4 KB bigger
because the script is now inside each page instead of being cached once. A module script never holds back the first
paint, so this chain wasn't costing anything. It was not kept, and the request-chains recipe now says not to chase
chains like this one.

## What vitalsfix learned from this site
- `vitalsfix audit` takes several pages and shows a table plus the problems they share, and `compare` takes two
  folders and compares page by page.
- Eleventy is detected (`@11ty/eleventy` in package.json) and gets its own fixes plus the plain HTML ones; `init`
  prints `npx @11ty/eleventy && npx serve _site` as the production command.
- The `lcp-image` recipe names the `eleventy-img` lazy-loading default; `request-chains` warns against inlining a
  small module script just to clear the check.
