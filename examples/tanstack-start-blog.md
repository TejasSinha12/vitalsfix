# Example: a personal site and blog (TanStack Start)

[karngyan/karngyan.com](https://github.com/karngyan/karngyan.com) (commit 854505f, TanStack Start 1.167, React 19, Tailwind, articles in MDX),
built with its own `pnpm build` and served with `npx vite preview` on 2026-12-30. Phone settings, Lighthouse 13, medians of 3 runs.

| Page | | Score | First paint | LCP | Weight |
|---|---|---|---|---|---|
| Article "Writing in MDX" | As it is | 95 | 0.9 s | 3.0 s | 719 KB |
| | **Fixed** | **100** | 0.9-1.0 s | **0.9-1.0 s** | 297 KB |
| Home | As it is | 100 | 0.9-1.0 s | 0.9-1.0 s | 2.7 MB |
| | **Fixed** | 100 | 0.9-1.0 s | 0.9-1.0 s | **831 KB** |

With the connection slowed for real (`--throttled`), the article went from 91 to 100 and its LCP from 3.2 to 1.5 s; the home page from
97 to 99, its LCP stayed at 1.6 s and its speed index went from 3.9 to 2.9 s.

`vitalsfix look` found every text and picture of the articles list, the article and the About page in the same place, size and color.
On the home page only the strip of photos differs: it moves all the time.

## The article: React threw the page away

The article looked fine, was in the HTML the server sends, and Lighthouse's list held nothing that explains an LCP of 3 seconds: a
stylesheet, unused JavaScript, a font. The reason was in the browser's console:

```
Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]=
```

React found other HTML than it had written, removed the article and drew it again. The new text counts as a new largest element, and it
has to wait for all the scripts. The cause was one component in the article:

```jsx
export const Note = ({ children }) => (
  <div className="...">
    <p className="my-4 text-muted-foreground">{children}</p>
  </div>
)
```

```mdx
<Note>
  This callout is a React component defined at the top of this very file.
</Note>
```

MDX turns text on lines of its own into a paragraph, so the page had a `<p>` inside a `<p>`. HTML doesn't allow that, and the browser moves the
inner one out. With a `<div>` in the component instead of the `<p>`, the error is gone. That one tag took LCP from 3.0 s to 0.9 s and the
score from 95 to 100, in two rounds of 3 runs each, before anything else was changed.

## The pictures: 2.7 MB to 831 KB

- The avatar in the header of every page was a 427 KB PNG of 500 x 500 pixels, shown at 64 pixels at most: as a WebP of 192 pixels it is 5 KB.
- The nine photos on the home page were JPEGs 900 pixels wide: as WebP of 576 pixels they went from 1.9 MB to 466 KB together.

```bash
cwebp -q 80 -resize 192 0 avatar.png -o avatar.webp
cwebp -q 75 -resize 576 0 photo-1.jpg -o photo-1.webp
```

The home page's score was 100 before and after: its largest element is a text that doesn't wait for the pictures. Visitors still download
1.9 MB less.

## Tried, without effect

`tanstackStart({ server: { build: { inlineCss: true } } })`, which puts the stylesheet in the HTML: this version doesn't know the option
and says nothing. It works in 1.170, for stylesheets that are imported without `?url`.

## What vitalsfix learned from this site

- It didn't know TanStack Start and gave its projects the advice for pages that JavaScript draws.
- Nothing in the audit pointed at the error. The new check `hydration-mismatch` reads the console, puts this first in the list
  and names the element: `<p> inside <p class="my-4 text-muted-foreground">`.
