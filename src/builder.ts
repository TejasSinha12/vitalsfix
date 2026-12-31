import { usesDocsify } from "./docsify.js";

/**
 * What each site builder calls the files it writes, checked on live sites: astro.build, svelte.dev, docusaurus.io,
 * vitepress.dev, docs.scrapy.org, numpy.org, python-httpx.org, typer.tiangolo.com, gatsbyjs.com, nuxt.com, nextjs.org,
 * reactrouter.com, doc.rust-lang.org/book, angular.dev, material.angular.dev and rxjs.dev. The first that fits wins. Hugo, Jekyll, Eleventy and Vite name files as the site's author likes, so
 * their pages can only be told by what the HTML says (see GENERATORS).
 */
const MARKS: [id: string, file: RegExp][] = [
  ["next", /\/_next\/static\//],
  ["nuxt", /\/_nuxt\//],
  ["astro", /\/_astro\//],
  ["sveltekit", /\/_app\/immutable\//],
  ["gatsby", /\/page-data\/(?:app-data|.+\/page-data)\.json$|\/webpack-runtime-[0-9a-f]{12,}\.js$/],
  ["docusaurus", /\/assets\/js\/runtime~main\.[0-9a-f]{8,}\.js$/],
  ["vitepress", /\/assets\/chunks\/(?:framework|theme)\.[\w-]{8,}\.js$|\/assets\/.+\.md\.[\w-]{8,}(?:\.lean)?\.js$/],
  ["react-router", /\/assets\/(?:entry\.client|manifest)-[\w-]{8}\.js$/],
  // main-6S2EXADB.js since Angular 17 (esbuild writes its hash in A-Z and 2-7), polyfills.bc9d8207f7e2cd6f.js before
  ["angular", /\/main-[A-Z2-7]{8}\.js$|\/polyfills\.[0-9a-f]{16,20}\.js$/],
  ["zensical", /\/assets\/stylesheets\/(?:modern|classic)\/main\.[0-9a-f]{8}\.min\.css$/],
  ["mkdocs", /\/assets\/(?:stylesheets\/main|javascripts\/bundle)\.[0-9a-f]{8}\.min\.(?:css|js)$/],
  ["sphinx", /\/_static\/(?:pygments\.css|documentation_options\.js|doctools\.js)$/],
  // the code colours of its Ayu theme, linked by every book: ayu-highlight.css, or ayu-highlight-3fdfc3ac.css
  ["mdbook", /\/ayu-highlight(?:-[0-9a-f]{8})?\.css$/],
  // the folder a website or book keeps its scripts in; a single document has <name>_files/libs/ instead
  ["quarto", /\/(?:site_libs|[^/]+_files\/libs)\/quarto-html\//],
  ["wordpress", /\/wp-(?:content|includes)\//],
];

/** The site builder that made a page, from the addresses of the files it loads: an id of the frameworks the recipes know. */
export function builderOf(page: string, urls: string[]): string | undefined {
  let host: string;
  try {
    host = new URL(page).host;
  } catch {
    return undefined;
  }
  // a widget of another site is often made with Next.js too, so only the page's own files count
  const paths = urls.flatMap((url) => {
    try {
      const at = new URL(url);
      return at.host === host ? [at.pathname] : [];
    } catch {
      return [];
    }
  });
  return MARKS.find(([, file]) => paths.some((path) => file.test(path)))?.[0];
}

/**
 * How builders sign the pages they write, in <meta name="generator">, checked on gohugo.io, jekyllrb.com, 11ty.dev,
 * getbootstrap.com, letsencrypt.org, pages.github.com and others. A page can have several: WordPress plugins sign too.
 */
const GENERATORS: [id: string, name: RegExp][] = [
  ["hugo", /^hugo\b/i],
  ["jekyll", /^jekyll\b/i],
  ["hexo", /^hexo\b/i],
  ["eleventy", /^eleventy\b/i],
  ["astro", /^(?:astro|starlight)\b/i],
  ["docusaurus", /^docusaurus\b/i],
  ["vitepress", /^vitepress\b/i],
  ["vuepress", /^vuepress\b/i],
  ["gatsby", /^gatsby\b/i],
  ["zensical", /^zensical\b/i],
  ["mkdocs", /^mkdocs\b/i],
  ["quarto", /^quarto\b/i],
  ["wordpress", /^wordpress\b/i],
];

/** The site builder a page's HTML names, for one whose files show none: an id of the frameworks the recipes know. */
export function builderNamed(html: string): string | undefined {
  if (/<!-- Book generated using mdBook -->/.test(html)) return "mdbook";
  // its script is mostly loaded from a CDN, so the page's own files don't show it
  if (usesDocsify(html)) return "docsify";
  // Analog's own name for the server rendering, next to Angular's version (checked on analogjs.org and 3.2)
  if (/\sng-server-context="[^"]*\banalog\b/i.test(html)) return "analog";
  // written on the root element of every page Angular rendered on a server or while building
  if (/<[a-z][\w-]*\s[^>]*\bng-version="/i.test(html)) return "angular";
  // the state every page TanStack Start renders hands over to its scripts (checked on tanstack.com and 1.170)
  if (/\$_TSR\s*=/.test(html)) return "tanstack-start";
  const names = [...html.matchAll(/<meta\b[^>]*>/gi)]
    .filter(([tag]) => /\sname\s*=\s*["']?generator["'\s/>]/i.test(tag))
    .map(([tag]) => /\scontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)?.slice(1).find(Boolean)?.trim() ?? "");
  return GENERATORS.find(([, name]) => names.some((n) => name.test(n)))?.[0];
}
