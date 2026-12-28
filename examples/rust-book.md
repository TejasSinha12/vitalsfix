# Example: The Rust Programming Language (mdBook)

[The Rust book](https://doc.rust-lang.org/book/) is made with [mdBook](https://github.com/rust-lang/mdBook), which many Rust projects
use for their docs. This was measured on copies of two of its live pages, taken on 2026-12-28 and served with `npx serve`; the book
itself was not changed. Phone settings, 3 runs each, twice, the second time in reverse order. Both rounds are shown where they differ.

**The first page: score 90 to 100, LCP 2.0 s to 1.1 s, 347 KB to 117 KB. A long chapter (3.2, Data Types): 96-97 to 100, LCP 2.1 s to
1.1-1.3 s, 409 KB to 135 KB.** It takes two changes together. Either one alone did little for LCP.

## What was measured

| First page | Score | First paint | LCP | CLS | Weight |
|---|---|---|---|---|---|
| As published | 91 / 90 | 1.91 s / 2.04 s | 1.91 s / 2.04 s | 0.167 | 347 KB |
| `font-display: swap` | 89 / 88 | 2.04 s / 2.06 s | 2.04 s / 2.06 s | 0.188 | 347 KB |
| The reader's own fonts | 98 / 97 | 1.89 s / 2.09 s | 1.89 s / 2.09 s | 0.001 | 117 KB |
| Scripts deferred | 90 / 92 | 2.10 s / 1.06 s | 2.10 s / 3.31 s | 0.167 / 0.051 | 347 KB |
| **Own fonts and scripts deferred** | **100** | **1.06 s** | **1.06 s** | **0.001** | **117 KB** |

| Chapter 3.2 | Score | First paint | LCP | CLS | Weight |
|---|---|---|---|---|---|
| As published | 96 / 97 | 2.14 s / 2.12 s | 2.14 s / 2.12 s | 0.02 | 409 KB |
| **Own fonts and scripts deferred** | **100** | **1.06 s / 1.30 s** | **1.06 s / 1.30 s** | **0.022 / 0.001** | **135 KB** |

### The fonts

mdBook brings Open Sans and Source Code Pro with the characters of every language, 40 to 59 KB a file, and the first page needs five of
them. When they arrive the text changes size and the page jumps. `font-display: swap`, which helped on
[Scrapy's docs](scrapy-docs.md), made that a little worse here.

mdBook uses `theme/fonts/fonts.css` in place of its own when a book has one. With only a comment in it, no font is downloaded and
readers see their system's fonts. A completely empty file does not work: mdBook then leaves it out, while the page still links it.

### The scripts

Eight scripts at the end of the page (search, copy buttons, code colors) and the one that fills the sidebar load without `defer`.
They are in mdBook's page template, `index.hbs`, which a book can replace with a copy of its own.

## What to know before doing it

- **It looks different.** Text is in the reader's own font, so lines break elsewhere: `vitalsfix look` found the first page 71 px shorter on a
  phone. That is the owner's choice to make.
- **A copied template no longer follows mdBook's updates.** Make the copy again after updating mdBook.
- After the change, the sidebar with its 111 links, search, the theme menu and the code colors worked as before, with no errors.

The steps are in `vitalsfix recipe render-blocking --framework mdbook`.
