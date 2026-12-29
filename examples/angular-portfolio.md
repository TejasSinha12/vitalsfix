# Example: a portfolio drawn by JavaScript (Angular)

[barbaracalderon/angular-portfolio-app](https://github.com/barbaracalderon/angular-portfolio-app) (commit 6abe09b, Angular 21 with Angular
Material and Bootstrap), built with `ng build` and served with `npx serve` on 2026-12-29. Phone settings, Lighthouse 13, 3 runs each; the
numbers are medians.

Measured with `--throttled`, which slows Chrome's connection and processor down for real:

| Page | | Score | First paint | LCP | CLS | Weight |
|---|---|---|---|---|---|---|
| Home | As it is | 88 | 3.1 s | 3.1 s | 0.001 | 486 KB |
| | **Fixed** | **100** | **0.7 s** | **0.7 s** | 0.001 | 401 KB |
| About (three photos) | As it is | 88 | 3.1 s | 3.1 s | 0.027 | 2.9 MB |
| | **Fixed** | **95** | **0.7 s** | 2.9 s | 0 | 458 KB |

On the About page the text is there after 0.7 s. The LCP of 2.9 s is the same paragraph, drawn again a hair larger (26,680 instead of
26,676 square pixels) while Angular starts, which Chrome counts as a new largest element.

`vitalsfix look` found every text and picture of four pages in the same place, size and color. The fifth, the home page, types a text
letter by letter, so two looks at it always differ. That effect, the menu and the project dialogs work as before.

## The calculated times said the opposite

By default Lighthouse loads the page at full speed and calculates what a slow phone would see. For this page, which JavaScript draws, that
left out the wait for the scripts. The home page after each step:

| | LCP, calculated | LCP with `--throttled` |
|---|---|---|
| As it is | 1.6 s | 3.1 s |
| Icon stylesheets from the site itself | 0.6 s | 3.1 s |
| Prerendered, with a file per route | 3.0 s | 0.7 s |

The step that helped visitors most looked like the worst one. Since this run, vitalsfix says when a page is drawn by JavaScript that its
calculated times can be too good, and `compare` no longer says to undo such a change.

## What was changed

1. **Prerendering**, with `@angular/ssr` and `"outputMode": "static"`: every page is a finished HTML file. First paint 3.1 s to 0.7 s.
   - The build first stopped with "The operation was aborted due to timeout": the typing effect is a timer that never ends. It now starts
     in `afterNextRender`, which only runs in the browser. That callback runs outside Angular's zone, where changing a plain
     field no longer updated the page (the effect stopped after one letter), so the text is a signal now.
2. **A file per route** (`loadComponent`): about 100 KB less on every page. Alone, it made the prerendered page jump: Angular
   emptied the page while the route's file loaded, and CLS went from 0.027 to 0.097. `withEnabledBlockingInitialNavigation()` in
   `provideRouter` keeps the HTML until the file is there: CLS 0.
3. **Font Awesome's and Devicon's stylesheets** come from npm packages listed under `styles` in angular.json, instead of two `<link>`s to
   other servers. `ng build` then loads them without blocking the page. With a slowed connection this made no difference by itself.
4. **Photos** as WebP in two sizes with `srcset`, `width` and `height`, and `loading="lazy"` on the two further down: 2.9 MB to 458 KB on
   the About page.

The steps are in `vitalsfix recipe client-rendering --framework angular`, and in the `unused-code`, `render-blocking` and `images` recipes.
