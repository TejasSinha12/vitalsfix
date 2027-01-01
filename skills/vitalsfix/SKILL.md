---
name: vitalsfix
description: Make a website faster and prove it. Use when the user asks to speed up a site or page, improve the Lighthouse or PageSpeed score, fix Core Web Vitals (LCP, CLS, INP), or reduce page weight. Measures with Lighthouse, fixes the biggest problems one at a time, and keeps a fix only if the score proves it helped.
---

# vitalsfix: make the site fast, and prove every fix

You measure the page, fix the biggest problem, measure again, and keep the change only if it helped. Never claim a
speed-up you didn't measure.

## 1. Measure the real thing
- Find how the project builds and serves itself (package.json scripts, framework). **Measure a production build**
  (`npm run build && npm run preview`, `next build && next start`, ...), never a dev server: dev servers are slow on
  purpose and the numbers mean nothing.
- If the user gave a deployed URL, you can measure that too, but code fixes are checked on the local production build.
- Baseline, three runs for a stable number:
  `npx vitalsfix audit <url> --runs 3 --out .vitalsfix/before.json`
- Note how the page looks now: `npx vitalsfix look <url>` (saved to `.vitalsfix/look.json`). For several pages:
  `npx vitalsfix look --sitemap <url> --limit 5` (or `--pages pages.txt`), saved to the folder `.vitalsfix/look`.
- If the user cares about more than one page (home, a blog post, a product page), measure them together:
  `npx vitalsfix audit <url1> <url2> <url3> --runs 3 --out .vitalsfix/before` (a folder, one report per page). Fix
  the problems listed **on several pages** first: they come from the shared layout, so one change fixes every page.
  Then measure into `.vitalsfix/after` and `npx vitalsfix compare .vitalsfix/before .vitalsfix/after`: it fails if
  any page got slower. Exit code 2 with "Could not be measured" means a page failed to load: the others are saved, so
  look into that page, then measure again.
- If the user wants "the whole site" checked and the build has a sitemap, let vitalsfix pick the pages:
  `npx vitalsfix audit --sitemap <url> --limit 5 --runs 3 --out .vitalsfix/before` (give the sitemap's full address if
  it isn't found). It measures the
  sitemap's pages on the local server even when the sitemap lists the production domain, and spreads them over the
  site's sections (home, one blog post, one docs page...); `--only /blog/` and `--skip /tag/` choose among them. For a fixed list, write the paths in a file (one per line)
  and use `npx vitalsfix audit <url> --pages pages.txt`. Use the same command for the "after" run so the same pages
  are compared.

## 2. Fix the biggest problem first
- The audit lists problems biggest first, each with a recipe. Read the recipe before changing anything:
  `npx vitalsfix recipe <name>`
  Run it from the project folder: it detects the framework and shows only its fixes. If it guesses wrong, add
  `--framework <next|nuxt|astro|sveltekit|gatsby|docusaurus|react-router|tanstack-start|vitepress|vuepress|angular|analog|vite|cra|eleventy|hugo|zola|jekyll|hexo|mkdocs|zensical|sphinx|pelican|mdbook|quarto|wordpress|html>`, or `--all` to see
  every framework.
- If LCP is the problem, the audit also says where the LCP time goes (server, waiting to start, downloading,
  drawing) and which recipe shortens the longest part. Start there, unless it warns that the shares come from the
  real load on this machine and the simulated LCP is far slower: then start with the biggest problems in the list.
- If it says the LCP element is **not in the HTML the server sends**, JavaScript draws it (a single-page app). Image
  and CSS fixes won't help much; read `npx vitalsfix recipe client-rendering` first. Measure such a page with
  `--throttled`, before and after: Lighthouse's calculated times can leave out the wait for the scripts, and then
  prerendering looks like a step back.
- **HTML thrown away** (`hydration-mismatch`): fix this before anything about images or CSS. The finding names a wrongly
  nested element when there is one (a `<p>` or `<div>` inside a `<p>`): change the outer tag in the component that writes it. Otherwise
  look for what differs between server and browser (dates, `typeof window`, `localStorage`). See `npx vitalsfix recipe client-rendering`.
  When it says the HTML's comments are gone, an HTML minifier took them out: turn that option off. Never minify the HTML of a Svelte
  or Angular app in a way that removes comments. Angular then doesn't start, and the score can still be 100, so click something after the fix.
- **A search box that downloads the whole site** (`search-index`, Docsify): make it wait until someone uses it, with the plugin in
  `npx vitalsfix recipe page-weight`. Do it after the bigger problems. Never add `defer` to Docsify's scripts: its plugins would come too late.
- **Prefetched files** (`early-prefetch`): remove prefetch links for files no page uses or that this page already
  loads (it downloads them twice). Keep a prefetch for the next page only if `compare` shows it doesn't slow this one.
- **Old font formats** (`old-font-format`): convert each TTF/OTF/WOFF to WOFF2 (the fonts recipe has the command), keep
  the same file name with `.woff2`, and update the `@font-face` `src` and any preload. Keep the old file if anything
  else reads it (Open Graph image routes can't read WOFF2).
- **Unused preloads** (`unused-preload`): remove a font preload when no text on this page uses the font (often the
  italic or bold file), but only from pages that don't use it: if the tag is in a shared layout, check the other
  pages first, or audit them together. Add `crossorigin` to a font preload that lacks it instead of removing it.
  Problems the audit marks "cheap, fix last" (a link's hover color, a card's corners, an element with no size on
  screen) come after everything else.
- **Text that jumps when web fonts arrive** (the layout-shift finding sent to the fonts recipe, every cause a "Web
  font"): keep `font-display: swap` and add a fallback `@font-face` with the web font's sizes (Capsize prints it,
  fonts recipe step 5), named right after the font in `font-family`. Never add swap without measuring CLS after: on
  beautiful-jekyll swap alone took a post's CLS from 0.004 to 0.116, and the sized fallbacks brought it to 0.002.
  The finding's first line says what the CSS lacks: no sized fallback, one missing for a font, or fallbacks no
  `font-family` list names.
- **A script that moves the page** (the layout-shift finding says "... moved ... right after a script hid ..."): put the
  page in that state in the HTML already, e.g. an inline `style="display: none"` on the element the script hides, and
  show it again in a `<noscript>` stylesheet. Then open and close whatever the script controls to check it still works.
- **A page hidden until it has loaded** (`hidden-until-load`): the fix removes an opening animation, so ask the user
  first. Fix the blocking fonts and any layout shift together with it, then compare: CLS can go up when hidden
  movement becomes visible (on HTML5 UP's Dimension 0.19 to 0.77, then 0.002 with the shift and fonts fixed). That is
  the shift showing, not a reason to undo; find what moves.
- **"The page's address redirects to another one first"**: change the site's own links to the final address, but check
  the redirect exists on the real host too (`npx serve` adds its own for `.html` addresses).
- **Caching** never changes the score, because Lighthouse measures a first visit. Set the headers once where the site is
  hosted, and don't expect `compare` to show it.
- **Icon fonts** (`icon-font`): cut the fonts and the icon CSS to the icons the *built* pages use (fonts recipe step
  6), keeping file names. Build the icon list from the build folder, not the templates, so icons from content and
  config are in it. After, open a page of each kind and check every icon still draws (a missing one is an empty box),
  and tell the user to re-run the step when they add an icon, or add it to the build. With a bundler, prefer SVG
  icons imported one by one. On beautiful-jekyll this took the home page from 85 to 96.
- **Icon scripts** (`icon-script`, e.g. Font Awesome's `all.js`): draw the icons as `<svg>` in the built pages with
  the fonts recipe's step 7 script, using Font Awesome packages at the version the site links, run after every
  build. Read what it prints: icons it couldn't draw stay as `<i>` and need a look by hand, and icons added later by
  the site's own JavaScript need their SVG there. Check a page of each kind after. On Start Bootstrap's Agency this
  took the page from 64 to 82 and the first paint from 4.5 s to 1.5 s.
- **Icon tags that pull in the italic font** (`icon-italic`): add the CSS line the finding gives (`font-style:
  normal` on the icon classes, e.g. `[class^="bi-"], [class*=" bi-"]`), then check in the browser console that no
  italic face is in `[...document.fonts].filter(f => f.status === "loaded")` and the icons still draw. On Start
  Bootstrap's Creative this took the page from 93 to 96.
- **Fonts that hide the text** (`font-display-insight`): set `font-display: swap` in each `@font-face` the finding lists (not
  for icon fonts), then compare CLS too. For a theme's CSS you can't edit, repeat the `@font-face` rules with `swap` in the
  site's own stylesheet, loaded after it. On Scrapy's docs this alone took the page from 82 to 98.
- **Fonts with every language's characters** (`font-characters`): cut them down with the fonts recipe's step 10, keeping the
  characters of every language the site has, not only those on the page you audited. It saves data, and time only while the
  fonts hide the text, so do `font-display` first.
- **Fonts with hinting** (`font-hinting`): remove the hinting from the site's own fonts with the fonts recipe's
  step 9 command (it keeps every character and feature), then check the text still looks right. A WOFF or TTF
  font is written as WOFF2 in the same step (step 9 says how), and the `@font-face` pointed at the new file. On Hugo's Stack
  theme Lato's three files went from 70 KB to 42 KB and the gallery post's LCP from 1.58 s to 1.43 s.
- **A file from a Hugo theme** (a lazy cover image, a Google Fonts link in a head partial): copy it to the same path
  under the site's own `layouts/` folder and change the copy; Hugo uses it instead, and the theme stays as it was.
  On Stack, a copy of the post header partial without `loading="lazy"` took the gallery post from 97 to 100.
- **Icons from Iconify's API** (a request-chain step marked "icons fetched from Iconify's API"): put the icons the
  site uses into the bundle (request-chains recipe, step 6): a small file that calls `addCollection(...)` with them,
  imported where `Icon` is used. Then check in the network panel that no request goes to `api.iconify.design` and
  every icon still draws.
- **Data fetched from another server's API** (marked "data a script fetches from another server"), such as a GitHub
  repository card: when it is the same for every reader, fetch it at build time and write it into the HTML (on
  Astro, a rehype plugin after the one that makes the element), and keep the script for when the build's fetch fails.
  Small images that come with the data (an avatar) can go in the page as a data URL. On Fuwari this took a post's LCP
  from 3.2-3.9 s in some runs to 1.5 s in every run.
- **Astro's own CSS blocking the first paint:** try `build: { inlineStylesheets: "always" }` and measure two pages:
  on Fuwari first paint went from 1.2-1.5 s to 0.92-1.1 s, but each page's HTML grew by about 50 KB (gzip), sent
  again with every page. If `prefetch` uses `'viewport'`, change it to `'hover'` too, or each prefetched page brings the
  CSS again.
- **A docs site made with MkDocs (Material theme) or Zensical:** pictures first: the home page is often the GitHub README,
  with full-size PNGs. For the theme's Google Fonts, `font: false` is the fastest but changes how the text looks, so ask
  the user first; the `privacy` plugin keeps the look, but compare LCP and not only the first paint (on HTTPX's docs LCP went
  from 2.4 to 3.2 s with it, on Typer's from 2.9 to 3.4 s). Edit `docs/` and `mkdocs.yml`, never the built `site/` folder.
- **A docs site made with Sphinx** (`conf.py`): with the Read the Docs theme, fonts first: `font-display: swap` in the site's own
  `custom.css`, then cut fonts under the same names in `docs/_static/css/fonts/` (fonts recipe, Sphinx). Never edit the built
  `_build/` folder. Furo was already at 100 on the pages checked.
- **A CSS background as the LCP element** (`lcp-background` gives its size and the box it fills): write a WebP, and a
  cropped one for phones behind a `max-width` media query (images recipe, "A picture that is a CSS background"), before
  adding a preload; keep the preload only if a compare shows it helps. A picture "downloaded for the same element and
  never shown" goes away when the HTML has the right one in a `style` attribute. Look at both sizes in the browser
  after: the part of the picture that shows must be the same. On HTML5 UP's Forty this took the page from 84 to 92.
- **Pictures below the first screen** (`offscreen-images` says how far down): add `loading="lazy"` with `width` and
  `height`; without a size, pictures further down are downloaded too. A CSS background has to become an `<img>` that
  fills its section (images recipe has the CSS): look at the section in the browser after. Page weight may stay the
  same in the audit, because Lighthouse fetches lazy pictures up to 3,000 px away: that is no reason to undo it.
- **Pictures nobody can see** (`hidden-images`: closed tabs, the other color scheme's logo): add `loading="lazy"`, but not to the
  biggest picture of the first screen. Open the tab, or switch the color scheme, in the browser after: the picture must appear.
- **Videos below the first screen** (`offscreen-videos`): `preload="none"` is not enough on a video with `autoplay`; use the
  script in the page-weight recipe, which starts it when it comes into view. Scroll to it in the browser after: it must play.
- **Embeds below the first screen** (`offscreen-embeds`): Chrome loads a `loading="lazy"` embed with the page when it is less than 2,500 px
  down, so follow the note of each one. Scroll to it in the browser after: it must load.
- **Pictures or data inside the HTML** (`heavy-html`) and inside a stylesheet (the note under render-blocking): save pictures and fonts as files
  and link them. For data a framework writes into the page (`__NEXT_DATA__`, `self.__next_f`), return only the fields the page shows from the
  loader, and check the page still has everything it shows.
- **The same library twice** (`loaded-twice`): find who adds each copy, keep the newest one everything works with. With jQuery, the second copy
  replaces the first with its plugins: try menus, sliders and forms in the browser after.
- **Lightbox and gallery stylesheets** (marked "a lightbox, only used after a click" under render-blocking): load
  them with `rel="preload" as="style"` and an `onload` that turns them into a stylesheet, plus a `<noscript>` copy,
  then open the lightbox once to check it is still styled. It only shows in the numbers once the other blocking files
  are fixed, so don't undo it when the compare right after shows no change.
- **After moving fonts to the site**, compare LCP as well as the first paint: on Creative the fonts then downloaded
  alongside the hero image and LCP went from 5.9 s to 6.9 s until the images were made small and the unneeded italic
  font was dropped. An icon font moved to the site does the same: cut it to the used icons (fonts recipe step 6) in
  the same change. On Landing Page the whole Bootstrap Icons font on the site took LCP from 2.33 s to 2.78 s, and
  cutting it to 6 icons brought it to 2.25 s.
- **Bootstrap built from Sass** (the theme has `src/scss/` importing `bootstrap/scss/bootstrap`): import only the
  parts whose classes the built pages use, and ask Sass for compressed CSS. Compare every element's position and
  colors at phone and desktop sizes, with menus open, before and after.
- **Blocking files from another server** (marked "from another server" under render-blocking): copy a CDN's
  stylesheet to the site at the same version and check its `integrity` hash matches before switching. Keep the
  files' license notices, and tell the user to give the copied files a long cache time on their host. Google Fonts
  are self-hosted the fonts recipe's way (WOFF2 files and `@font-face` rules), not by copying Google's CSS.
- Make **one fix at a time** (one recipe, smallest change that works). Match the project's framework and style.
- Never change what the page looks like or does. Faster, not different.
- Some problems can't be fixed without a visible change. **A font name that doesn't match its `@font-face`**
  (`font-family-mismatch`) means visitors see the fallback font today: fixing the name brings in the font the CSS
  meant to use, removing the `@font-face` and its import keeps today's look and drops dead CSS. Ask the user which
  they want instead of choosing.

## 3. Prove it
- Rebuild, then: `npx vitalsfix audit <url> --runs 3 --out .vitalsfix/after.json`
- `npx vitalsfix compare .vitalsfix/before.json .vitalsfix/after.json`
- `npx vitalsfix look .vitalsfix/look.json <url>` (several pages: `look .vitalsfix/look <url>`): it says which texts and pictures moved, changed size or are gone, on a
  phone and a desktop. A fix that changes the look isn't done: start with the topmost "other size" line, since what is
  below it only moved along. Keep a change only when the user asked for it. "Other color or
  weight" usually means CSS was removed that the page needs. It can't see blurry pictures or closed menus. If the site has a dark
  version, note and compare that too, with `--dark` and another `--out`. A part that changes by itself (an ad, a date, a random quote) is left
  out with `--ignore <css selector>` when noting; comparing remembers it.
- If it says **slower than before** (exit code 1), undo that change and try a different approach or move on.
- If it says the page **shows much sooner but jumps more**, don't undo yet: the change probably uncovered a jump. Fix
  the jump on top of it, compare with the first report again, and undo both only if the pair is still slower.
- If it helped (or held steady while removing real bytes), keep it, copy after.json over before.json, and go to the
  next problem.
- Lighthouse varies by a few points between runs. Don't chase a 1 to 2 point change.
- If the audit or `compare` says **the runs disagreed** (first paint or LCP far apart between runs), a change that
  size can be noise. Before believing it, keep a copy of the old build (or `git stash` the change), serve both, and
  measure before and after again one right after the other with `--runs 5`. If it says **the largest element was not
  the same in every run**, the score depends on which one wins: work on the slower element (often text waiting for a
  web font), and expect the score to jump between runs until it is fixed.

## 4. Stop and report
Stop when the score is 90+ or the remaining problems need decisions only the user can make (removing a third-party
widget, changing hosting, dropping a library the product relies on, dropping support for old browsers). A score of
90+ is not the end when the list still has problems that only make pages smaller and change nothing visible (fonts to
WOFF2, a font preloaded on pages that don't use it, oversized images): fix those too, and report the KB saved. On
the Hugo docs site every page already scored 100 and the home page still dropped from 463 KB to 341 KB. Then tell the user:
- the score and Core Web Vitals before and after (from compare),
- each change you kept, in one line, and anything you tried and undid,
- what's left and what it would take.

## Rules
- Don't delete content, images, features or tracking the user didn't ask to remove. Ask first.
- Don't run audits against sites the user doesn't own.
- Keep `.vitalsfix/` out of git (add it to .gitignore).
