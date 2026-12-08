# Example: Next.js blog starter (blog-starter)

A real run of vitalsfix on Next.js's official blog example, made with
`npx create-next-app@latest --example blog-starter` (Next.js 16.5.1, App Router, Tailwind 3) on 2026-12-08. Measured
the same day with vitalsfix and Lighthouse 13.6.0, phone settings, median of 5 runs, against the production server
(`next build`, then `next start`). Two pages: the home page and the post `/posts/hello-world`.

Both pages already scored 100. Two changes still made the first paint **150 to 250 ms sooner** and the pages
**28 to 41 KB smaller**.

## Before

```
$ npx vitalsfix audit http://127.0.0.1:9302/ http://127.0.0.1:9302/posts/hello-world --runs 5 --out .vitalsfix/before

2 pages

  Page               Score      LCP     CLS      TBT    Weight  Problems
  home                 100   755 ms   0.003     6 ms    273 KB  5
  posts-hello-world    100   905 ms   0.001     9 ms    251 KB  5

On several pages, so probably in the shared layout (one fix covers them all)
  - Files wait on other files before they start loading (2 of 2 pages)  fix: vitalsfix recipe request-chains
  - Scripts and styles block the page from showing (2 of 2 pages)  fix: vitalsfix recipe render-blocking
  - Images are bigger than they need to be (2 of 2 pages)  fix: vitalsfix recipe images
  - Modern browsers are sent old-browser JavaScript they don't need (2 of 2 pages)  fix: vitalsfix recipe modern-javascript
  - Most of the JavaScript sent is never used (2 of 2 pages)  fix: vitalsfix recipe unused-code
```

On the post page, the details showed two stylesheets holding back the first paint:

```
  1. Scripts and styles block the page from showing (Est savings of 300 ms)
       fix: vitalsfix recipe render-blocking
       - http://127.0.0.1:9302/_next/static/chunks/0n9qlgtj5969m.css 152 ms lost
       - http://127.0.0.1:9302/_next/static/chunks/0b-ssfucha9_-.css 302 ms lost
```

The first is the Tailwind CSS every page loads; the second is the CSS module for the post's Markdown
(`markdown-styles.module.css`). The largest element on both pages is text, so it is drawn as soon as the CSS arrives.

## Fix 1: inline the CSS (kept)

Next.js can put the CSS into the HTML instead of linking files, with one line in `next.config.ts`:

```ts
const nextConfig: NextConfig = {
  experimental: { inlineCss: true },
};
```

```
$ npx vitalsfix compare .vitalsfix/before .vitalsfix/inline

home
  First paint            755 ms ->   603 ms  -152 ms
  Page weight            273 KB ->   277 KB  +3.9 KB

posts-hello-world
  First paint            905 ms ->   602 ms  -303 ms
  Page weight            251 KB ->   256 KB  +4.7 KB

Fixed (both pages):
  - Files wait on other files before they start loading (network-dependency-tree-insight)
  - Scripts and styles block the page from showing (render-blocking-insight)
```

The browser no longer waits for a second request before it can draw. The cost: each page got about 4 KB bigger, because the CSS
is sent again inside every page instead of being cached once. That is a good trade for this small Tailwind file; for
a site with hundreds of KB of CSS it may not be, so measure. `inlineCss` is still marked experimental in Next.js 16.

## Fix 2: sizes for the cover images, next/image for the avatars (kept)

The cover images use `next/image` with `width={1300}` and no `sizes`. Without `sizes`, Next.js only offers the image at
1x and 2x of that width, so a phone downloads a picture far wider than its screen. The author avatars are plain
`<img>` tags showing 6 to 7 KB JPEGs at 48 × 48 px.

```tsx
// cover-image.tsx
<Image src={src} alt={`Cover Image for ${title}`} width={1300} height={630} sizes="100vw" ... />

// avatar.tsx
<Image src={picture} width={48} height={48} className="w-12 h-12 rounded-full mr-4" alt={name} />
```

With `sizes`, Next.js lists every width from 640 px up (checked in the page's `srcset`), so the phone can pick one close
to its screen. The avatars get a 48 px and a 96 px version.

```
$ npx vitalsfix compare .vitalsfix/inline .vitalsfix/images

home
  Page weight            277 KB ->   232 KB  -44.7 KB
posts-hello-world
  Page weight            256 KB ->   224 KB  -32.5 KB

Fixed (both pages):
  - Images are bigger than they need to be (image-delivery-insight)
```

No time changed, as expected: the images are not the largest element. On the post page, first paint read 602 ms
before and 649 ms after, and blocking time 39 ms and 78 ms. Blocking time had read 4 ms on a run of an earlier
version of this same change, so these swings are run-to-run noise, not the images.

## Left alone

- **Old-browser JavaScript (14 KB) and unused JavaScript (30 KB):** both are in the same Next.js chunk, which holds
  polyfills (`Array.prototype.at`, `Object.hasOwn`, `Object.fromEntries`...) and framework code. They don't come from
  the starter's own code, and no change was tried for them here.

## After

| | Home before | Home after | Post before | Post after |
| --- | --- | --- | --- | --- |
| Score | 100 | 100 | 100 | 100 |
| First paint / LCP | 755 ms | 606 ms | 905 ms | 649 ms |
| Page weight | 273 KB | 232 KB | 251 KB | 224 KB |

## What vitalsfix learned from this app
- The render-blocking recipe now names Next.js's `inlineCss` option, with these numbers and its cost.
- The images recipe now says to add `sizes` to `next/image` even for full-width images: without it, a phone gets the
  2x version of the `width` you gave.
