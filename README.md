# vitalsfix

**Make any website fast, and prove it.** Your AI coding agent measures the page with Lighthouse, fixes what's slow
one change at a time, and keeps a fix only when the before and after scores prove it helped.

Works with **Claude Code**, **Cursor** and **Codex**, or on its own from the command line.

[![npm](https://img.shields.io/npm/v/vitalsfix.svg)](https://www.npmjs.com/package/vitalsfix)
[![CI](https://github.com/TejasSinha12/vitalsfix/actions/workflows/ci.yml/badge.svg)](https://github.com/TejasSinha12/vitalsfix/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)

![vitalsfix finds what makes a page slow, then proves the fix: score 52 to 87, largest paint 12.2 s to 4.1 s](docs/demo.gif)

*A real run on the deliberately slow test site in `test/fixtures`: audit, fix with the recipes, compare.*

## Try it

```bash
npx vitalsfix init        # adds the skill for Claude Code (and Cursor / Codex if your project uses them)
```
Start your production build and ask your agent *"make this site faster"*. Or run it yourself:
```bash
npx vitalsfix audit http://localhost:3000
```

## Real results

Real runs on popular open-source projects, phone settings, measured before and after. Every step is written up.

| Project | What changed |
|---|---|
| [3D developer portfolio](examples/3d-portfolio.md) (Vite, React, three.js) | Score 77 → 95, download 22.6 MB → 2.6 MB |
| [React portfolio](examples/react-portfolio.md) (Create React App) | Score 68 → 83 |
| [Next.js blog starter](examples/nextjs-blog-starter.md) | First paint 905 → 649 ms on a post, 755 → 606 ms on the home page, 28 to 41 KB less |
| [Nuxt starter](examples/nuxt-starter.md) | Page weight 183 KB → 62 KB, first paint 800 → 660 ms |
| [React Router starter](examples/react-router-starter.md) | First paint 1.5 s → 0.76 s; a font preload shown *not* to help |
| [Gatsby blog starter](examples/gatsby-starter-blog.md) | Every page 150 ms sooner, home page HTML 52 KB → 18 KB |
| [Vite PWA docs](examples/vitepress-docs.md) (VitePress) | Score 97 → 99, LCP 2.7 s → 2.2 s, 47 KB less |
| [Docusaurus starter](examples/docusaurus-starter.md) | Blog post 633 KB → 283 KB (author photos and banner) |
| [SvelteKit blog starter](examples/sveltekit-blog-starter.md) | Post 95 → 97, LCP 2.9 s → 2.4 s; blog list 432 KB → 139 KB |
| [AstroPaper](examples/astro-paper.md) (Astro) | Already scored 100; still 30% less to download |
| [Eleventy blog starter](examples/eleventy-base-blog.md) | Largest paint 1.05 s → 0.90 s on a post |
| [beautiful-jekyll](examples/beautiful-jekyll.md) (Jekyll) | Home 913 KB → 239 KB; first paint 1.8 s → 1.2 s on every page; home 85 → 96 and LCP 4.4 s → 2.7 s from cutting Font Awesome to its 14 icons; CLS 0.054 → 0.004 with sized fallback fonts |
| [Start Bootstrap Agency](examples/startbootstrap-agency.md) (plain HTML, Bootstrap) | Score 65 → 99, first paint 4.3 s → 1.1 s, LCP 8.0 s → 2.1 s, 1.6 MB → 391 KB; Font Awesome's 520 KB icon script replaced by 10 SVG icons |
| [Start Bootstrap Creative](examples/startbootstrap-creative.md) (plain HTML, Bootstrap) | Score 77 → 97, first paint 1.8 s → 1.1 s, LCP 5.8 s → 2.6 s, 1.2 MB → 342 KB; a 98 KB italic font that only the icon tags asked for |
| [Start Bootstrap Landing Page](examples/startbootstrap-landing-page.md) (plain HTML, Bootstrap) | Score 75 → 98, first paint 1.5 s → 1.2 s, LCP 11.0 s → 2.25 s, 2.2 MB → 242 KB; fonts moved to the site made LCP worse until the icon font was cut to 6 icons |
| [Start Bootstrap Grayscale](examples/startbootstrap-grayscale.md) (plain HTML, Bootstrap) | Score 64 → 100, first paint 4.6 s → 1.05 s, LCP 8.9 s → 1.9 s, 1.7 MB → 182 KB; a 523 KB photo near the end of the page downloaded with the first screen, and a smaller picture that changed the layout until `look` found it |
| [Hugo theme Stack](examples/hugo-theme-stack.md) (Hugo) | Posts 97-98 → 100, gallery post LCP 2.5 s → 1.43 s, CLS → 0; Lato on the site without its Windows-only hinting, 18 KB less per page |
| [Fuwari](examples/fuwari.md) (Astro) | Already 100 on most pages; a post with a GitHub card from LCP 3.2-3.9 s in some runs to 1.5 s in all, then first paint 1.5 s → 1.1 s with the CSS in the HTML |
| [AstroWind](examples/astrowind.md) (Astro, Tailwind CSS) | Already 97 to 100; first paint 0.90 s → 0.75-0.81 s with the CSS in the HTML, blog list 411 KB → 347 KB with links prefetched on hover; three changes that made no difference |
| [HTML5 UP Dimension](examples/html5up-dimension.md) (plain HTML, jQuery) | Score 81-84 → 100, LCP 2.9-3.2 s → 0.9 s, CLS 0.19 → 0.002, 246 KB → 163 KB; the page no longer hides itself until everything has loaded (its opening animation goes too) |
| [HTML5 UP Forty](examples/html5up-forty.md) (plain HTML, jQuery) | Score 84 → 100, first paint 1.6 s → 0.9 s, LCP 4.4 s → 1.8 s, 639 KB → 109 KB; the 192 KB picture behind the first screen was a CSS background, which Lighthouse's image check skips (placeholder pictures, real photos shrink less) |
| [HTTPX docs](examples/httpx-docs.md) (MkDocs, Material) | Score 75 → 99, first paint 1.5 s → 0.8 s, LCP 8.4 s → 2.0 s, 1.6 MB → 258 KB; copying Google's fonts to the site with the `privacy` plugin made LCP worse, so system fonts were used (the text changes look) |
| [Scrapy docs](examples/scrapy-docs.md) (Sphinx, Read the Docs theme) | Score 82 → 98, LCP 4.7 s → 1.8 s, 601 KB → 187 KB; a long page 75 → 98, LCP 7.1 s → 2.0 s; one word in the CSS, `font-display: swap`, did almost all of it |
| [The Rust book](examples/rust-book.md) (mdBook) | Copies of two live pages: score 90 → 100 and 96 → 100, LCP 2.0 s → 1.1 s, 347 KB → 117 KB, with the reader's own fonts and deferred scripts |
| [NumPy's, pandas' and scikit-learn's docs](examples/numpy-pandas-docs.md) (Sphinx, pydata theme) | Copies of the three live home pages: score 46 → 98, 37 → 90-97 and 66 → 97, NumPy's LCP 5.5 s → 1.8 s, by leaving out scripts nothing on the page uses, among them a 2.8 MB search index |
| [Quarto docs](examples/quarto-docs.md) (Quarto) | Home 74-77 → 92, LCP 3.6-3.9 s → 2.0 s; a page with a diagram 46-47 → 85, LCP 7.4 s → 2.0 s; a new Quarto site 89 → 98; every text and picture in the same place |
| [CSS tricks docs](examples/docsify-css-tricks.md) (Docsify) | On a slowed connection: score 40 → 83, LCP 9.1 s → 4.0 s, CLS 0.59 → 0.09, 1.9 MB → 0.7 MB; the search box no longer downloads all 52 pages; the usual `defer` would have removed it |
| [A portfolio drawn by JavaScript](examples/angular-portfolio.md) (Angular) | First paint 3.1 s → 0.7 s on a slowed connection, score 88 → 100 (home) and 95 (about, 2.9 MB → 458 KB), by prerendering; Lighthouse's calculated times said it got slower |
| [A personal site and blog](examples/tanstack-start-blog.md) (TanStack Start) | An article 95 → 100, LCP 3.0 s → 0.9 s, by changing one tag that made React draw the page twice; home page 2.7 MB → 831 KB |
| [Hugo docs](examples/hugo-docs.md) (gohugo.io, 792 pages) | Already 100; home page 463 KB → 341 KB with WOFF2 fonts and one preload less |

> vitalsfix is new and improves every day. Open an issue for any slow pattern it misses.

## How it works

1. **Measure** a production build with Lighthouse 13, three runs for a stable number.
2. **Rank** what's slow, biggest win first, in plain words, with the exact elements and files.
3. **Fix** one problem at a time. Each problem links to a recipe. vitalsfix detects your framework (Next.js, Nuxt,
   Angular, Analog, Astro, SvelteKit, Gatsby, React Router / Remix, TanStack Start, Vite with React or Vue, Create React App, Eleventy, Hugo, Zola, Jekyll, Hexo,
   MkDocs, Zensical, Sphinx, Pelican, mdBook, Quarto, Docsify, VitePress, VuePress, Docusaurus, WordPress, plain HTML) and shows only the fixes for it.
4. **Prove** it: measure again and compare. A change that makes the page slower is undone.

## What it tells you that a Lighthouse report doesn't

vitalsfix runs Lighthouse, then reads the page's HTML and CSS itself. That finds things a Lighthouse report can't
show, all found on real sites first:

- **A font that never loads.** `font-family: "MontserratVariable"` next to an `@font-face` called
  `"Montserrat Variable"`: the font is downloaded (or inlined) but never used, and nothing in Lighthouse says so. Found
  in the [Gatsby blog starter](examples/gatsby-starter-blog.md), where every page carried the unused font's CSS.
- **Text that waits for its font.** On a quick local server Lighthouse sees no wait and says nothing. vitalsfix reads the
  `@font-face` rules: on [Scrapy's docs](examples/scrapy-docs.md) changing `block` to `swap` took the score from 82 to 98.
- **Fonts with every language in them.** It counts the characters in your font files and on your page: "2,163 characters,
  this page uses 66".
- **Fonts in an old format.** Lighthouse 13 no longer checks whether fonts are WOFF2. The
  [Hugo docs](examples/hugo-docs.md) scored 100 on every page while sending two TTF fonts: 202 KB gzipped, 161 KB as
  WOFF2.
- **Preloaded fonts the page never uses.** It loads the page once more in Chrome and lists each preloaded font no
  text is drawn in (Chrome doesn't warn about these), and font preloads missing `crossorigin`, which download twice.
  The [Hugo docs](examples/hugo-docs.md) home page preloaded a 103 KB italic font and had no italic text.
- **Icon fonts downloaded whole.** Font Awesome's two fonts are 268 KB for about 2,000 icons; Lighthouse sees two
  compressed, cached fonts. On [beautiful-jekyll](examples/beautiful-jekyll.md), cutting them to the 14 icons the
  site shows took the home page from 85 to 95 and its LCP from 4.4 s to 2.9 s.
- **Icon scripts that carry every icon.** Font Awesome's `all.js` (the SVG + JavaScript version) is 520 KB to
  download for about 2,000 icons, linked in the `<head>`. Lighthouse calls it render-blocking, not mostly unused
  icons. On [Start Bootstrap's Agency](examples/startbootstrap-agency.md), drawing its 10 icons as SVG at build time
  took the page from 64 to 82 and the first paint from 4.5 s to 1.5 s.
- **Icons that download the italic font.** Icons written as `<i>` tags are italic, so the browser loads the page's
  italic font for them even when no text is italic; Bootstrap Icons doesn't reset it. On
  [Start Bootstrap's Creative](examples/startbootstrap-creative.md) that was 98 KB, and one CSS line took the page
  from 93 to 96 and LCP from 3.2 s to 2.7 s.
- **Fonts that carry hinting only Windows uses.** Google Fonts sends phones fonts without hinting, but a font copied
  to your site (Fontsource's files) keeps it for everyone. vitalsfix reads each WOFF2, WOFF and TTF file and says
  what it would lose: on [Hugo's Stack theme](examples/hugo-theme-stack.md) it said 18 KB, and removing it took the gallery post's
  LCP from 1.58 s to 1.43 s.
- **Fonts named .woff2 that aren't WOFF2.** The server sends them as WOFF2, so Lighthouse says nothing. vitalsfix
  reads the first bytes of each of the site's fonts and lists a WOFF or TTF file behind a `.woff2` name.
- **Prefetches that start too early.** `<link rel="prefetch">` for later pages downloads while this page is still
  loading, sometimes files the page already has. Removing four on the [Vite PWA docs](examples/vitepress-docs.md)
  moved LCP from 2.3 s to 2.0 s.
- **Icons and data fetched from another server's API.** A request chain that ends at `api.iconify.design` or a
  service's API is marked, and a long chain prints its last steps. On [Fuwari](examples/fuwari.md) a post's GitHub
  card was filled from `api.github.com` in the reader's browser; filled at build time, the post's LCP went from 3.2-3.9 s
  in some runs to 1.5 s in all of them.
- **The script that makes the page jump.** Lighthouse names images, fonts and iframes as causes of layout shift, not a
  script that hides or shows something. When a page jumps, vitalsfix loads it once more on slow 4G and says what
  happened right before: on [HTML5 UP's Dimension](examples/html5up-dimension.md), "header moved 102 px down right
  after a script hid div#main". One attribute in the HTML took CLS from 0.75-0.82 to 0.105.
- **A page that hides itself until everything has loaded.** Some templates make their first screen transparent and show
  it after the `load` event. Lighthouse only shows a late largest element; vitalsfix names the class and what it hides.
- **Pictures far down the page that download at once.** Lighthouse 13 dropped its check for them. vitalsfix lists each
  one with its distance from the first screen, CSS backgrounds too, where `loading="lazy"` can't be used. On
  [Start Bootstrap's Grayscale](examples/startbootstrap-grayscale.md) that was 873 KB.
- **Pictures nobody can see.** Closed tabs, the logo for the other color scheme, the desktop's banner on a phone: Chrome
  downloads an `<img>` that `display: none` hides, and Lighthouse only adds up the bytes. On the home page of Quarto's docs
  that was 419 KB. `loading="lazy"` stops it.
- **Pictures and data inside the HTML.** A 290 KB picture written into a test page as a `data:` address took its first paint from 0.6 to 2.1 s, and
  Lighthouse listed nothing: to it the page had no picture. vitalsfix says how much of the HTML is pictures, drawings and data for scripts, and
  how much of a stylesheet.
- **Video players and maps below the first screen.** They load with the page, and Lighthouse misses most of what another site's frame downloads:
  a test page with a 265 KB player weighed "1.5 KB". vitalsfix says how far down each one is, and when `loading="lazy"` is not enough.
- **The same library twice, and a tab icon of 800 KB.** Two jQuery files from a theme and a plugin, or the designer's logo as the site's icon, are
  counted by Lighthouse and named by nobody.
- **A heavy CSS background behind the first screen.** Lighthouse's image check skips CSS backgrounds. vitalsfix reads the
  picture and compares it with the box it fills: on [HTML5 UP's Forty](examples/html5up-forty.md) a 192 KB JPEG with
  2.3 times the pixels a phone can show. A small one alone took the page from 84 to 92.
- **Which savings are for a second visit.** Lighthouse promised 2.6 s of LCP for caching on that page; with a year of
  caching the score and LCP stayed the same, because it always measures a first visit. vitalsfix says so and ranks it low.
- **Runs that disagree.** With `--runs 3` or more it warns when the runs differ a lot, and `compare` says a change that
  size can be noise. Five runs of one [SvelteKit blog post](examples/sveltekit-blog-starter.md) gave a first paint of
  753 ms in some and 1.4 s in others.
- **When Lighthouse's LCP breakdown can't be trusted.** The shares come from the real load on your machine, the score's
  LCP from a simulated slow phone. On the slow test site they were 75 ms and 12.2 s, and the shares pointed at
  drawing while a 4 MB image was the real problem.
- **Content that JavaScript draws.** It checks whether the LCP element is in the HTML the server sends. If not, the
  page is client-rendered, and image and CSS fixes won't help much until that changes.
- **HTML that React or Svelte throws away.** One `<p>` inside another and the whole page is drawn again, though it looks the same.
  On a real article that was the difference between an LCP of 3.0 s and 0.9 s. vitalsfix says so and names the element.
- **Times that are too good to be true.** Lighthouse loads a page at full speed and calculates what a slow phone would see. On
  an [Angular portfolio](examples/angular-portfolio.md) drawn by JavaScript that gave a first paint of 0.6 s; with the
  connection slowed for real it was 3.1 s. vitalsfix says when this can happen, and `--throttled` measures it.
- **A dev server.** Measuring `npm run dev` gives meaningless numbers. vitalsfix recognises the dev servers of
  Next.js, Angular, Analog, Vite, Astro, Nuxt, SvelteKit, React Router, TanStack Start, Gatsby, Docusaurus, VitePress, VuePress, Eleventy, Hugo, Zola, Jekyll, Hexo, MkDocs, Sphinx, Pelican, mdBook, Quarto, Docsify and more,
  and says so.
- **Problems shared by every page.** Audit several pages and it lists what they have in common: that's the shared
  layout, so one fix covers them all.

## Use it with your AI agent

In your project folder:
```bash
npx vitalsfix init
```
Then start your production build and ask your agent *"make this site faster"*.

`init` installs the Claude Code skill in `.claude/skills/`, and also the Cursor rule (`.cursor/rules/`) and an
`AGENTS.md` section for Codex when your project already uses them. Pick them yourself with `--claude`, `--cursor`,
`--codex`, or install the Claude Code skill for all your projects with `--global`. Running it again updates the files
and never adds anything twice.

To do it by hand instead: copy [`skills/vitalsfix`](skills/vitalsfix) into `.claude/skills/`,
[`agents/cursor/vitalsfix.mdc`](agents/cursor/vitalsfix.mdc) into `.cursor/rules/`, or add
[`agents/AGENTS.md`](agents/AGENTS.md) to your `AGENTS.md`.

## Use it yourself

```bash
npx vitalsfix audit <url> --runs 3 --out .vitalsfix/before.json
npx vitalsfix recipe images
# ...fix, rebuild...
npx vitalsfix audit <url> --runs 3 --out .vitalsfix/after.json
npx vitalsfix compare .vitalsfix/before.json .vitalsfix/after.json
```

| Command | What it does |
|---|---|
| `init` | Set up Claude Code, Cursor or Codex in this project |
| `audit <url> [more urls]` | Measure pages and list what makes them slow. `--block googletagmanager.com` to see what a script costs, `--runs 3` for a median, `--desktop`, `--throttled` (slow the connection for real), `--dark`, `--out file`, `--json`, `--markdown`, `--budget`, `--pages file`, `--sitemap url` |
| `compare <before> [after]` | Score and Core Web Vitals changes, fixed and new problems. Without `after`, the last audit is used. Two folders are compared page by page. Exits 1 if it got slower |
| `look <url>`, then `look <before> <after>` | Did the fix change how the page looks? Compares the place, size and color of every text and picture on a phone and a desktop. Exits 1 if something changed |
| `recipe [name]` | How to fix a problem, for your framework. `--framework <id>` to choose, `--all` for every framework |

### Does it still look the same?

A smaller picture can make a page faster and wrong. Note where everything is before you start, and check after each fix:

```bash
npx vitalsfix look http://localhost:3000        # saved to .vitalsfix/look.json
# ...fix, rebuild...
npx vitalsfix look .vitalsfix/look.json http://localhost:3000
```

It loads the page at a phone's and a desktop's size, scrolls through it, and says what moved, what changed size, color,
gradient or text weight, what is gone and which pictures no longer load. It can't see blurry pictures, or a menu that is closed.

Add `--dark` for a page with a dark version: CSS that only dark mode uses is easily removed as "unused". It is compared in the mode it
was saved in.

A part that changes by itself, such as an ad or today's date, can be left out with `--ignore ".ad-slot"` (any CSS selector, as often as you
like). Comparing leaves it out too.

For several pages, choose them like in `audit`. They are saved as a folder, one file per page, and compared together:

```bash
npx vitalsfix look --sitemap http://localhost:3000 --limit 5     # saved to .vitalsfix/look/
npx vitalsfix look .vitalsfix/look http://localhost:3000
```

`--markdown` on the second command prints the answer for a pull request comment.

### Several pages at once

Give `audit` more than one page to see them side by side, and which problems they share. A problem on every page is
almost always in the shared layout, so one fix covers them all. `--out` is then a folder, with one report per page:

```bash
npx vitalsfix audit http://127.0.0.1:8091/ http://127.0.0.1:8091/blog/fourthpost/ http://127.0.0.1:8091/blog/firstpost/ --runs 5 --out .vitalsfix/before
# ...fix, rebuild, audit again with --out .vitalsfix/after...
npx vitalsfix compare .vitalsfix/before .vitalsfix/after
```

```
3 pages

  Page             Score      LCP     CLS      TBT    Weight  Problems
  home               100   624 ms   0.000     0 ms      9 KB  2
  blog-fourthpost    100    1.1 s   0.000     0 ms     30 KB  3
  blog-firstpost     100   602 ms   0.000     2 ms     10 KB  2

On several pages, so probably in the shared layout (one fix covers them all)
  - Files wait on other files before they start loading (3 of 3 pages)  fix: vitalsfix recipe request-chains
  - Files are not cached, so every visit downloads them again (3 of 3 pages)  fix: vitalsfix recipe caching
```

(From [the Eleventy example](examples/eleventy-base-blog.md).) `--budget` works with several pages too: the audit
fails if any page is over. A page that can't be measured is named at the end, and the others are still saved (exit
code 2).

Too many pages to type? Let the site's sitemap choose them, or list them in a file:

```bash
# pages from the sitemap, measured on your local build even if the sitemap lists https://your-site.com
npx vitalsfix audit --sitemap http://localhost:4321/sitemap-index.xml --limit 5 --runs 3 --out .vitalsfix/before

# or a file with one page per line: full addresses, or paths joined to the address given ("#" starts a comment)
npx vitalsfix audit http://localhost:4321 --pages pages.txt
```

The site's address is enough for `--sitemap` when the sitemap is in a usual place (`sitemap.xml`, `sitemap-index.xml`,
`wp-sitemap.xml`) or named in `robots.txt`. `--only /docs/` takes one section, `--skip "/tags/,*/print/"` leaves pages out. It reads `.xml.gz` files too, follows sitemap indexes and picks at most `--limit` pages (10 by default), spread over the site's sections:
the home page, then one page from `/blog/`, one from `/docs/` and so on, before a second blog post. Pages in one section
usually share a template, so this finds more different problems than the first ten blog posts would. The same command
picks the same pages again for the "after" run.

Needs Node 20+ and Chrome.

## Keep it fast in CI

`--budget` makes the audit exit with code 1 when the page is over budget, so a pull request that makes the site
slower fails its check. Give a minimum score (`--budget 90`) or limits for the score and Core Web Vitals:

```bash
npx vitalsfix audit http://localhost:4321 --runs 3 --budget score=90,lcp=2.5s,cls=0.1,tbt=200
```

A limit for one kind of file catches what a score can miss, such as a package that adds 200 KB of JavaScript to a page that is still
fast: `--budget js=300kb,images=1mb,requests=50` (also `css`, `fonts`, `media`, `html` and `weight` for everything). Sizes don't
change from run to run as times do, so one run is enough for them.

On GitHub, the action does that for you: it serves your build, waits until it answers, measures it and puts the result on the
job's summary page. Save this as `.github/workflows/speed.yml`:

```yaml
name: Speed
on: pull_request
jobs:
  speed:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 24 }
      - run: npm ci && npm run build
      - uses: TejasSinha12/vitalsfix@main
        with:
          url: http://localhost:3000
          serve: npx serve dist
          budget: score=90,lcp=2.5s
```

`url` takes several pages and `budget` several limits, one per line. `runs` (3), `wait` (60 seconds), `working-directory` and `args` (any other option of
`audit`, such as `--desktop` or `--sitemap http://localhost:3000`) are optional. Later steps can use the outputs `score` and
`report`. Runners differ in speed from one day to the next, so give the budget some room.

On other CI services, or without the action, start the server yourself and run the same audit:

```bash
npm run preview -- --port 4321 &
npx wait-on http://localhost:4321
npx vitalsfix audit http://localhost:4321 --runs 3 --budget score=90,lcp=2.5s --markdown > speed.md
```

`--markdown` prints the result as a Markdown table instead, so the job summary (or a pull request comment) shows the
score, Core Web Vitals, the budget and every problem with its recipe. The step still fails when the page is over
budget. `compare --markdown` does the same for a before and after:

```markdown
### vitalsfix: http://127.0.0.1:4199/

**Score 🟠 52/100** (mobile)

| LCP | First paint | Blocking time | CLS | Page weight |
|---|---|---|---|---|
| 27.8 s | 4.6 s | 11 ms | 0.225 | 5.1 MB |

❌ **Over budget:**

- Score 52, needs at least 90
```

(The start of a real run on the slow test site in `test/fixtures`.)

Limits: `score` (minimum), and maximums for `lcp`, `fcp`, `tbt`, `si` (speed index) in milliseconds or with `s`,
`cls`, and `weight` (everything the page downloads) in bytes or with `kb` / `mb`. Lighthouse varies by a few points between runs, so use `--runs 3` and leave a little room.

## Recipes

| Recipe | Fixes |
|---|---|
| [`images`](recipes/images.md) | Oversized images: modern formats, right sizes, compression |
| [`lcp-image`](recipes/lcp-image.md) | The main image loading late: no lazy-load, `fetchpriority`, preload |
| [`render-blocking`](recipes/render-blocking.md) | Scripts and CSS that stop the page from showing, pages hidden until everything has loaded |
| [`unused-code`](recipes/unused-code.md) | JavaScript and CSS that's sent but never used |
| [`layout-shift`](recipes/layout-shift.md) | Content jumping while the page loads |
| [`caching`](recipes/caching.md) | Files re-downloaded on every visit |
| [`fonts`](recipes/fonts.md) | Invisible text while web fonts load, text that jumps when they arrive, font names that miss their `@font-face`, icon fonts and icon scripts |
| [`main-thread`](recipes/main-thread.md) | Long JavaScript tasks, slow taps and clicks (INP), forced reflows |
| [`dom-size`](recipes/dom-size.md) | Too many elements: long lists, hidden menus, `content-visibility` |
| [`modern-javascript`](recipes/modern-javascript.md) | Old-browser polyfills, duplicated libraries, unminified files |
| [`server`](recipes/server.md) | Slow HTML response, redirects, no compression, HTTP/1.1 |
| [`third-parties`](recipes/third-parties.md) | Analytics, tag managers, chat and embeds: load later, facades, Partytown |
| [`request-chains`](recipes/request-chains.md) | Files that wait on other files: `@import`, loader scripts, late fonts, preconnect |
| [`animations`](recipes/animations.md) | Janky animations: use `transform` and `opacity` instead of size and position |
| [`page-weight`](recipes/page-weight.md) | A page that downloads too much in total: what to cut first, 3D models, prefetch links that start too early |
| [`client-rendering`](recipes/client-rendering.md) | The main content only appears after JavaScript runs (single-page apps): prerendering, lazy-loading the rest |

## Roadmap

- [x] `vitalsfix init` to install the skill or rules into a project in one step
- [x] Publish to npm (`npx vitalsfix`)
- [x] Recipes for third-party scripts, server response time, JavaScript execution and INP
- [x] Framework detection, so recipes show only the fixes for your stack
- [x] More frameworks: Angular, Analog, React Router / Remix, TanStack Start, Gatsby, Eleventy, VitePress, VuePress, Docusaurus, Hugo, Zola, Jekyll, Hexo, MkDocs / Zensical, Sphinx, Pelican, mdBook, Quarto, Docsify
- [x] Several pages in one audit, and compare page by page
- [x] `--budget` for CI: fail the build when the page is over budget
- [x] Before and after results on real open-source sites (twenty-five so far, see [Real results](#real-results))
- [ ] More real results on bigger real-world sites

What changed in each version: [CHANGELOG.md](CHANGELOG.md).

## Contributing

New recipes and framework fixes are the most useful contribution: open an issue with the **New fix or framework**
template, or a pull request adding to `recipes/` and `src/findings.ts`. Run `npm test` before sending it.

## License

[MIT](LICENSE)
