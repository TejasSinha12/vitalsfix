# Example: Fuwari (Astro)

A real run of vitalsfix on [saicaca/fuwari](https://github.com/saicaca/fuwari), a popular Astro blog theme (Astro
5.13, Svelte, Tailwind, Swup page transitions, Pagefind search), at commit `6d39b0d`. The theme is a full site with
its demo posts. It was built with `pnpm build` and served with `npx serve`. Measured on 2026-12-21 with vitalsfix and
Lighthouse 13.6.0, phone settings, on `127.0.0.1`.

Fuwari is already fast: every page scored 100 as built, except a post whose largest element in some runs was a
GitHub repository card that a script fills in from `api.github.com`.

## The audit

```
$ npx vitalsfix audit http://127.0.0.1:4321/ http://127.0.0.1:4321/posts/markdown-extended/ --runs 3

vitalsfix http://127.0.0.1:4321/ (mobile)
Score 100/100

  First paint          1.2 s
  Largest paint (LCP)  1.2 s
  Page weight          429 KB

8 things to fix, biggest first
  1. Scripts and styles block the page from showing (Est savings of 590 ms)
       - http://127.0.0.1:4321/_astro/_page_.ZlghMKVQ.css 604 ms lost
       - http://127.0.0.1:4321/_astro/_page_.DpTWXJf8.css 604 ms lost
       - http://127.0.0.1:4321/_astro/about.BtniRLn_.css 304 ms lost
  ...
  4. Files wait on other files before they start loading
       - http://127.0.0.1:4321/_astro/LightDarkSwitch.C4ULN93C.js
       - http://127.0.0.1:4321/_astro/Icon.D1kTP2rD.js
       - https://api.iconify.design/material-symbols.json?icons=dark-mode-outline-rounded%2C... (icons fetched from Iconify's API after the scripts run: bundle the icons the site uses)
  ...
  8. Animations make the browser redraw the page on every frame (only color, corner or visibility changes: cheap, fix last)
       - div.os-scrollbar > div.os-scrollbar-track > div.os-scrollbar-handle: Unsupported CSS Property: clear (no size on screen)
```

(Shortened.) Four things in that output are new from this run; see the end.

## Three fixes, measured twice

Each fix was made in the clone, on top of the one before. Each build was measured with 5 runs, once in order and
once in reverse order (the last build first, then the one before it).

| Build | Home page | Post with the GitHub card | Another post (guide) |
|---|---|---|---|
| 0. As built | 100 / 100, LCP 1.2 / 1.4 s | 91 / 100, LCP 3.5 / 1.5 s; runs 1.5 to 3.9 s | LCP 1.5 s |
| 1. + icons in the bundle | 100, LCP 1.2 s | (no change to this page) | |
| 2. + GitHub card filled at build time | 100 / 100, LCP 1.2 / 1.4 s | 100 / 100 / 100, LCP 1.5 s; every run 1.5 s | 100, LCP 1.5 s |
| 3. + all CSS in the HTML | 100 / 100, LCP 0.92 / 0.92 s | 100 / 100, LCP 1.1 / 1.1 s | 100, LCP 1.1 s |

Build 0's second number for the card post is not a better page: its median landed on a run where the card was not
the largest element. vitalsfix said so both times ("the 5 runs disagreed ... the largest element was not the same in
every run"). Build 2 was measured a third time, before build 3. In builds 2 and 3, a single run in some rounds gave LCP
3.0 to 3.8 s on the same element as the other runs (the site's name in the navbar): the machine, not the page.

### 1. The icons, from the bundle instead of Iconify's API

Fuwari's Svelte components use `<Icon icon="material-symbols:search" />` from `@iconify/svelte`, which asks
`api.iconify.design` for the icons after the component's scripts have loaded. A small script took the six icons the
components use from the `@iconify-json/material-symbols` and `@iconify-json/fa6-solid` packages (already installed)
with `getIcons()` from `@iconify/utils`, and wrote them to `src/icons-offline.ts`, a 3 KB file that calls
`addCollection(...)`. Each component that uses `Icon` imports it.

The request to Iconify left every page. No number moved (the icons are small and nothing on the first screen waited
on them), so this one is for not depending on another company's server, not for the score.

### 2. The GitHub card, filled when the site is built

`::github{repo="owner/repo"}` in a post becomes a card with placeholder text and an inline script that fetches the
repository from `api.github.com` in the reader's browser, then writes in the description, stars and avatar. In 2 or
3 of 5 runs the card's text or avatar was the page's largest element, and LCP was 3.2 to 3.9 s instead of 1.5 s.

A rehype plugin added after `rehype-components` in `astro.config.mjs` now does the fetch at build time: it finds each
`a.card-github`, fetches the repository, writes the text into the card, removes the `fetch-waiting` class and drops
the script. Filling the text alone was not enough: the avatar, still loaded from `avatars.githubusercontent.com`,
kept LCP at 3.2 s in 3 of 5 runs (with a heading as the largest element). Putting the 64 px avatar in the page as a
data URL (2.4 KB) made all 15 runs of the three rounds 1.5 s. The page went from 360 to 333 KB.

GitHub's API allows 60 requests an hour without a token. A site with many cards should send a `GITHUB_TOKEN` in the
build's fetch, and keep the script when the fetch fails (the plugin skips cards it could not fetch).

### 3. All CSS in the HTML

Every page links 5 CSS files from `_astro/`, and render-blocking was the first finding on each page. Astro only puts
CSS files under 4 KB in the HTML. `build: { inlineStylesheets: "always" }` in `astro.config.mjs` puts all of it there:
first paint and LCP went from 1.2-1.4 s to 0.92 s on the home page and from 1.5 s to 1.1 s on both posts, in both
rounds.

The cost: each page's HTML went from 14-16 KB to 65-68 KB (gzip), and that CSS is sent again with every page instead
of being cached once. For a blog where most visitors read one post, that is a good trade. For a site where people
click through many pages, measure a second page too.

## Not fixed

- **Images bigger than they need to be** (129 KB on the home page's cover) and **caching** (`npx serve` sends no
  long cache headers; on a real host, see `vitalsfix recipe caching`): not tried here.
- **Font hinting** in the Roboto files from Fontsource (about 16 KB): the fonts recipe's step 9 covers it.
- **Pagefind's 30 KB script**, loaded on every page for the search box: loading it on the first focus of the search
  field would fix the unused JavaScript, not tried.

## What vitalsfix got wrong or missed, fixed in this run

1. The chain to Iconify's API was the 4th file of a 4-file chain on the post, and the report printed only the first 3.
   A chain longer than 3 now prints its first file, how many are left out, and its last two.
2. Nothing said that the end of the chain was a request a script makes to another server's API. Those steps are now
   marked: "icons fetched from Iconify's API" or "data a script fetches from another server".
3. The GitHub card's one-time transitions of its color and rounded corners ranked as a real animation problem.
   Transitions of colors and corners are now "cheap, fix last", like color transitions already were.
4. Fuwari's scrollbar handle, hidden at 0 by 0 px, was listed as an animation problem on every page. A row on an
   element with no size on screen is now marked so and counts as cheap.

Two Lighthouse runs out of about 110 failed with "The page did not paint any content" (NO_FCP) on pages that loaded
fine, and each threw away the whole audit. A run that fails that way is now tried once more.
