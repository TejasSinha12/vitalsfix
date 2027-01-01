# Changelog

What changed in each version of vitalsfix. Newest first.

## Unreleased

- The instructions for Codex and Cursor say what to do about `hydration-mismatch`, and all three tell the agent to keep the comments in the HTML of
  Svelte and Angular apps and to click something after such a fix, which no score checks.
- Fixed: a page jump caused by a script in the middle of the HTML, such as one that puts a banner at the top, had no cause in the audit. What scripts
  add or remove while the page is still arriving now counts too.
- New, and first in the list when it happens: an Angular app that doesn't start because something removed the comments from its HTML (error NG0507).
  The page looks right and can have a score of 100, while its buttons do nothing.
- The audit notices when Svelte 5 throws the server's HTML away and draws the page again (`hydration-mismatch`, until now for React and Vue). Also when
  an HTML minifier took out the comments Svelte needs, which leaves no message in the console. On a test page that made LCP 2.2 s instead of 1.45 s.
- For a Next.js site with `output: "standalone"`, `init` and the "start the production build" hint give the command for its own server, with the two
  copies it needs. Without them every stylesheet and script is a 404, and the page looks faster than it is.
- Fixed: for a React Router app with `ssr: false`, the command to serve it was `npm start`, which needs the server such a build doesn't have.
- Fixed: the command to serve an Eleventy, Hugo or Jekyll site named its usual folder (`_site`, `public`) when the config sets another one, such as
  `docs` for GitHub Pages. An old build in the usual folder would have been measured.
- Fixed: for a Next.js site with `output: "export"`, `init` and the "start the production build" hint said `next start`, which refuses such a
  project. They now build and serve its `out` folder (or `distDir`).
- `look --ignore <css selector>` leaves out a part of the page that changes by itself, such as an ad or today's date. Comparing leaves out the same.
- `look` notes videos and form fields too. A form that lost its CSS changed size and color, and the answer was "looks the same".
- Fixed: `look` said an unchanged page "looks different" when a script gives an element another id on every load (sliders, React's `:r1:`).
- The audit says when a stylesheet that holds the first paint back is heavy because of pictures or fonts written into it as `data:` addresses. On a
  test page that was 2.3 s instead of 0.8 s to the first paint.
- `--sitemap` reads text sitemaps too (`sitemap.txt`, one address per line).
- `--sitemap` leaves out PDFs, pictures and other files a sitemap lists. They used up places of `--limit` and ended in "is not a web page".
- Fixed: `--sitemap` audited pages that were commented out in the sitemap, and lost addresses with `[` `]` or `&#38;` in them.
- The GitHub Action takes a `budget` with one limit per line, and names what is over budget also when another page could not be measured.
- Fixed: a page whose LCP (or another number) could not be measured was "within budget" for it. It now fails that limit, with "could not be measured".
- New check: video players, maps and other embeds below the first screen that load with the page (`offscreen-embeds`), with what each one downloads.
  A test page with a 265 KB player at the bottom weighed "1.5 KB" and had "Nothing slow found": Lighthouse misses what other sites' frames load.
- New check: a browser tab icon that is a big picture (`big-site-icon`). A test page with an icon of 874 KB got "Nothing slow found".
- New check: pictures, fonts, drawings or script data inside the HTML itself (`heavy-html`). One 290 KB picture written into a page as a `data:`
  address took its first paint from 0.6 to 2.1 s, and the audit said "Nothing slow found", because Lighthouse sees no picture there.
- New check: a library loaded twice from different files (`loaded-twice`), such as jQuery from the theme and another version from a plugin. Lighthouse
  only finds doubles inside bundles that have source maps.
- `vitalsfix recipe` with no name says what each recipe is for, not only what it is called.
- The GitHub Action names the page and the limit it is over at the top of the job and next to the pull request's checks. Before, it only said
  "Process completed with exit code 1" there. An error message of several lines is shown in full too.
- New options `--only /docs/` and `--skip "/tags/,*/print/"` for `--sitemap`, in `audit` and `look`: a site with 2,000 tag pages can be checked without
  them, or only the section that changed.
- Fixed: a sitemap index whose entries are sitemap indexes themselves was "No pages found". One that lists itself is read once, and at most 50
  sitemaps are read, so a shop with hundreds of them doesn't take minutes before the audit starts.
- New option `audit --block <address>`: measures the page without the files that have this in their address, such as a tag manager or a chat
  widget. Compared with a normal report it says what they cost, before anyone decides to remove them. The third-parties recipe uses it.
- `--budget` takes limits for kinds of files, `js=300kb,css=50kb,images=1mb,fonts=100kb`, and for how many files a page downloads,
  `requests=50`.
- `compare` says which files made a page lighter or heavier: "pictures -400 KB, JavaScript +12 KB". A fix for pictures that also brought in a
  package no longer hides it in one number.
- The audit says what the page weight is made of: "pictures 800 KB, JavaScript 300 KB". The JSON has the files and bytes of every kind (`files`).
- `--sitemap` with only the site's address also finds a sitemap that `robots.txt` names, for sites that don't use one of the usual file names.
- New framework: Pelican, found from its `pelicanconf.py`. Its projects had no framework, so the recipes showed the steps for every one and there was
  no command to build and serve them. The command uses `publishconf.py` and the folders the settings name.
- New framework: Zola. A Zola site with a theme was taken for a Hugo one, told to run `hugo --gc --minify` and shown Hugo's steps. It is now
  found from `zola.toml`, or a `config.toml` with `base_url`, with its own steps for pictures, sizes and caching. The audit warns when the
  page comes from `zola serve`.
- Fixed: when one of two pages with the same name (`/blog` on two ports) could not be measured, the other one was saved under its name, so
  `compare` put two different pages side by side. Also, "1 pages" is now "1 page".
- Fixed: one page that answered 404, or a PDF, in a sitemap or a `--pages` file stopped the audit of all the others before it started. The audit
  now leaves it out, says so at the end, and exits with code 2, as it does for a page that fails while it is measured.
- Fixed: after an audit of several pages, `.vitalsfix/last/` still held pages of earlier audits, and `compare before/` compared those old reports
  as if they were new. It now holds only the last audit. A folder named with `--out` is left alone, and the audit says which reports in it are older.
- Fixed: a budget for something that doesn't exist could pass. `--budget constructor=5` said "Within budget" instead of naming the limits
  there are.
- New: a GitHub Action, `uses: TejasSinha12/vitalsfix@main`. It serves the build, waits until it answers, measures it, writes the result
  to the job's summary page and fails the job when the page is over budget.
- New example: [a Docsify site](examples/docsify-css-tricks.md), 40 to 83 on a slowed connection.
- New check: a Docsify search box that downloads every page of the site while the first one is still loading (`search-index`), 52 files on a
  real site, with a small plugin that makes it wait until someone uses it.
- New framework: Docsify, found from its script in `index.html` or `docs/index.html`, or from a live page. The recipes say what is different
  there: `defer`, the usual advice, can make its search box disappear. The audit warns when the page comes from `docsify serve`.
- A page that jumps is ranked by how much it does. Before, a CLS of 0.59 and one of 0.03 got the same place in the list: on a Docsify site
  the jump stood 6th and was worth 18 points of the score.
- Fixed: when a page jumps, the audit could blame something a script had added further down the page, which can't move what is above it. It
  now looks only at changes above the element that moved, and prefers the one that is as tall as the jump.
- Fixed: pages told apart after a `#` (`/#/guide`: Docsify, hash routers of Vue and React). Several of them were saved as `home.json`,
  `home-2.json` and so on, a `--pages` file skipped them as comments, and `look <folder> <url>` compared each of them with the home page.
- The examples of two pages drawn by JavaScript were measured again with `--throttled`: the gains are real, but smaller than Lighthouse
  calculates (LCP 3.2 to 1.9 s instead of 3.0 to 0.9 s on the 3D portfolio). The examples and the client-rendering recipe say so.
- New example: [a personal site and blog](examples/tanstack-start-blog.md) made with TanStack Start. One tag made React draw an article twice.
- Fixed: a page that was still loading at Lighthouse's time limit was reported as "Score 0/100". The audit now says that there is no
  score and why, `compare` doesn't call such a report slower or faster, and `--runs` prefers the runs that have a score.
- The audit says when the largest text was on the screen already and the app only drew it a second time: Chrome then reports an LCP of
  seconds for a text visitors could read from the first paint on.
- New framework: Analog (Angular on Vite). Its projects were taken for Angular CLI ones and told to run `ng add @angular/ssr`, which they
  have no use for, and got no command to serve their build.
- New framework: TanStack Start. Its projects were taken for plain Vite ones and got the advice for pages drawn by JavaScript. Live pages and
  its dev server, which was not noticed before, are recognised too.
- New check: pages where React throws away the server's HTML and draws everything again (`hydration-mismatch`), with the
  element that causes it when it is a `<p>` inside a `<p>` or similar. On a real article: LCP 3.0 s to 0.9 s by changing one tag.
- New example: [an Angular portfolio](examples/angular-portfolio.md) drawn by JavaScript, first paint 3.1 s to 0.7 s by prerendering, with the
  two problems that came with it (a timer that stops the build, a page that jumps) in the recipes.
- `look` compares gradients too: their kind and colors, also on elements without text, such as the box behind a hero.
- New option `--dark` for `audit` and `look`: the version of a page for visitors in dark mode, which can have other pictures and
  stylesheets. Without it pages are measured in light mode, as before. `compare` and `look` say when one side is dark and the other light.
- The audit says when first paint and LCP can be too good because JavaScript draws the page, and `compare` when only one of two
  reports is of such a page: prerendering could look like a step back.
- New option `audit --throttled`: slows Chrome's connection and processor down for real. Lighthouse normally loads the page at full
  speed and calculates the rest, which can leave out the wait for scripts that draw the page. `compare` says when only one of
  two reports was measured this way.
- Fixed: icon fonts whose file name got a hash from the build (`fa-solid-900-MIABT3M5.woff2`: Angular, Vite, Next.js, webpack, Astro) were
  taken for text fonts, with the advice to cut them to the characters of the page's text, which would remove the icons.
- New framework: Angular, found from its package or from the files of a live page, with its own steps in every recipe. The build
  command follows `angular.json`: files for a prerendered or client-rendered project, Angular's own server when pages are made
  there. The audit warns when the page comes from `ng serve`.
- A framework's own recipe steps can no longer be shown to projects made with something else because one list of names wasn't updated.
- New example: [Quarto's own docs](examples/quarto-docs.md), 74-77 to 92 and 46-47 to 85, and a new Quarto site 89 to 98. Recipes for
  Quarto: a small script that lets its scripts wait, its theme's Google font without the wait, and lazy pictures.
- Fixed: `audit` and `look` followed the computer's dark mode, so a page with a dark version gave other numbers on a Mac in dark
  mode than in CI, and a before and an after could be about two different versions. Pages are now always measured in light mode.
- New framework: Quarto, found from its `_quarto.yml` (also in `docs/` or `website/`) or from the files of a live page, with its
  build command for websites and books. The audit warns when the page comes from `quarto preview`.
- New check: pictures that are downloaded although the CSS hides them (`hidden-images`), such as those in closed tabs or for the
  other color scheme. The home page of Quarto's docs had 419 KB of them. `loading="lazy"` stops it.
- Fixed: pictures and videos whose address ends in `#...` (`logo.svg#only-light`, `clip.mp4#t=0.1`) were left out of the checks for
  what downloads below the first screen.
- New check: videos below the first screen that download while the page loads (`offscreen-videos`), because of `autoplay` or
  `preload="auto"`.
- New framework: VuePress, 1.x and 2.x. One setting took 377 KB off a page of a 1.x site: it prefetches every page.
- New framework: Hexo. Its projects were taken for Jekyll ones, because both have a `_config.yml` with a theme. Steps for
  its default theme, measured: 92 → 98-100.
- page-weight: what a video costs before anyone sees it, measured, and how to start one only when it is in view.
- Old-browser and unminified scripts of other companies are marked as theirs, and the finding goes last when nothing else is
  listed. More of them are known: Cloudflare's and Plausible's analytics, hCaptcha, Google's search box.
- An unused font preload names the font ("Lora, italic, 400 to 700"), not only its file.
- fonts: how to stop Next.js from preloading a font on pages that don't use it (117 KB less in a test app).
- The back/forward cache finding says why Chrome loads the page again, comes last (it doesn't change the score), and is left out when
  the reason is nothing a site can fix.
- The caching finding marks files on other servers, whose caching your own settings can't change, and comes last when there are no others.
- Too big pictures from GitHub avatars, Gravatar and Unsplash say what to add to the address to get a smaller one: a list of contributors in
  full size was 5.3 of the 5.6 MB of a real Jekyll site.
- Addresses with a long fingerprint or session in them are shortened in the report (`main.min.dc7c996e….css`). The JSON has them in full.
- Live pages made with Hugo, Jekyll or Eleventy get the fixes for it as well: their files show nothing, but the HTML names the builder.
- Fixed: the steps for Sphinx's pydata theme and for an HTML5 UP template were shown to projects made with anything else, too.
- New framework: mdBook, found from its `book.toml` (also in `docs/`, `book/`, `guide/` or `doc/`) or from the files of a live page,
  with its build command. The audit warns when the page comes from `mdbook serve`.
- New example: [the Rust book](examples/rust-book.md) (mdBook), 90 to 100 on a copy of its first page, and the steps in the
  `render-blocking` recipe.
- The `request-chains` recipe has a fix for Sphinx themes whose stylesheets import each other: on a copy of Flask's docs, first
  paint went from 1.36 s to 1.05 s.
- Pictures without a width and height come last when nothing on the page moved, and the report says so. 13 of 15 live sites with this
  finding had a CLS of 0.
- A live site that lacks one of its scripts or pictures is no longer told that its numbers don't count: visitors get the same page.
- Pictures resized by Next.js, Vercel, Astro or Netlify are listed by their own name, `hero.png`, instead of `image`.
- Fixed: a style sheet inlined in the page is named by its first rule on one line, not by a comment spread over several lines.
- Fixed: the report wrote the address of an unused preload twice in one line.
- The audit sees Font Awesome bundled into one script (Sphinx's pydata theme), and says when the same icons are downloaded as fonts as
  well, so the script can go.
- A blocking script with every icon of its set (Font Awesome's `all.js`) is no longer said to need a copy on the site, which would block the
  page just as well: the audit says to draw the few icons as SVG.
- Unused code in another company's script (Google's tag, Hotjar, a chat widget) no longer comes with the advice to cut it, which nobody
  can: the audit says to load it later or leave it out, and points to the third-parties recipe.
- New example: [NumPy's, pandas' and scikit-learn's docs](examples/numpy-pandas-docs.md) (Sphinx, pydata theme), 46 to 98, 37 to 90-97 and
  66 to 97. The theme puts
  the whole site's search index on every page; the audit now says so, and the render-blocking recipe has the lines for `conf.py`.
- Fixed: a live site that loaded slowly got an extra item called "LCP breakdown" with no explanation and no recipe. The report already
  says at its top where that time goes.
- The audit tells the site builder from the files a page loads (Next.js, Nuxt, Astro, SvelteKit, Gatsby, Docusaurus, VitePress, React
  Router, MkDocs, Zensical, Sphinx, WordPress), so a live site audited outside its project gets the right fixes: the printed
  commands end in `--framework astro` when the folder doesn't show it.
- New example: [Scrapy's docs](examples/scrapy-docs.md) (Sphinx, Read the Docs theme), 82 to 98 and a long page 75 to 98, with only CSS
  and font files of the site's own. Fonts recipe: how to do that for the theme without editing it.
- New framework: Sphinx, found from its `conf.py` (also in `docs/`, `doc/` or `source/`), with its build command and its own fixes in the
  server and caching recipes. The audit warns when the page comes from `sphinx-autobuild`, which sends every file uncompressed.
- A request chain of one stylesheet and then a font with `font-display: swap` is ranked last: its text is on screen before the font.
  It stood 2nd on Scrapy's docs once the fonts were fixed, and preloading them changed nothing.
- New check `font-characters`: the site's own fonts of 50 KB or more with far more characters than the page uses ("2,163 characters,
  this page uses 66"), read from the font files. Fonts recipe step 10: cut them to the characters the site needs. On Scrapy's docs
  that took 341 KB off the home page and 655 KB off a long one.
- The audit finds fonts whose text stays invisible until they arrive (`font-display: block`, `auto` or none), from the page's
  `@font-face` rules. Lighthouse sees no wait on a quick local server and stays silent: on Scrapy's docs `swap` alone took the score
  from 82 to 98 and LCP from 4.7 s to 1.8 s, and nothing in the audit had said so. Icon fonts are left out.
- The audit warns when the page's own stylesheets, scripts, fonts or pictures are missing (404 or another error), and `compare`
  does too. Python's Packaging guide, opened with a `/` too many, lost all its CSS and got a perfect 100 without a word.
- New frameworks: MkDocs (with Material for MkDocs) and Zensical, found from `mkdocs.yml` or `zensical.toml`,
  with their own fixes in seven recipes: fonts, images, layout-shift, render-blocking (a hook that puts the CSS in the HTML),
  request-chains, caching and server.
- The audit warns when the page comes from `mkdocs serve` or `zensical serve`, which send every file uncompressed, or from the
  development servers of Django and Flask (known by their `Server` header).
- The audit says when the largest picture is on another server, such as a README logo at `raw.githubusercontent.com`: copy it
  to the site to make it smaller. lcp-image recipe: when that helps, and how much.
- A request chain that only fetches the repository's stars and version (Material for MkDocs, Zensical) is ranked last: without
  it, HTTPX's docs had the same score and LCP in two rounds.
- Forced layouts ("Scripts force the browser to redo the layout") are ranked by the time they take. 32 ms of them stood 1st on
  HTTPX's docs, above stylesheets that held the first paint back by 0.6 s.
- New example: HTTPX's docs (MkDocs with the Material theme), 75 to 99. Copying Google's fonts to the site made LCP worse there,
  and again on Typer's docs (Zensical).
- New example: AstroWind. Render-blocking recipe: Astro's CSS in the HTML makes every prefetched page heavier, unless
  links are prefetched on hover.
- The two small scripts of Astro's `prefetch` option are ranked last instead of first or second: nothing on screen waits on
  them (measured on AstroWind, a home page and a post).
- Fixed: `--sitemap http://localhost:3000` said "No sitemap found" when the server was not running.
- `look` takes several pages with `--sitemap` or `--pages`, saves them as a folder, and compares the folder with a site or
  another folder: a shared layout fixed for one page can break another. `--markdown` prints the answer for a pull request.
- Several pages are looked at two at a time: five AstroWind pages in 11 seconds.
- `look` waits until the page stops changing (at most 4 seconds), so numbers that count up are not read halfway.
- `look` also compares text color, background color and text weight, so CSS that was removed by mistake is found even when
  nothing moved.
- A page that can't be measured no longer throws away the reports of the other pages (exit code 2, and it is named).
- Fixed: two pages could be saved under one name, so one report was lost; pages with a Hindi or German address were saved
  as a row of codes; a very long address could not be saved at all.
- Fixed: `--budget cls=0.1s` was read as a limit of 100, so every page passed.
- `--sitemap` takes the site's address and finds the sitemap, reads `.xml.gz` files, and goes on when one file of a
  sitemap index is missing.
- `compare before.json` alone compares with the last audit. It says when the second report is older than the first, and
  names a file that is not a report instead of crashing.
- Checked before Chrome starts: an incomplete address, an address that is not a web page, an `--out` that can't be
  written, an empty `--pages` file.
- Mistyped commands and options get the right one, `--help` works after a command, `recipe layout shift` works without
  the dash, and `--framework` takes names like Next.js.
- Build commands use the project's package manager (pnpm, Yarn or Bun). A server's network address (192.168.1.5:3000) is
  read as http.
- New example: Start Bootstrap's Grayscale, 64 to 100, with three changes that were tried and made no difference. Images
  recipe: keep the old picture's `width` and `height` when a smaller file takes its place.
- New command `look`: notes where every text and picture is on a phone and a desktop, and says after a fix what moved,
  changed size, is gone or no longer loads (exit code 1). On Grayscale a smaller file in place of a big picture was drawn
  800 px wide on a desktop instead of 1,044, and moved the rest of the page up by 69 px.
- New check `offscreen-images`: pictures below the first screen that are downloaded before anyone scrolls to them, with
  how far down each one is, also when it is a CSS background (Lighthouse 13 no longer has this audit). On Start
  Bootstrap's Grayscale, loading them late took LCP from 8.8-8.9 s to 7.9-8.0 s. Pages with over 50 KB of pictures are
  loaded once more for it. Images recipe: a new part on pictures below the first screen.
- The audit and `compare` say how much of the page weight is lazy pictures far down the page. Lighthouse's Chrome
  downloads a `loading="lazy"` picture from 3,000 px away, Chrome on 4G from 1,250 px. On Grayscale the weight stayed at
  1.7 MB after 626 KB of pictures were made lazy, as if the fix did nothing.
- "The biggest element on screen starts loading too late" moves down when that element is a CSS background and
  Lighthouse estimates no savings. Only a preload can satisfy it there, and that won 0 to 0.15 s on Grayscale and Agency.
- A request chain that is only one script reached through a redirect ranks lower: linking its final address changed
  neither first paint nor LCP on Grayscale.
- Checks with wasted bytes but no estimated time are ranked by how many bytes they waste. On Grayscale, 6 KB of
  unminified CSS was level with 622 KB of pictures that are too big.
- New check `lcp-background`: when the largest element is a CSS background, the audit reads the picture and says when
  it has more than 1.5 times the pixels its box can show, or is still a JPEG, PNG or GIF. Lighthouse's image check skips
  CSS backgrounds. It also lists a picture that was downloaded and never shown because a script put another one in its
  place. Images recipe: a new part on CSS backgrounds.
- Caching is ranked near the end and says "helps people who come back, doesn't change this score". Lighthouse's savings
  for it are about a second visit: on Forty it claimed 2.6 s and was ranked 1st, and a year of caching changed nothing.
- `compare` no longer says "Undo the last change" when a page shows much sooner (at least 20% and 300 ms) but jumps
  more: the change probably uncovered a jump. It says to fix the jump first. The exit code is still 1 for a lower score.
- The script behind a layout shift is also found when it runs right at the first paint. When the extra load explains
  nothing, a second one holds the script files back until the page has painted. On HTML5 UP's Dimension as downloaded:
  named in 4 of 4 loads, 0 of 4 before. It adds one more load to such an audit.
- `hidden-until-load` finds a solid layer (`::before` or `::after`) over the first screen that goes away after `load`.
- A redirect on a quick server is called a redirect, with the final address to link to, not "The server is slow to send
  the page (Est savings of 0 ms)". After a redirect, the page itself is no longer listed in its own request chain.
- `recipe`, `compare`, `init` and `help` start much sooner (0.21 s to 0.03 s for `recipe` on an M-series Mac): Lighthouse is loaded only when a page is measured.
- Twentieth real example: [HTML5 UP Forty](examples/html5up-forty.md) (plain HTML, jQuery). Five fixes, each measured
  twice: score 84 to 100, first paint 1.6 s to 0.9 s, LCP 4.4 s to 1.8 s, 639 KB to 109 KB.

- New check `hidden-until-load`: a script takes a class off the page after the `load` event, and until then the CSS
  hides content with it (`is-preload` in HTML5 UP's templates). It says what is hidden and whether the largest element
  is in it. render-blocking recipe: how to remove it, and what to measure after.
- Layout shifts made by a script are named. When a page jumps (CLS 0.1 or more) for a reason other than images without
  a size, it is loaded once more on slow 4G, and the audit says what a script hid, showed, added or changed right
  before: "header#header moved 102 px down (CLS 0.74) right after a script hid div#main". When that is most of the
  shift, the finding points to the layout-shift recipe instead of fonts. This adds about 5 to 10 s to such an audit.
- CSS `@import` is followed (3 levels deep), so the font checks see fonts that a stylesheet imports. A request-chain
  step found that way says so ("found through @import in main.css").
- The audit, `--markdown` and `compare` warn when CLS was far higher in some runs than in others.
- The list of largest elements says how many runs Lighthouse named none for, so the counts add up.
- "no size on screen" is printed only for animations, no longer for an element that jumped and was hidden later.
- layout-shift recipe: hide in the HTML what a script hides when it runs.
- Nineteenth real example: [HTML5 UP Dimension](examples/html5up-dimension.md) (plain HTML, jQuery). Five fixes, each
  measured twice: 81-84 to 100, LCP 2.9-3.2 s to 0.9 s, CLS 0.19 to 0.002.

- A Lighthouse run that fails with "The page did not paint any content" (NO_FCP) is tried once more instead of
  ending the audit and throwing away the other runs. It happened twice in about 110 runs on pages that loaded fine.
- Request-chain steps where a script fetches icons from Iconify's API ("icons fetched from Iconify's API") or data
  from another server's API ("data a script fetches from another server") are marked. A chain longer than 3 files
  prints its first file, how many are left out and its last two, so that step shows.
- Transitions of colors and rounded corners count as cheap, like color transitions, and so does an animation on an
  element with no size on screen ("no size on screen"), such as a hidden scrollbar handle.
- render-blocking recipe, Astro: `build: { inlineStylesheets: "always" }`, measured (first paint 1.2-1.5 s to
  0.92-1.1 s on Fuwari, for about 50 KB more HTML per page). request-chains recipe: bundle Iconify icons
  (`addCollection`); client-rendering recipe: fill data from an API, such as a GitHub card, at build time.
- Eighteenth real example: [Fuwari](examples/fuwari.md) (Astro). Icons bundled, the GitHub card filled at build time
  (a post's LCP from 3.2-3.9 s in some runs to 1.5 s in all 15), CSS in the HTML (1.1 s), each measured twice.

- `font-hinting` reads the site's WOFF and TTF fonts too, not only WOFF2. For a TTF file that the server gzips, it
  counts the gzipped bytes the hinting costs (hinted Lato 400 as TTF: it says 11.6 KB, gzip measured 12.1 KB).
  Fonts recipe step 9 writes such a font as WOFF2 without hinting in one step (60.5 KB TTF to 13.7 KB).
- `old-font-format` reads the first bytes of the site's own fonts and lists a WOFF or TTF file named `.woff2` ("WOFF
  named .woff2"). The server sends such a file as `font/woff2`, so Lighthouse doesn't see it.
- `old-font-format` printed each font's address twice; it now prints it once, with the format after it.
- A request chain of one stylesheet the page links itself goes last, like a lone script ("only a stylesheet the page
  links itself"). On Stack's home page the theme's own CSS was ranked 2nd; render-blocking already lists it.
- A request chain made only of a lightbox's files goes last ("only a lightbox's files, used after a click"). Stack
  adds PhotoSwipe's stylesheet from a script after load; it had been ranked 2nd on the gallery post.
- Stack example: printing the home page's first cover image without `loading="lazy"` was measured and changed
  nothing (LCP 1.35 s both ways with Lato on the site), so it is written down under "Not fixed".

- New check `font-hinting`: the site's own WOFF2 fonts that carry hinting (instructions only Windows uses for small
  text), with what each file would lose without it, worked out by compressing the font again without them. Google
  Fonts sends phones files without hinting; Fontsource's files keep it. Fonts recipe step 9 removes it with
  fonttools. On Hugo's Stack theme: 18 KB per page, LCP 1.58 s to 1.43 s on the gallery post.
- Scroll-driven animations (`animation-timeline: scroll()` or `view()`) are marked "scroll-driven": they redraw only
  while their element scrolls. When every animation listed is one (or a cheap color or visibility change), the
  finding goes last. Stack's sideways category list fades its edges this way.
- A request chain of one script the page links itself (no redirect) goes last with "only a script the page links
  itself": nothing waits on another file. On Stack's posts a 1.6 KB `gallery.js` imported by an inline module script
  had been ranked above the Google Fonts stylesheet.
- lcp-image and fonts recipes, Hugo: change a theme's file through a copy at the same path in the site's own
  `layouts/` folder. On Stack, the post header partial without `loading="lazy"` took the gallery post from 97 to
  100 and LCP from 2.5 s to 1.5 s; the head partial with Lato on the site took a post's LCP from 2.3 s to 1.7 s and
  CLS to 0.
- Seventeenth real example: [Hugo theme Stack](examples/hugo-theme-stack.md). Three fixes, each measured twice:
  posts 97-98 to 100, gallery post LCP 2.5 s to 1.43 s, Markdown post 2.43 s to 1.65 s, CLS to 0.

- The audit no longer says "JavaScript draws" an LCP element that is plain HTML when Lighthouse's label for it has
  several lines (a header with a form: its hidden labels sit between the lines in the HTML), or when the label is
  only a selector (an element with no text). Found on Start Bootstrap's Landing Page and New Age.
- Render-blocking files are ranked by the costliest file's time when that is more than Lighthouse's estimate for the
  whole check. On Creative they moved from 10th to 5th; on Landing Page, loading the two blocking files from other
  servers without blocking took the first paint from 1.5-1.6 s to 0.9 s, close to the costliest file's 895 ms.
- Stylesheets are fetched with Chrome's user agent, so Google Fonts gives the same `.woff2` files Chrome downloads;
  `icon-italic` now shows the italic file and its size for Google Fonts too, and names only the fonts whose italic
  files were downloaded ("A, B and C fonts" when several were).
- Sixteenth real example: [Start Bootstrap Landing Page](examples/startbootstrap-landing-page.md). Four fixes, each
  measured twice: 75 to 98, first paint 1.5 s to 1.2 s, LCP 11.0 s to 2.25 s, 2.2 MB to 242 KB. It records a fix
  that moved nothing (a 15 KB italic font) and one that made LCP worse until the next (the whole icon font moved to
  the site). The fonts recipe now says to cut an icon font in the same change that moves it.
- New check `icon-italic`: icons written as empty `<i>` tags make the browser download the italic file of the page's
  text font, even with no italic text, when the icon CSS sets `font-style: normal` only on `::before` (Bootstrap
  Icons). Read from the page's HTML and CSS; the finding gives the CSS line that fixes it. Fonts recipe step 8. On
  Start Bootstrap's Creative: 98 KB less, 93 to 96, LCP 3.2 s to 2.7 s.
- Render-blocking lightbox and gallery stylesheets (SimpleLightbox, GLightbox, Fancybox, PhotoSwipe and others) are
  marked "a lightbox, only used after a click", and the render-blocking recipe says how to load them without
  blocking. On Creative it moved the first paint from 1.42 s to 1.05 s, but only once the other CDN files were gone.
- Fonts recipe step 6 (keep only the icons a site uses) works for Bootstrap Icons as well as Font Awesome, with the
  icon class prefix as a variable; same result as before on Font Awesome's CSS.
- unused-code recipe: import only the Bootstrap parts a Sass-built site uses (Creative: CSS 29 KB to 19 KB gzipped,
  first paint 1.2 s to 1.05 s); modern-javascript recipe: ask Sass for compressed CSS.
- Fifteenth real example: [Start Bootstrap Creative](examples/startbootstrap-creative.md). Six fixes, each measured
  twice: 77 to 97, first paint 1.8 s to 1.05 s, LCP 5.8 s to 2.6 s, 1.2 MB to 342 KB. It also records what didn't
  help on its own (the lightbox CSS before the other fixes) and what made LCP worse for a while (fonts moved to the
  site while the header image was still big).
- New check `icon-script`: icon scripts that carry every icon of their set (Font Awesome's SVG + JS `all.js`,
  `solid.js`, `brands.js`, `regular.js`, and the browser builds of Feather and Lucide), 20 KB or more, from the
  measured requests. The fonts recipe's new step 7 has a script that draws Font Awesome icons as `<svg>` in the built
  pages and removes the script tag. Icon notes now name only the icon set, not the address twice.
- Fourteenth real example: [Start Bootstrap Agency](examples/startbootstrap-agency.md), a plain HTML Bootstrap theme.
  Icons drawn at build time (64 to 82, first paint 4.5 s to 1.5 s), fonts copied to the site (first paint 1.5 s to
  1.05 s), smaller images (82 to 99, LCP 4.9 s to about 2 s, 1.1 MB to 391 KB), each measured twice.
- Plain HTML sites whose pages are built into `dist/`, `build/`, `_site/` or `out/` (Start Bootstrap's templates
  build Pug into `dist/`) are recognized; `init` and the audit's start hint suggest `npm run build && npx serve dist`.
- A redirect in a request chain is shown once with the note "reached through a redirect", and the request-chains
  recipe says to link the final address. Before, the same file was listed twice ("(x2)").
- Render-blocking files are sorted by time even when Lighthouse gives one of them no time; that file goes last.
- lcp-image recipe: for a CSS background hero, make the image small before trying a preload. On Agency the preload
  helped the 233 KB JPEG (LCP 4.88 s to 4.73 s) and not the 13 KB WebP.
- New check `icon-font`: icon fonts (Font Awesome, Material Icons, Bootstrap Icons, Glyphicons, Ionicons and
  others, by their file names) of 20 KB or more, from the page's measured requests. The fonts recipe's new step 6
  cuts them down to the icons the built pages use with fonttools, then cuts the icon CSS the same way. On
  [beautiful-jekyll](examples/beautiful-jekyll.md) (day three): the two fonts went from 274 KB to 3 KB, the home page
  from 85 to 96, LCP 4.4 s to 2.7 s, first paint 1.35 s to 1.2 s on every page, about 285 KB less per page.
- When text jumps because web fonts arrive, the finding says what the page's CSS is missing: no sized fallback at
  all, which web fonts have none, or fallbacks that are declared but named in no `font-family` list (found on
  beautiful-jekyll). Icon fonts are left out.
- Render-blocking files (and other lists with times) are shown longest first, before the list is cut to 10, so the
  file that costs most is never dropped.
- With `--runs`, the report notes when the LCP element was not the same in every run, and the warning about runs
  that disagree names each element with its runs and LCP instead of blaming a busy machine. On beautiful-jekyll's
  home page one build gave 2.8 s when the subheading was the largest and 4.4 s when the first post's text was, so
  the score was 94 or 83 depending on which won more runs. `compare` says so too.
- The layout-shift finding says what made each element move ("Web font" with the font file, "Unsized image element"
  with the image, "Injected iframe"). When every cause is a web font, it points to the fonts recipe, whose step 5 now
  shows how to give the fallback font the web font's sizes with Capsize. On beautiful-jekyll, self-hosted fonts with
  `font-display: swap` made the pages jump (CLS 0.099, 0.116, 0.066); with sized fallbacks CLS was 0.002 to 0.004.
- Blocking files from another server than the page (a CDN's Bootstrap, Google Fonts' CSS) are marked "from another
  server" in the audit. The render-blocking recipe shows how to copy a CDN stylesheet to the site and check it's the
  same file by its `integrity` hash: on beautiful-jekyll, first paint went from 1.8 s to 1.5 s on every page.
- [beautiful-jekyll](examples/beautiful-jekyll.md) has a second day: CDN stylesheets and fonts copied to the site,
  first paint 1.8 s to 1.35 s on every page, the post's LCP 5.5 s to 4.7 s. It also corrects the first day's home page
  LCP: the same build measured again gave 4.5 s, because the largest element switches between two elements.
- Thirteenth real example: [beautiful-jekyll](examples/beautiful-jekyll.md). Home page 82 to 94, LCP 4.7 s to 2.8 s,
  913 KB to 524 KB, from resizing two images. Adding `display=swap` to its Google Fonts took a post's CLS from 0.004 to
  0.117, so the fonts recipe now says to check CLS after adding swap.
- **Jekyll** is detected (`_config.yml` with a Gemfile, Jekyll's folders or a theme), even with a package.json.
  `init` prints `JEKYLL_ENV=production bundle exec jekyll build && npx serve _site`, and seven recipes have Jekyll
  fixes. The dev-server warning names `jekyll serve`, with `--livereload` from the HTML and without it from WEBrick's
  Server header.
- New check `unused-preload`: `<link rel="preload">` files the page doesn't use. When the HTML preloads anything,
  the audit loads the page once more in Chrome and lists preloaded fonts that no text on the page is drawn in (an
  italic font on a page without italics; Chrome doesn't warn about these), font preloads without `crossorigin`
  (downloaded twice), and any other preload Chrome reports as unused 3 seconds after the page loaded.
- Twelfth real example: [the Hugo docs site](examples/hugo-docs.md) (792 pages). Every page already scored 100;
  WOFF2 fonts saved 40 KB on every page, and preloading only the regular font took the home page from 463 KB to
  341 KB.
- New check `old-font-format`: fonts sent as TTF, OTF or WOFF instead of WOFF2, from the page's measured requests
  (Lighthouse 13 no longer checks the format). Found on the Hugo docs site, where two TTF fonts were 202 KB gzipped
  and 161 KB as WOFF2. The fonts recipe shows how to convert a font, and says to preload only the fonts the top of
  the page uses.
- **Hugo** is detected from its config (`hugo.toml`, `config/_default/`, or an older `config.toml` next to
  `content/` and a theme), even when the site has a package.json for Tailwind. Recipes show it the plain HTML fixes,
  and `init` prints `hugo --gc --minify && npx serve public` to measure the build instead of `hugo server`. Checked
  on the real Hugo docs site. Ten recipes have Hugo fixes (image render hooks with `.Process` and sizes, Hugo Pipes
  CSS and `js.Build`, fingerprinted files and caching, `buildStats` for Tailwind), each snippet checked on Hugo 0.171.
- The dev-server warning names `hugo server` (it said "live-reload server"), checked on a real Hugo dev page and its
  minified build.
- A `--pages` file can list local addresses the way servers print them (`localhost:3000/blog/`, `:4321/about/`).
  They used to be joined to the site's address as if they were paths, which made an address Chrome can't open.
- `vitalsfix recipe` also takes a check id from the audit's JSON (`recipe image-delivery-insight`, or without
  `-insight`) and metric names (`recipe lcp`, `recipe inp`, `recipe ttfb`), and suggests the closest recipe for a
  typo ("Did you mean images?").
- Before Chrome starts, the audit checks that the page answers. When no server is running it says so and prints
  the command that starts your framework's production build (it used to fail with Lighthouse's "Chrome prevented
  page load with an interstitial"). A 404 or 500 page, an unknown host and a port browsers refuse (6000, 5060...) get
  their own plain message.
- `audit localhost:4321` works: a local address with no `http://` (as many dev and preview servers print it) gets
  `http://` added, and `:3000` means `http://localhost:3000`. For other sites the error shows how to write the
  address (`https://example.com`) instead of only saying it is wrong.
- Eleventh real example: [SvelteKit blog starter](examples/sveltekit-blog-starter.md). The render-blocking recipe
  tells SvelteKit sites to import their CSS instead of linking it from `static/` (blog list first paint 1680 to
  753 ms), and the images recipe shows `<enhanced:img>` with image paths from frontmatter (blog list 427 to 139 KB).
- Fixed: the audit said the LCP element was "not in the HTML" on prerendered pages in two cases, found on a real
  SvelteKit blog: an image whose long address Lighthouse shortens with "…", and text that runs into a tag
  (`<strong>hydration</strong>.`).
- With `--runs 3` or more, the audit warns when the runs disagreed a lot on first paint or LCP (the slowest at least
  40% and 300 ms slower), and `compare` says a change that size can be noise. On a SvelteKit blog post, 5 runs of the
  same build gave a first paint of 753 ms in some and 1.4 s in others. Reports save the lowest and
  highest values as `runs`.
- On a dev server's page the audit no longer says the LCP element "is not in the HTML": VitePress's dev server sends
  an empty page and draws everything with JavaScript, while its build has the text in the HTML. Found on a real
  VitePress dev page, where the audit pointed at the client-rendering recipe by mistake.
- The dev-server warning names VitePress's dev server (it was called "Vite dev server"), checked on real VitePress
  1.6 and 2.0 alpha dev pages.
- The "LCP time goes to" hint warns when its shares can't be trusted. They come from the real page load on your
  machine, but the score's LCP is simulated on a slow phone network. On the slow test site the real LCP was 75 ms and
  the simulated one 12.2 s: the shares said "mostly drawing" while the biggest problem was a 4 MB image download.
- **VitePress and Docusaurus** are detected. Every recipe has fixes for both, `init` prints how to build and serve
  them for measuring, and VitePress gets the Vue fixes instead of single-page app advice. Docusaurus is served with
  `npx serve build`, because `docusaurus serve` sends files with no compression or caching.
- New check `early-prefetch`: lists files that `<link rel="prefetch">` downloads while the page is still loading,
  and says when the page downloads one of them twice. Found on a real VitePress site, where removing four of them
  moved LCP from 2.3 s to 2.0 s.
- Color transitions (a link changing color on hover) and visibility-only animations are ranked last and marked
  "cheap, fix last".
- The dev-server warning now catches Docusaurus's dev server, checked on real pages.
- Ninth and tenth real examples: [Vite PWA docs](examples/vitepress-docs.md) (VitePress, home page 97 to 99, LCP
  2.7 s to 2.2 s) and the [Docusaurus starter](examples/docusaurus-starter.md) (blog post 633 KB to 283 KB).
- The npm package now includes this changelog, so `npm` users can see what changed without opening GitHub.

## 0.1.2 (2026-12-08)

0.1.1 was tagged but never reached npm: its release check failed on the newest npm (see the last item). 0.1.2 has
everything below.

- The package test reads `npm pack --json` from npm 12 too (an object instead of a list), and the release workflow
  stays on npm 11, so a new major npm version can't break a release by surprise.

- New check `font-family-mismatch`: the audit reads the page's CSS and warns when a `font-family` name almost
  matches an `@font-face` name ("MontserratVariable" for "Montserrat Variable"). The browser then never loads the
  font and nothing else warns about it.
- Seventh real example: [Next.js blog starter](examples/nextjs-blog-starter.md). The render-blocking recipe names
  Next.js's `inlineCss` option and the images recipe says to give `next/image` a `sizes`, both with the measured
  numbers.
- Eighth real example: [Nuxt starter](examples/nuxt-starter.md). The server recipe says Nuxt's own server sends
  files uncompressed, with `compressPublicAssets` and prerendering and the measured numbers.
- The dev-server warning now catches SvelteKit's dev server (its pages have no `/@vite/client` tag, so it slipped
  through), and names Astro's and Nuxt's instead of calling them "Vite". Checked on real dev and production pages of
  each starter, saved as test fixtures.

## 0.1.0 (2026-12-07)

First release on npm.

- **Commands:** `audit` (Lighthouse 13, median of `--runs`, phone or `--desktop`), `compare` (before and after,
  exit code 1 when slower), `recipe` (how to fix each problem) and `init` (sets up Claude Code, Cursor or Codex).
- **16 recipes:** images, lcp-image, render-blocking, unused-code, layout-shift, caching, fonts, request-chains,
  third-parties, server, main-thread, dom-size, modern-javascript, page-weight, animations, client-rendering.
- **Frameworks:** Next.js, Nuxt, Astro, SvelteKit, Gatsby, React Router / Remix, Vite with React, Vue or Svelte,
  Create React App, Eleventy, WordPress and plain HTML are detected, and recipes show only their fixes.
- **Several pages:** `audit url1 url2`, `--pages file` and `--sitemap url`, with a summary of problems shared by
  several pages; `compare` takes two folders.
- **CI:** `--budget` (exit code 1 when over), `--markdown` for GitHub job summaries and pull request comments,
  `--json`.
- **Hints:** where the LCP time goes and which recipe shortens it, a warning when the LCP element is drawn by
  JavaScript, a warning when the page comes from a dev server, and a warning in `compare` when two reports were
  measured differently.
- **Real results:** six open-source sites measured before and after, in [`examples/`](examples/).
