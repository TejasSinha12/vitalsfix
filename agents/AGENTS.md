## Website speed (vitalsfix)

When asked to make the site faster, improve Lighthouse / PageSpeed, or fix Core Web Vitals:

1. Build for production and serve it, then measure: `npx vitalsfix audit <url> --runs 3 --out .vitalsfix/before.json`
2. Take the biggest problem, read its fix: `npx vitalsfix recipe <name>` (run from the project folder, it shows the
   fixes for the detected framework), and make one small change. For a slow LCP, start with the recipe the audit names
   under "LCP time goes to"; if it says the LCP element is not in the HTML the server sends, start with
   `npx vitalsfix recipe client-rendering`, and measure with `--throttled` before and after (the calculated times can
   leave out the wait for the scripts). If it warns the shares come from the real load and the simulated LCP is far
   slower, start with the biggest problems in the list instead. If the layout-shift finding says every cause is a
   "Web font", give the fallback font the web font's sizes (fonts recipe, step 5) rather than dropping
   `font-display: swap`. A blocking file marked "from another server" (a CDN's Bootstrap or Google Fonts) can be
   copied to the site: same version, same `integrity` hash, and a long cache time. For `icon-font` (Font Awesome
   and the like), cut the fonts and the icon CSS to the icons the built pages use (fonts recipe, step 6), then check
   every icon still draws on a page of each kind. For `icon-script` (Font Awesome's `all.js`), draw the icons as SVG
   in the built pages with the script in fonts recipe step 7, after every build, and check the icons it couldn't draw.
   For `icon-italic`, add the CSS line the finding gives (font-style: normal on the icon classes) and check the
   italic font no longer loads. A blocking file marked "a lightbox, only used after a click" can load with
   `rel="preload" as="style"` and an `onload` (plus `<noscript>`); it shows in the numbers only once the other
   blocking files are gone. After moving fonts to the site, compare LCP as well as the first paint, and cut an
   icon font to the used icons in the same change. For `font-hinting`, remove the hinting from the site's fonts
   with fonts recipe step 9 (every character kept); write a WOFF or TTF font as WOFF2 in the same step. For `font-display-insight`, set
   `font-display: swap` in the rules it lists (not for icon fonts) and check CLS; then, for `font-characters`, cut the fonts to
   the characters of the languages the site has (step 10). A theme built
   from Bootstrap's Sass can import only the parts its built pages use. In a Hugo site, change a theme's file by
   copying it to the same path under the site's own `layouts/` folder, never in the theme itself.
   A request-chain step marked "icons fetched from Iconify's API" goes away when the icons the site uses are bundled
   (request-chains recipe, step 6); one marked "data a script fetches from another server" is fetched at build time
   and written into the HTML when it is the same for every reader. On Astro, `build: { inlineStylesheets: "always" }`
   removes its blocking CSS files; measure two pages, since the CSS is then sent with every page.
   When the layout-shift finding says the page moved "right after a script hid" something, hide that element in the
   HTML already and show it in a `<noscript>` stylesheet. `hidden-until-load` means the page is invisible until
   everything has loaded: fixing it removes an opening animation, so ask first, and fix layout shift with it.
   If the LCP element is a CSS background (`lcp-background` gives its size and its box), write a WebP and a cropped one
   for phones (images recipe) before trying a preload. Pictures below the first screen (`offscreen-images`) get
   `loading="lazy"` with `width` and `height`; page weight may not drop in the audit, which is no reason to undo it.
   Hidden ones (`hidden-images`: closed tabs, the other color scheme's logo) get `loading="lazy"` too.
   `heavy-html` (pictures or data inside the HTML): save pictures as files, and return only the fields the page shows from its loader.
   For `offscreen-embeds` follow each note: a `loading="lazy"` embed still loads with the page when it is less than 2,500 px down.
   Fix `hydration-mismatch` (the app throws the server's HTML away, or Angular doesn't start) before images and CSS: change the nested
   element the finding names, or keep what removes comments from the HTML (a minifier) from doing so. Then click something on the page.
   Before removing a copy for `loaded-twice`, see which one the plugins are loaded after, and try what uses it in the browser.
   To tell the user what a tag manager or chat widget costs, measure with and without it: `audit <url> --block googletagmanager.com`.
   Caching never changes the score: set it once on the host.
3. Rebuild and measure into `.vitalsfix/after.json`, then `npx vitalsfix compare .vitalsfix/before.json .vitalsfix/after.json`.
   Undo the change if it reports slower; otherwise keep it, copy after.json to before.json, and repeat. If it says the
   page shows sooner but jumps more, fix the jump first and compare with the first report again.
   If it says the runs disagreed, the change can be noise: measure before and after again, one right after the
   other, with `--runs 5`.
   Before the first fix run `npx vitalsfix look <url>`, and after each one `npx vitalsfix look .vitalsfix/look.json <url>`:
   it says what moved, changed size or color, or is gone. Fix that before you go on, unless the user asked for the change.
   Several pages: `look --sitemap <url> --limit 5`, then `look .vitalsfix/look <url>`.
   Leave out a part that changes by itself (an ad, a date) with `--ignore <css selector>` when noting.
   For several pages, give `audit` all of them with `--out .vitalsfix/before` (a folder), fix the problems found
   on several pages first (they're in the shared layout), and `compare` the two folders. To pick pages from the
   build's sitemap use `--sitemap <url>/sitemap.xml --limit 5` (measured on the local server), or list paths in a
   file with `--pages pages.txt`; use the same command for before and after.
4. Stop at 90+ or when what's left needs the user's decision, but first fix problems that only make pages smaller
   and change nothing visible (fonts to WOFF2, oversized images): a site at 100 can still send 100 KB too much.
   Report before and after numbers (and KB saved) and every kept change.

Never change how the page looks or works, and never claim a speed-up you didn't measure. When the only fix would
change the look (a font the audit says never loads: fixing its name brings it in, removing it keeps today's look),
ask the user which they want.
