# Recipe: third-parties

**Fixes:** `third-parties-insight` (scripts from other companies: analytics, tag managers, chat widgets, ads, embeds,
A/B testing, consent banners), `offscreen-embeds` (vitalsfix's own check: a video player, map or form further down the page that
loads with it, see below), and `unused-javascript` when all of the unused code is in such a script.

## Find them
The audit lists each company with how much it downloads and how long its code keeps the main thread busy. Search the
code for the script URLs, or for a tag manager that loads them.

**Ask the user before removing any of them.** Tracking, ads and chat are business decisions. What you can do without
asking is make them load later and lighter, without changing what they do.

**Say what each one costs**, so the user can decide with a number. Measure the page with and without it, and compare:
```bash
npx vitalsfix audit <url> --runs 3 --out .vitalsfix/with.json
npx vitalsfix audit <url> --runs 3 --block googletagmanager.com --out .vitalsfix/without.json
npx vitalsfix compare .vitalsfix/with.json .vitalsfix/without.json
```
`--block` takes a part of an address; a tag manager that is blocked also leaves out what it would have loaded. Nothing on the site
changes, and it shows the most you can win by loading the script later.

## Fix, in this order
1. **Load after the page is usable.** Most third-party scripts don't need to run before the first paint:
   `<script src="https://..." async>` or `defer`, or inject them after the `load` event or when the browser is idle.
2. **Load on interaction** for heavy widgets the visitor may never use: show a lightweight button or image first, and
   load the chat widget, video player or map only when it's clicked or scrolled into view ("facade").
   - YouTube: `lite-youtube-embed`. Vimeo: `lite-vimeo-embed`. Maps: a static map image that links to the real map.
3. **Remove duplicates.** The same analytics loaded twice (once directly, once through the tag manager) is common.
   Check the tag manager for tags that are paused or no longer used, and tell the user what you found.
4. **Preconnect** to the one or two third-party domains needed early (see `request-chains`).
5. **Move work off the main thread** with Partytown (`@builder.io/partytown`) for analytics and tag managers. Test that
   events still arrive, since some tags don't work inside a worker.

## Embeds further down the page
`offscreen-embeds` lists each `<iframe>` with how far below the first screen it is and what it downloads. The page's score can stay the same:
Lighthouse doesn't count all of what another site's frame loads. Visitors download it all the same.
- **More than 2,500 px down:** `loading="lazy"` on the `<iframe>`, with its `width` and `height`.
- **Nearer than that,** Chrome loads a lazy embed with the page too. Show a picture with a button that puts the embed in when it is clicked (step 2),
  or keep the address in `data-src` until the frame is about to show:
  ```html
  <iframe data-src="https://www.openstreetmap.org/export/embed.html?bbox=2.3%2C48.8%2C2.4%2C48.9" title="Map" width="600" height="400"></iframe>
  <script type="module">
    const near = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        near.unobserve(target);
        target.src = target.dataset.src;
      }
    }, { rootMargin: "200px" });
    document.querySelectorAll("iframe[data-src]").forEach((frame) => near.observe(frame));
  </script>
  ```
Scroll to it in the browser after: it has to load, and the page must not jump.

## By framework
- **Next.js:** `next/script` with `strategy="lazyOnload"` (idle) or `"afterInteractive"`; `@next/third-parties` has
  ready-made Google Analytics, Tag Manager, YouTube and Maps components that load late.
- **Nuxt:** `@nuxt/scripts` (`useScriptGoogleAnalytics`, `useScriptYouTubePlayer` with facades).
- **Astro:** `@astrojs/partytown`, or `<script is:inline>` that injects the tag on `requestIdleCallback`.
- **SvelteKit:** add third-party tags in `onMount` of the root layout (after the page is interactive) instead of in
  `src/app.html`, or use Partytown.
- **Gatsby:** `import { Script } from "gatsby"` with `strategy="idle"`, or `strategy="off-main-thread"` (Partytown) for
  analytics; remove the old `gatsby-plugin-google-gtag`-style plugins that load in the head.
- **React Router / Remix:** load third-party tags in a `useEffect` in `app/root.tsx` (it runs after the page is
  interactive) instead of in the root's `<head>`.
- **TanStack Start:** add the script with `scripts: () => [{ src, async: true }]` on the route that needs it, which puts it at the end
  of the page, or in a `useEffect`, instead of in the root's `<head>`.
- **WordPress:** delay scripts until interaction with a performance plugin; check how many plugins each add their
  own tracking.
- **Plain HTML / Vite / Create React App:** move the snippet (`index.html`, or `public/index.html` in CRA) to the end of `<body>` with `async`, or load it inside
  `requestIdleCallback(() => { ... })`.
- **VuePress:** add the script with `head` in `.vuepress/config`, as `['script', { async: true, src: 'https://...' }]`, so it
  doesn't block the page.
- **VitePress:** add the script with `head` in `.vitepress/config`, as
  `['script', { async: '', src: 'https://...' }]`, so it doesn't block the page; for scripts only some pages need,
  add them in `transformHead` for those pages only.
- **Docusaurus:** add scripts with `scripts: [{ src, async: true }]` in `docusaurus.config.js`, and use
  `@docusaurus/plugin-google-gtag` or `plugin-google-tag-manager` (in the classic preset) instead of pasting the
  snippet.
- **Angular / Analog:** move the snippet from the `<head>` of `src/index.html` to the end of its `<body>` with `async`, or add the script in
  `afterNextRender` of the component that needs it. Put embeds and maps in `@defer (on viewport)` or `@defer (on interaction)`.

## Don't
- Don't delete tracking, ads or consent code without the user's OK.
- Don't break consent: if a consent banner gates a script, keep that order.

## Check
Re-audit. Blocking time (TBT) and the third-party main-thread time should drop. Then check the widget or analytics
still works (open the page, use the widget, look for the analytics request in the network tab).
