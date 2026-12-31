# Example: a docs site made with Docsify

[l-hammer/You-need-to-know-css](https://github.com/l-hammer/You-need-to-know-css) (commit a278733, Docsify 4.6.6, 52 pages with live demos), served
with `npx serve` on 2026-12-31: there is nothing to build. Phone settings, Lighthouse 13, medians of 3 runs, home page.

| | Score | First paint | LCP | CLS | Weight |
|---|---|---|---|---|---|
| As it is | 39-40 | 2.0 s | 9.1 s | 0.59 | 1.9 MB |
| **Fixed** | **83-84** | **1.4 s** | **4.0 s** | **0.09** | **0.7 MB** |

These were measured with the connection slowed for real (`--throttled`), as for every page that JavaScript draws, in two rounds. With Lighthouse's usual calculated times it went from
48 to 84 and LCP from 7.4 to 3.7 s.

Docsify sends one almost empty HTML file. Its scripts then download the page as Markdown and draw it, so everything on the page waits for them.

## Step by step

Each line includes the ones above it. The first four are from one round, the last two from another; the versions in both gave the same score within a point or two.

| Step | Score | LCP |
|---|---|---|
| As it is | 39 | 9.1 s |
| The search box waits until someone uses it | 41 | 8.8 s |
| Babel only on the pages that need it | 43 | 7.6 s |
| The Markdown is asked for at once, the fonts with a `<link>` | 47 | 7.2 s |
| Pictures in the size they are shown, comments when the reader gets there | 65 | 4.0 s |
| Nothing jumps when the page is drawn | 83 | 4.0 s |

- **The page jumped by 40% of the screen.** Docsify's theme gives the word "Loading..." a margin of `40vh`, which goes away when the real page is
  drawn. The audit said *body.ready.sticky moved 329 px up right after a script added ...*. This alone was 0.40 of the CLS. The site has its own copy of an
  older theme, so the rule needs `div`:
  ```css
  div#app { margin: 0; padding-top: 40vh; }
  ```
  The badges below the title have no size and moved the rest: `height="20"` on each.
- **Babel, 791 KB (206 KB compressed), was on every page** for the live demos, and only 9 of 52 pages have one that needs it. A small plugin now loads it
  there: `vitalsfix recipe unused-code --framework docsify`.
- **The logo is the largest element:** a PNG of 1024 pixels shown at 152. As a WebP of 304 pixels it went from 82 to 9 KB.
- **One contributor's picture was 273 KB, shown at 29 pixels.** GitHub's avatars take the size in their address: `?s=58`.
- **The search box downloaded all 52 pages** on every first visit. Now it does so when someone clicks into it. That saved 80 KB and 49 requests, and
  almost nothing in the score.

## Don't add `defer` to Docsify's scripts

That is the usual advice for scripts, and the first version of this example had it. The score was 90, because the search box was gone: Docsify starts
as soon as the HTML has been read, and its plugins had not arrived yet. No error said so. The search box, a demo with Babel and the comments were then
opened in a browser on the original and on the fixed version, and worked the same.

`vitalsfix look` found every text and picture of the home page and of a page with a demo in the same place, size and color, on a phone and a desktop,
except the comments at the end, which now load when the reader gets there.
