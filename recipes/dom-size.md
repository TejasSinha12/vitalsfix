# Recipe: dom-size

**Fixes:** `dom-size-insight` (the page has too many elements, or nesting that's too deep).

Every element costs memory and makes style and layout work slower, so a huge page reacts slowly to every click (INP)
and every change. Lighthouse warns above about 800 elements in the body and fails above about 1,400.

## Find it
The audit shows the total number of elements, the deepest nesting and the element with the most children. In the
browser: `document.querySelectorAll("*").length` in the console. Usual causes:
- long lists or tables rendered in full (hundreds of products, rows, comments);
- mega menus, footers and modals rendered on every page even when closed;
- wrapper `<div>`s nested many levels deep by component libraries;
- inline SVG icons repeated many times.

## Fix
1. **Render long lists in pages or as they scroll:** pagination, "load more", or a virtual list that renders only the
   visible rows (`@tanstack/react-virtual`, `vue-virtual-scroller`, `svelte-virtual-list`).
2. **Render hidden parts when they open:** menus, modals, tabs and accordions don't need their content in the DOM
   until shown.
3. **Skip rendering off-screen sections** with CSS: `content-visibility: auto; contain-intrinsic-size: auto 600px;`
   on big sections below the fold. Cheap, safe, and no JavaScript.
4. **Remove wrapper elements** that only exist for styling: use CSS grid/flex on the parent, or fragments
   (`<>...</>` in React, `<template>` in Vue).
5. **Use an SVG sprite** (`<use href="#icon">`) instead of pasting the same SVG markup many times.

## By framework
- **React / Next.js / TanStack Start:** fragments instead of `<div>` wrappers; virtualise lists over ~100 items.
- **Vue / Nuxt:** `v-if` instead of `v-show` for big panels that are rarely opened.
- **Astro / SvelteKit / Vite / plain HTML:** `content-visibility: auto` on long sections, and render menus or
  modals only when opened (`{#if open}` in Svelte).
- **WordPress:** page builders nest deeply; a lighter theme or the block editor makes far fewer elements.
- **Angular / Analog:** put long sections below the first screen in `@defer (on viewport)`, `@if` instead of hiding with CSS, and long lists
  in `<cdk-virtual-scroll-viewport>`.

## Don't
- Don't hide content from search engines that the user wants indexed: pagination with real links is safer than
  infinite scroll for that.

## Check
Re-audit. The element count should drop below the warning level, and blocking time should drop on pages with big
lists.
