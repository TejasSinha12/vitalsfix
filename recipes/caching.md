# Recipe: caching

**Fixes:** `cache-insight` (files sent with no or short cache times, so repeat visits download them again).

This helps people who come back. It **doesn't change the Lighthouse score**, since Lighthouse always measures a first
visit: with a year of caching on every file, HTML5 UP's Forty scored the same 84 with the same LCP. So the audit lists
it low. Still do it, once per site.

## Fix
Static files with a hash in their name (`app.3f9a1c.js`, `/_next/static/...`, `/assets/index-Bx81.css`) never change,
so cache them for a year:
```
Cache-Control: public, max-age=31536000, immutable
```
Files without a hash (images in `/public`, `/favicon.ico`) get a shorter time, e.g. `max-age=86400`. HTML pages
usually stay short or `no-cache`, so updates show right away.

**A file from another server** is cached as long as that server says, whatever your site sends. The audit marks those.
Copy the ones you can to your site (a font, a library from a CDN, a picture); leave other companies' scripts as they are.

## By framework
- **Next.js:** `next start` already caches `/_next/static/` for a year. Files in `public/` are not hashed: set
  `headers()` in next.config for folders you version by hand.
- **Nuxt:** hashed files are in `/_nuxt/` and Nitro caches them; use `routeRules` (`headers: { "cache-control": ... }`)
  for other paths.
- **Astro:** hashed files are in `/_astro/`: add a one-year header for `/_astro/*` on the host.
- **SvelteKit:** hashed files are in `/_app/immutable/`, which adapter-node already caches for a year; on other hosts
  add a header for that path.
- **Vite:** hashed files are in `/assets/`: add a one-year header for `/assets/*`.
- **Create React App:** hashed files are in `/static/` (`static/js`, `static/css`, `static/media`): add a one-year
  header for `/static/*` and keep `index.html` on `no-cache`.
- **Eleventy:** the bundle plugin writes hashed files to `/dist/` (or the folder in `toFileDirectory`), and
  `eleventy-img` names images by a hash of the source and options: both can get a one-year header (`/dist/*` and the
  image output folder). Files copied with `addPassthroughCopy` keep their names, so treat them like plain HTML.
- **Gatsby:** cache `/static/*` and the hashed `*.js` and `*.css` files for a year (but not `sw.js`); HTML and
  `/page-data/*` must stay `public, max-age=0, must-revalidate`, or visitors get old pages. The Netlify and other
  Gatsby adapters set this for you.
- **React Router / Remix:** hashed files are in `build/client/assets/`, and `react-router-serve` / `remix-serve`
  already cache `/assets/` for a year. With your own Express server, add
  `express.static("build/client/assets", { immutable: true, maxAge: "1y" })` for `/assets`.
- **TanStack Start:** hashed files are in `/assets/` (`dist/client/assets/`, or `.output/public/assets/` with Nitro): give `/assets/*` a
  one-year `immutable` header. Nitro's Cloudflare build writes that rule itself, in `_headers`. `vite preview` of a build without
  Nitro sends `no-cache` for everything (checked on 1.170), so a caching problem measured there may not exist on your host.
- **WordPress:** a caching plugin or `.htaccess` rules for `wp-content/uploads`, theme and plugin files; files with a
  `?ver=` query change URL on update, so they can be cached long.
- **Docsify:** write the whole version in CDN addresses: jsDelivr lets browsers keep `docsify@4.13.1/...` for a year and `docsify@4/...` for a week.
  Your Markdown files keep their names: minutes, or `no-cache` (then the browser asks whether they changed).
- **Plain HTML:** files have no hash, so use a few hours to a day, or add a version to the name when you change it
  (`styles.v2.css`) and cache for a year.
- **VuePress:** hashed files are in `/assets/` of `.vuepress/dist`: give `/assets/*` a one-year `immutable` header on your
  host. Files from `.vuepress/public/` keep their names, so give those a short time.
- **VitePress:** hashed files are in `/assets/` of `.vitepress/dist`: give `/assets/*` a one-year `immutable`
  header on your host. `vitepress preview` already does (checked), so a caching problem measured there means files
  outside `/assets/`, like images in `public/`, which keep their names.
- **Docusaurus:** hashed files are in `/assets/` of `build/` (`assets/js`, `assets/css`, `assets/images`): give
  `/assets/*` a one-year `immutable` header on your host. `docusaurus serve` sends no `Cache-Control` at all
  (checked), so caching problems measured there may not be real. Files in `static/` keep their names.
- **Hugo:** files piped through `fingerprint` (`resources.Get ... | fingerprint`) get a hash in their name, so
  they can be cached for a year with `immutable`; set it in the host's config (Netlify: `[[headers]]` in
  `netlify.toml` or `static/_headers`). Files in `static/` keep their names: cache them for hours, or move them to
  `assets/` and fingerprint them. When you change a file type (TTF to WOFF2), add a header rule for the new one.
- **Zola:** files keep the same name on every build. Link CSS and JavaScript with `get_url(path="main.css", cachebust=true)`, which
  adds `?h=` and a hash of the file to the address, then cache them for a year on your host.
- **Jekyll:** files keep the same name on every build, so they can't be cached for long as they are. Add a version
  that changes each build to the CSS and JS addresses in the head include:
  `{{ "/assets/main.css" | relative_url }}?v={{ site.time | date: '%s' }}` (checked on Jekyll 4.4), then cache
  those files for a long time on the host, and images for hours unless their addresses get a version too. On
  Netlify or Cloudflare Pages that is a `_headers` file, which `_config.yml` must list under `include:` because
  Jekyll leaves out files whose names start with `_` (checked).
- **MkDocs / Zensical:** the theme's own files have a hash in their name (`assets/stylesheets/main.<hash>.min.css`,
  `assets/javascripts/bundle.<hash>.min.js`): cache those for a year. Files from `extra_css`, `extra_javascript` and
  `docs/img/` keep their names: hours, not a year. GitHub Pages sends every file with 10 minutes and has no setting for it.
- **Sphinx:** files in `_static/` keep their names, but pages link stylesheets and scripts with a version made from their
  content (`theme.css?v=9edc463e`): a year is safe for those. A file linked without `?v=` (the Read the Docs theme's `js/theme.js`):
  hours. Fonts and pictures have no such version on every theme: days, not a year.
- **Quarto:** in `site_libs/`, only the theme and code color stylesheets have a hash in their name
  (`bootstrap-<hash>.min.css`): a year is safe for those. The scripts, `bootstrap-icons.css` and your own pictures keep
  their names: hours, or days for the ones that only change with a new Quarto version.
- **Angular:** `ng build` puts hashed files (`main-6S2EXADB.js`, `styles-3DPZ5TDV.css`) next to `index.html`, not in a folder of
  their own, so write the one-year rule for `/*.js`, `/*.css` and `/media/*` (fonts and pictures from your CSS). Files
  from `public/` or `assets/` keep their names: hours, not a year. The `server.ts` of `ng add @angular/ssr` gives everything in
  `browser/` a year, those included (checked on 22.3): a replaced `logo.svg` stays old for people who have been there. Give it
  a new name, or lower `maxAge` for such files.
- **Analog:** hashed files are in `/assets/` of `dist/analog/public`. Its Node server sends them without a cache header (checked on 3.2). With
  `routeRules` in vite.config it sends one:
  `nitro({ routeRules: { "/assets/**": { headers: { "cache-control": "public, max-age=31536000, immutable" } } } })`. On a host for files,
  set it there.

## Where to set it
- **Vercel / Netlify / Cloudflare Pages:** framework build assets are cached already. For other files, add headers
  in `vercel.json` (`headers`), `netlify.toml` / `_headers`, or Cloudflare `_headers`.
- **Nginx:** `location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }`
- **Express:** `app.use("/assets", express.static("dist/assets", { maxAge: "1y", immutable: true }))`
- **Apache:** `mod_expires` / `Header set Cache-Control` in `.htaccess`.

## Don't
- Don't cache un-hashed files for a year: users would keep the old version after a deploy.
- Don't cache HTML or API responses with `immutable`.

## Check
This only shows on the real server, not usually on `localhost`. Re-audit the deployed URL; `cache-insight` should be
gone.
