# Example: NumPy's and pandas' docs (Sphinx, pydata theme)

What vitalsfix found on the published home pages of [NumPy's docs](https://numpy.org/doc/stable/) (2.5, pydata theme 0.17.1) and
[pandas' docs](https://pandas.pydata.org/docs/) (3.1, pydata theme 0.20.0), and what taking out scripts nothing uses did. The docs were
not built from source: each home page was copied with its own files, changed, and served with `npx serve`. The copies scored what the live
pages did (pandas 36 and 36, NumPy 46 and 46). Measured on 2026-12-28 with vitalsfix and Lighthouse, phone settings.

**NumPy: score 46 to 98, LCP 5.5 s to 1.8 s, 1.5 MB to 465 KB. pandas: 37 to 90-97, LCP 6.6 s to 1.8-3.2 s, 1.6 MB to 364 KB.** No text,
picture or style was changed.

## The audit

```
$ npx vitalsfix audit https://pandas.pydata.org/docs/

12 things to fix, biggest first
  1. Scripts and styles block the page from showing (Est savings of 5,690 ms)
       - https://cdn.jsdelivr.net/npm/@jupyter-widgets/…/embed-amd.js (Jupyter widgets: only pages with interactive notebook cells need it) 4.4 s lost
       - https://pandas.pydata.org/docs/searchindex.js (the search index of the whole site: only the search page needs it) 4.2 s lost
```

(Shortened. The two notes in brackets were written because of this run.)

## What was measured

Each build adds one change to the one above it. 3 runs each, twice, the second time in reverse order; where the two rounds differ, both
are shown.

| pandas | Score | LCP | Blocking time | Weight |
|---|---|---|---|---|
| 0. As published | 37 | 6.58 s | 1,054 ms | 1.6 MB |
| 1. Without the search index and its two tools | 41 / 40 | 6.56 s / 6.59 s | 772 ms / 819 ms | 1.2 MB |
| 2. 1 + without the Jupyter widgets | 68 / 91 | 4.65 s / 1.81 s | 183 ms / 256 ms | 856 KB |
| 3. 2 + without `fontawesome.js` | 90 / 97 | 3.24 s / 1.81 s | 28 ms / 0 ms | 364 KB |

| NumPy | Score | LCP | Blocking time | Weight |
|---|---|---|---|---|
| 0. As published | 46 / 47 | 5.51 s / 5.52 s | 854 ms / 762 ms | 1.5 MB |
| 1. Without the search index and its two tools | 66 / 65 | 4.75 s / 4.77 s | 261 ms / 278 ms | 956 KB |
| 3. 1 + without `fontawesome.js` | 98 / 98 | 1.81 s / 1.81 s | 6 ms / 6 ms | 465 KB |

pandas' build 2 is unsteady: whether the first paint counts as waiting for `fontawesome.js` changes from run to run. Build 3 has no such
script left to wait for.

## Why the scripts are there

- **The search index** (`searchindex.js`, 1.7 MB unpacked on pandas, 2.8 MB on NumPy) is for the theme's "search as you type". Both
  sites have that turned off (`search_as_you_type = false` is in the page), but the theme's template loads the index anyway, in the head,
  on every page.
- **The Jupyter widgets** come from nbsphinx, which adds them to every page of a site with notebooks.
- **`fontawesome.js`** (1.5 MB unpacked) swaps each icon for a drawing. The theme's CSS also has the icons as fonts, and shows them when
  the script is not there.

## The change

A few lines in `conf.py`, in `vitalsfix recipe render-blocking --framework sphinx`: they take the scripts out of every built page but
`search.html`. Run on the two copies, they left 14 of the 18 scripts, and only the four named here were gone.

## Checked

`vitalsfix look` found every text and picture of NumPy's page at the same place, size and color on a phone and a desktop. On pandas' page the
arrow next to "next" is 3 px narrower, so that link moved by 3 to 4 px. The icons were compared by eye, in the header and on the cards.
Only the home pages were tried, and not the search page, which the change leaves as it is.
