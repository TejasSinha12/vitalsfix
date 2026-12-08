# Example: Nuxt starter (nuxi init, minimal template)

A real run of vitalsfix on the app made by `npx nuxi@latest init --template minimal` (Nuxt 4.7.1, Nitro 2.14.0) on
2026-12-08: the Nuxt welcome page. Measured the same day with vitalsfix and Lighthouse 13.6.0, phone settings, median
of 5 runs, against Nuxt's own production server (`nuxt build`, then `node .output/server/index.mjs`), which is what
many Nuxt apps run in production behind a host or a container.

The page already scored 100. Two lines of config made it **66% smaller (183 KB to 62 KB)** and showed it **140 ms
sooner**.

## Before

```
$ npx vitalsfix audit http://localhost:9322/ --runs 5 --out .vitalsfix/before.json

vitalsfix http://localhost:9322/ (mobile, Nuxt project)
Score 100/100

  First paint          800 ms
  Largest paint (LCP)  800 ms
  Page weight          183 KB

2 things to fix, biggest first
  1. The server is slow to send the page (Est savings of 18 KiB)
       fix: vitalsfix recipe server
       - No compression applied
  2. Most of the JavaScript sent is never used (Est savings of 53 KiB)
       fix: vitalsfix recipe unused-code
       - http://localhost:9322/_nuxt/B5L5Shfr.js 52.7 KB wasted
```

Nuxt's server sends both the HTML and the JavaScript uncompressed (`curl -I -H "accept-encoding: gzip, br"` showed no
`content-encoding`). The files in `/_nuxt/` do get a one-year cache, so this hurts first visits.

## Fix 1: compress the files at build time (kept)

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  nitro: { compressPublicAssets: true },
})
```

The build now writes a `.br` and a `.gz` copy of every file in `.output/public`, and the server sends them to browsers
that accept them (the JavaScript now came with `content-encoding: br`).

```
$ npx vitalsfix compare .vitalsfix/before.json .vitalsfix/compressed.json

  First paint            800 ms ->   795 ms  same
  Page weight            183 KB ->  81.7 KB  -102 KB

Fixed:
  - Most of the JavaScript sent is never used (unused-javascript)
```

The "unused JavaScript" problem went away because the same unused code is now much smaller to download; the code
itself didn't change. Time didn't move: on a fast local connection the JavaScript isn't what holds back the first paint.
The HTML was still uncompressed, because Nuxt renders it on each request and `compressPublicAssets` only covers files
that exist at build time.

## Fix 2: prerender the page (kept)

The welcome page is the same for everyone, so it can be built once:

```ts
export default defineNuxtConfig({
  nitro: { compressPublicAssets: true },
  routeRules: { '/': { prerender: true } },
})
```

The build now writes `index.html` (and its `.br` and `.gz`) into `.output/public`, and the server sends the compressed
file instead of rendering the page.

```
$ npx vitalsfix compare .vitalsfix/compressed.json .vitalsfix/prerender.json

  First paint            795 ms ->   660 ms  -135 ms
  Page weight           81.7 KB ->  62.1 KB  -19.6 KB

Fixed:
  - The server is slow to send the page (document-latency-insight)
```

Nothing is left to fix: "Nothing slow found. This page is in good shape."

Prerendering only suits pages that are the same for every visitor (home, blog posts, docs). For pages that change, use
`swr: 60` in `routeRules` instead, and compress the HTML in front of Nuxt (most hosts and CDNs do it for you; check with
the `curl` above).

## After

| | Before | After |
| --- | --- | --- |
| Score | 100 | 100 |
| First paint / LCP | 800 ms | 660 ms |
| Page weight | 183 KB | 62.1 KB |

## What vitalsfix learned from this app
- The server recipe now says Nuxt's own server doesn't compress, with `compressPublicAssets` and these numbers.
- Checked for real that the dev servers of Nuxt 4, Astro 7 and SvelteKit 3 are caught (SvelteKit's wasn't before).
