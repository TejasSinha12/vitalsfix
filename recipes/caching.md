# Recipe: caching

**Fixes:** `cache-insight` (files sent with no or short cache times, so repeat visits download them again).

## Fix
Static files with a hash in their name (`app.3f9a1c.js`, `/_next/static/...`, `/assets/index-Bx81.css`) never change,
so cache them for a year:
```
Cache-Control: public, max-age=31536000, immutable
```
Files without a hash (images in `/public`, `/favicon.ico`) get a shorter time, e.g. `max-age=86400`. HTML pages
usually stay short or `no-cache`, so updates show right away.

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
