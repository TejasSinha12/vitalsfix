# Example: gatsby-starter-blog (Gatsby starter)

A real run of vitalsfix on [gatsby-starter-blog](https://github.com/gatsbyjs/gatsby-starter-blog), the official Gatsby
blog starter (Gatsby 5.14), at commit `d750522` (2026-05-11). Measured on 2026-12-07 with vitalsfix and Lighthouse
13.6.0, phone settings, median of 5 runs, against the production build (`npx gatsby build`, then
`npx gatsby serve -H 127.0.0.1 -p 9000`).

Both pages measured, the home page and the first post, scored **100** before any change. vitalsfix still found a real
win: **the first paint and LCP came 150 ms sooner on both pages**, and the home page HTML went from 52 KB to 18 KB.

## Before

```
$ npx vitalsfix audit http://127.0.0.1:9000/ http://127.0.0.1:9000/hello-world/ --runs 5 --out .vitalsfix/before

  Page         Score      LCP     CLS      TBT    Weight  Problems
  home           100   751 ms   0.044     0 ms    166 KB  3
  hello-world    100   778 ms   0.003     0 ms    227 KB  4

On several pages, so probably in the shared layout (one fix covers them all)
  - Files wait on other files before they start loading (2 of 2 pages)  fix: vitalsfix recipe request-chains
  - Images are bigger than they need to be (2 of 2 pages)  fix: vitalsfix recipe images
  - Most of the CSS sent is never used (2 of 2 pages)  fix: vitalsfix recipe unused-code
```

The unused CSS on the home page:

```
  3. Most of the CSS sent is never used (Est savings of 22 KiB)
       fix: vitalsfix recipe unused-code
       - @font-face{font-display:swap;font-family:Montserrat Variable;font-style:normal;font-weight:100 900; … } … 21.8 KB wasted
```

That line is CSS text, not a file: the CSS is inside the page itself. vitalsfix now prints it as "CSS inlined in the
page's <style> tag, sent again with every page: @font-face{...}".

## Fix 1: font CSS for every language, and a font that never loaded

Gatsby puts the site's global CSS into a `<style>` tag in **every page's HTML**. The starter imports two Fontsource
packages in `gatsby-browser.js`:

```js
import "@fontsource-variable/montserrat"
import "@fontsource/merriweather"
```

Each default import brings `@font-face` rules for every language the font supports (Cyrillic, Greek, Vietnamese,
Latin Extended...). Those rules were **34 KB of the 52 KB home page HTML**.

Looking closer found a second problem: `src/style.css` asks for `"MontserratVariable"`, but Fontsource v5 names the
font `"Montserrat Variable"` (with a space). The names don't match, so the headings were never drawn in Montserrat.
In the browser, `[...document.fonts].filter(f => f.status === "loaded")` listed only Merriweather, and no Montserrat
file was downloaded. Its CSS was still sent with every page.

The change keeps the site looking exactly as it did (checked in the browser: same fonts loaded, same computed font for
the body and headings):

```js
// Montserrat removed: style.css asks for "MontserratVariable", which matches no @font-face, so it never loaded
import "@fontsource/merriweather/latin-400.css"
```

```
$ npx vitalsfix compare .vitalsfix/before .vitalsfix/after   (shortened)

home
  First paint            751 ms ->   602 ms  -149 ms
  Largest paint (LCP)    751 ms ->   602 ms  -149 ms
  Page weight            166 KB ->   143 KB  -23.7 KB
Fixed:
  - Most of the CSS sent is never used (unused-css-rules)

hello-world
  First paint            778 ms ->   628 ms  -150 ms
  Largest paint (LCP)    778 ms ->   628 ms  -150 ms
  Page weight            227 KB ->   203 KB  -23.8 KB
Fixed:
  - Most of the CSS sent is never used (unused-css-rules)
```

The HTML is downloaded before anything can be drawn, so making it smaller made the whole page show sooner. If a site
needs other languages, import those subsets too (`latin-ext-400.css` and so on), or fix the font name instead of
removing the import if the design wants Montserrat.

## Fix 2: WebP for Markdown images

The post's photo is handled by `gatsby-remark-images`, which makes resized JPEGs only. One option adds WebP versions in
a `<picture>`:

```js
// gatsby-config.js, gatsby-remark-images options
maxWidth: 630,
withWebp: true,
```

```
hello-world
  Largest paint (LCP)    628 ms ->   627 ms  same
  Page weight            203 KB ->   190 KB  -13.1 KB
```

13 KB less to download on the post, no change in time: the photo is below the first screen. Lighthouse still says
24 KB could be saved on that image (it's sent wider than a phone needs), so this one is only partly fixed.

## After both fixes

| Page | Score | LCP | Page weight |
| --- | --- | --- | --- |
| home | 100 -> 100 | 751 ms -> 602 ms | 166 KB -> 143 KB |
| hello-world | 100 -> 100 | 778 ms -> 627 ms | 227 KB -> 190 KB |

Not changed: the home page's CLS of 0.044 (under the 0.1 limit, from the text font swapping in), a 4.9 KB saving on
the 50 px profile picture, and a sample image in the post that points to an outside placeholder service with no
width and height.

## What vitalsfix learned from this site
- Request chains that only lead to the web app manifest (`manifest.webmanifest`) are no longer reported: nothing waits
  on the manifest to draw. On this site the chain now shown is the font, which is found from the inlined CSS.
- Unused CSS inside a `<style>` tag is named as such, instead of printing the CSS text as if it were a file.
- The fonts recipe says to import only the subsets and weights you use, and to check the `font-family` name matches
  the `@font-face` name. The unused-code recipe explains CSS inlined into every page.
- Gatsby's dev server (`gatsby develop`) is now recognised, so measuring it by mistake shows a warning.
