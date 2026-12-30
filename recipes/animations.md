# Recipe: animations

**Fixes:** `non-composited-animations` (animations that make the browser redo layout and painting on every frame).
The browser can run some animations on the graphics card ("compositor") without touching the rest of the page:
`transform` and `opacity`. Animating anything else (`width`, `height`, `top`, `left`, `margin`, `box-shadow`,
`background-color`, CSS variables) makes it recalculate and repaint the page up to 60 times a second. That is janky
on phones, slows down taps (INP) and can add layout shift (CLS).

## Find it
The audit names each animated element and why it can't run on the compositor, e.g.
"Unsupported CSS Property: height" or "Custom CSS properties cannot be animated on the compositor: --x".
Search the CSS for the `@keyframes` or `transition` that animates that property on that element.

If the only reason is **`visibility`** (often from `transition-all` or a fade-in/out that also sets `visibility`),
it's cheap: `visibility` flips once instead of changing every frame. Fix it only if it's a one-word change, such as
listing `opacity` instead of `all` in the transition; otherwise move on to bigger problems.
The same goes for a **transition of a color or of rounded corners** ("color: Unsupported CSS Property: color",
"background-color: ...", "border-top-left-radius: ..."), like a link whose text fades to another color on hover, or
a card whose colors and corners change once when its content arrives (Fuwari's GitHub card): it repaints only that
element, only while the change lasts. The audit marks these as "cheap, fix last". A `@keyframes` animation of color
runs all the time and is not cheap, and neither is a `box-shadow` transition on a big element.
A row marked **"no size on screen"** is an element that takes no room (0 by 0 px), such as a hidden scrollbar handle
(Fuwari's OverlayScrollbars handle, "Unsupported CSS Property: clear"): it redraws nothing, so leave it.

A **scroll-driven animation** (`animation-timeline: scroll()` or `view()`) follows the scroll position, not the
clock: it redraws only while its element scrolls. The audit marks those rows "scroll-driven" (Hugo's Stack theme fades
the edges of its sideways article list this way). Leave them for last, and fix one only if it animates a big area
while the whole page scrolls.

## Fix
1. **Move with `transform`, not position.** `left`/`top`/`margin` → `transform: translate(...)`.
2. **Grow with `transform: scale()`, not size.** `width`/`height` → `scale`. For open/close panels, animate
   `transform` (or `clip-path`) on an inner element instead of the height of the box.
3. **Fade with `opacity`.** For a changing `box-shadow` or `background-color`, put the final look on a
   pseudo-element (`::after`) and animate its `opacity`.
4. **Don't animate CSS variables** (`--x`) directly: animate `transform` and use the variable only as the end value,
   or register it with `@property` when it must animate (it still won't be composited, so keep it small).
5. **Spinners and skeleton shimmer**: use `transform: rotate()` / `translateX()` on a pseudo-element, not
   `background-position`.
6. Respect `@media (prefers-reduced-motion: reduce)`: turn decorative animations off there.

## By framework
- **Next.js:** fix the CSS module, Tailwind class or styled component. Tailwind: `transition-transform`,
  `transition-opacity` and `animate-spin` are compositor-friendly; avoid `transition-all` on elements whose size or
  colors change.
- **Nuxt:** in `<Transition>`, use `transform`/`opacity` in the `-enter-from` / `-leave-to` classes, not `height`.
- **Astro:** fix the `<style>` in the component; with view transitions, keep custom `::view-transition` animations to
  `transform` and `opacity`.
- **SvelteKit:** Svelte's `fly`, `scale` and `fade` transitions use `transform`/`opacity`; `slide` animates height, so
  avoid it on big elements or long lists.
- **Vite / React / Vue / TanStack Start:** with Framer Motion / Motion, animate `x`, `y`, `scale`, `opacity` (compositor) instead of
  `width`, `height`, `top`, `left`; Vue `<Transition>` classes as for Nuxt.
- **WordPress:** the animation usually comes from the theme or a slider / page-builder plugin: change its effect to
  fade or slide (transform), or turn off "entrance animations" in the builder.
- **Plain HTML:** change the `@keyframes` / `transition` in your CSS as above.
- **Angular / Analog:** `animate.enter` / `animate.leave` (Angular 20.2 and later) put your own CSS classes on an element: animate
  `transform` and `opacity` in them. The older `@angular/animations` package also adds its script to the page.

## Don't
- Don't add `will-change` to many elements: each one uses memory. Only add it to one element that is about to animate.
- Don't remove animations the design needs. Make them use `transform`/`opacity` so they look the same.

## Check
Re-audit. `non-composited-animations` should be gone; check TBT and CLS didn't get worse.
