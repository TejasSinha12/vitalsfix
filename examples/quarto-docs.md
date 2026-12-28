# Example: Quarto's own docs (Quarto)

[Quarto](https://quarto.org) makes websites, books and reports from Markdown and Jupyter notebooks. This was measured on two pages of
its own docs ([quarto-dev/quarto-web](https://github.com/quarto-dev/quarto-web), commit 1079430), and on a new site from
`quarto create project website`, all rendered with Quarto 1.11.10 and served with `npx serve`. Phone settings, 3 runs each, in two or three
rounds. The numbers are medians; where rounds differ, both are shown.

| Page | | Score | First paint and LCP | Weight |
|---|---|---|---|---|
| Home page | As it is | 74 / 77 | 3.9 s / 3.6 s | 2.1 MB |
| | **Fixed** | **92** | **2.0 s** | 2.1 MB |
| Markdown Basics (math, a diagram) | As it is | 47 / 46 | 7.4 s | 1.9 MB |
| | **Fixed** | **85** | **2.0 s** | 1.9 MB |
| A new Quarto site | As it is | 89 | 3.0 s | 228 KB |
| | **Fixed** | **98** | **2.0 s** | 228 KB |

`vitalsfix look` found every text and picture of the two docs pages in the same place, size and color, on a phone and a desktop. Search (on
the new site), the light/dark button, tabs, icons, math and the diagram worked as before, with no errors.

## What was changed

1. **Scripts wait for the page.** Quarto links its scripts in the `<head>` without `defer`. On a page with a diagram one of them is
   Mermaid, 738 KB. A short script that Quarto runs after each render adds `defer`. By itself: Markdown Basics 47 to 76-78, LCP 7.4 s to
   3.0 s; home page 74 to 83; new site 89 to 95.
2. **The theme's font doesn't hold back the text.** The `cosmo` theme imports Source Sans Pro from Google inside its stylesheet, so
   the page waits for a second server. The same font, linked in the HTML without blocking: new site 95 to 97.
3. **Neither does the icons' stylesheet.** New site 97 to 98, LCP 2.1 s to 2.0 s in all three runs.

The docs also load a badge script of their own from another server in the `<head>`. It got `defer` as well.

## Pictures

vitalsfix found 419 KB of pictures in closed tabs on the home page. With `loading="lazy"` on every picture the page went from 2,122 KB to
1,700 KB and Markdown Basics from 1,976 KB to 1,849 KB. Scores and LCP stayed the same, so this is not in the table; it saves
visitors' data.

## Tried, no difference

Loading the dark theme's stylesheet (69 KB compressed) only for visitors in dark mode: LCP 2.97 s with it and 2.82 s without on Markdown Basics,
2.90 s and 2.97 s on the home page. That is within the difference between runs.

## Still open

Both docs pages move while they load (CLS 0.14 and 0.19, the same before and after), which keeps them from a higher score. The audit
names pictures without a size and the web font. That wasn't fixed here.

The steps are in `vitalsfix recipe render-blocking --framework quarto`, and in the `fonts` and `images` recipes.
