# Example: AstroPaper (Astro blog theme)

A real run of vitalsfix on [AstroPaper](https://github.com/satnaing/astro-paper), a popular Astro blog theme,
at commit `217c4e3` (2026-11-21). Measured on 2026-12-02 with vitalsfix and Lighthouse 13.6.0, phone settings,
median of 3 runs, against the production build (`astro build` + `astro preview`) on `localhost`.

AstroPaper is already well built: both pages scored **100** before any change. vitalsfix still found real waste.

## Blog post page (`/posts/astro-paper-v6/`)

```
$ npx vitalsfix audit http://localhost:4321/posts/astro-paper-v6/ --runs 3 --out .vitalsfix/before.json
Score 100/100
  Page weight          405 KB
...
  3. Images are bigger than they need to be (Est savings of 137 KiB)
       fix: vitalsfix recipe images
       - div.post-body > article#article > p > img 137 KB wasted
```

The post's screenshot is a 3840 × 2160 image, sent to every visitor at full size although a phone shows it about
400 px wide. Markdown images in Astro get no `srcset` unless you ask for one.

**Fix (one line of config):** turn on Astro's responsive images in `astro.config.ts`:

```ts
export default defineConfig({
  image: {
    layout: "constrained",
  },
  // ...
});
```

Astro now writes a `srcset` with nine sizes (640w to 3840w), and the phone downloads a small one.

```
$ npx vitalsfix compare .vitalsfix/before.json .vitalsfix/after.json
Score 100 -> 100 ±0

  First paint             1.1 s ->    1.1 s  same
  Largest paint (LCP)     1.1 s ->    1.1 s  same
  Blocking time            0 ms ->     0 ms  same
  Layout shift (CLS)      0.000 ->    0.000  same
  Speed index             1.1 s ->    1.1 s  same
  Page weight            405 KB ->   285 KB  -120 KB

Fixed: image-delivery-insight
```

**The page downloads 30% less on a phone**, with no change to how it looks. The score can't go above 100, so page
weight is where the win shows. Other posts with large images should save the same way (only this one was measured).

## Tried and undone: WOFF2 fonts

The theme loads its font through Astro's `fonts` option with `formats: ["woff", "ttf"]`, which declares ten WOFF files (one per weight and style).
Switching to `["woff2"]` made the post page 134 KB instead of 285 KB (and the home page 64 KB instead of 152 KB),
because Google serves one variable WOFF2 file per style instead of one file per weight.

But the theme also uses those font files to draw its social preview images (Open Graph, with Satori), and its own
config says those routes need a TrueType file. With `["woff2", "ttf"]` the build still worked, but the preview images lost their bold title:
they changed how the site looks when shared. So the change was undone. The fonts recipe now warns about this.
Doing it safely means giving the image routes their own static TTF files, which is a change for the theme's author.

## What vitalsfix learned from this site
- Page weight is now in every report and in `compare`, so savings show even when the score is already 100.
- The LCP hint is only shown when LCP is slower than 2.5 s (here it was 1.1 s, so there was nothing to fix).
- The `images` recipe now names `image.layout` for Markdown images in Astro, and the `fonts` recipe warns about
  font files that the build reuses.
