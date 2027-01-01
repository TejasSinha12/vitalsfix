import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { matchingPages, parseSitemap, readPageList, samePageOnce, samplePages, sitemapPages, toOrigin } from "../src/pagelist.js";

describe("readPageList", () => {
  it("reads one page per line, skipping blanks and comments, and joins paths to the site's address", () => {
    const text = "# pages to check\n/\n\n/blog/  # the list\nhttp://other:3000/about/\r\n/docs/intro/\n";
    expect(readPageList(text, "http://localhost:3000")).toEqual([
      "http://localhost:3000/",
      "http://localhost:3000/blog/",
      "http://other:3000/about/",
      "http://localhost:3000/docs/intro/",
    ]);
  });

  it("reads #/guide as a page of a site with a hash router, not as a comment", () => {
    expect(readPageList("#/\n#/guide\n# the rest\n#old", "http://localhost:3000")).toEqual(["http://localhost:3000/#/", "http://localhost:3000/#/guide"]);
  });

  it("asks for the site's address when the file has paths and none was given", () => {
    expect(readPageList("http://a:1/x\n")).toEqual(["http://a:1/x"]);
    expect(() => readPageList("/blog/\n")).toThrow(/is a path/);
  });

  it("reads local addresses typed without http:// as addresses, not as paths", () => {
    const text = "localhost:3000/blog/\n127.0.0.1:8080/docs/\n:4321/about/\nblog.test/x\n";
    const want = ["http://localhost:3000/blog/", "http://127.0.0.1:8080/docs/", "http://localhost:4321/about/", "http://blog.test/x"];
    expect(readPageList(text, "http://localhost:3000")).toEqual(want);
    expect(readPageList(text)).toEqual(want);
  });
});

describe("samePageOnce", () => {
  it("audits a page once when it's given with and without the trailing slash", () => {
    expect(samePageOnce(["http://127.0.0.1:4199", "http://127.0.0.1:4199/", "http://127.0.0.1:4199/app.html"])).toEqual([
      "http://127.0.0.1:4199",
      "http://127.0.0.1:4199/app.html",
    ]);
  });
});

describe("parseSitemap", () => {
  it("reads pages, child sitemaps, CDATA and escaped ampersands", () => {
    const xml = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://example.com/</loc><lastmod>2026-01-01</lastmod></url>
      <url>
        <loc><![CDATA[https://example.com/blog/a/]]></loc>
      </url>
      <url><loc>https://example.com/search?q=a&amp;page=2</loc></url>
    </urlset>`;
    expect(parseSitemap(xml)).toEqual({ pages: ["https://example.com/", "https://example.com/blog/a/", "https://example.com/search?q=a&page=2"], sitemaps: [] });
    const index = `<sitemapindex><sitemap><loc>https://example.com/sitemap-0.xml</loc></sitemap></sitemapindex>`;
    expect(parseSitemap(index)).toEqual({ pages: [], sitemaps: ["https://example.com/sitemap-0.xml"] });
  });
});

describe("toOrigin", () => {
  it("measures a production sitemap's pages on the local build", () => {
    expect(toOrigin("https://example.com/blog/a/?x=1", "http://127.0.0.1:4321")).toBe("http://127.0.0.1:4321/blog/a/?x=1");
    expect(toOrigin("http://a/#/guide", "http://127.0.0.1:4321")).toBe("http://127.0.0.1:4321/#/guide");
    expect(toOrigin("http://a/blog/#comments", "http://127.0.0.1:4321")).toBe("http://127.0.0.1:4321/blog/");
    expect(toOrigin("/about/", "http://127.0.0.1:4321")).toBe("http://127.0.0.1:4321/about/");
  });
});

describe("samplePages", () => {
  const site = (paths: string[]) => paths.map((p) => "http://x" + p);
  it("keeps every page when there are few enough, each once", () => {
    expect(samplePages(site(["/", "/a/", "/"]), 5)).toEqual(site(["/", "/a/"]));
  });

  it("spreads the pages over the site's sections instead of taking the first blog posts", () => {
    const urls = site(["/", "/blog/1/", "/blog/2/", "/blog/3/", "/blog/4/", "/docs/a/", "/docs/b/", "/about/"]);
    expect(samplePages(urls, 5)).toEqual(site(["/", "/blog/1/", "/docs/a/", "/about/", "/blog/2/"]));
  });
});

describe("sitemapPages against a real server", () => {
  let server: Server;
  let origin: string;
  beforeAll(async () => {
    server = createServer((req, res) => {
      const files: Record<string, string> = {
        "/sitemap-index.xml": `<sitemapindex><sitemap><loc>https://example.com/sitemap-0.xml</loc></sitemap></sitemapindex>`,
        "/sitemap-0.xml": `<urlset><url><loc>https://example.com/</loc></url><url><loc>https://example.com/posts/hello/</loc></url></urlset>`,
        "/empty.xml": `<urlset></urlset>`,
      };
      const body = files[req.url ?? ""];
      res.writeHead(body ? 200 : 404, { "content-type": "application/xml" }).end(body ?? "not found");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it("follows a sitemap index and moves every page to the local server", async () => {
    expect(await sitemapPages(`${origin}/sitemap-index.xml`)).toEqual([`${origin}/`, `${origin}/posts/hello/`]);
  });

  it("says so when the sitemap is missing or has no pages", async () => {
    await expect(sitemapPages(`${origin}/nope.xml`)).rejects.toThrow(/HTTP 404/);
    await expect(sitemapPages(`${origin}/empty.xml`)).rejects.toThrow(/No pages found/);
  });
});

describe("a sitemap on a server that isn't running", () => {
  it("says that nothing answers", async () => {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    await new Promise((resolve) => server.close(resolve));
    await expect(sitemapPages(`http://127.0.0.1:${port}/sitemap.xml`)).rejects.toThrow(/nothing is answering there. Is the server running/);
    // with only the site's address it used to say "No sitemap found"
    await expect(sitemapPages(`http://127.0.0.1:${port}/`)).rejects.toThrow(/^Nothing is answering at http:.*Is the server running/);
  });
});

describe("a sitemap.xml.gz", () => {
  it("is unpacked", async () => {
    const server = createServer((_, res) => res.writeHead(200, { "content-type": "application/gzip" }).end(gzipSync("<urlset><url><loc>https://example.com/a/</loc></url></urlset>")));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      expect(await sitemapPages(`${origin}/sitemap.xml.gz`)).toEqual([`${origin}/a/`]);
    } finally {
      server.close();
    }
  });
});

describe("a sitemap index with a child that is missing", () => {
  const read = (files: Record<string, string>) => async (url: string) => {
    const text = files[new URL(url).pathname];
    if (text === undefined) throw new Error(`Could not read the sitemap ${url} (HTTP 404)`);
    return text;
  };
  const index = "<sitemapindex><sitemap><loc>https://e.com/shop.xml</loc></sitemap><sitemap><loc>https://e.com/blog.xml</loc></sitemap></sitemapindex>";

  it("uses the others, and names it only when there is no page at all", async () => {
    const blog = "<urlset><url><loc>https://e.com/a/</loc></url></urlset>";
    expect(await sitemapPages("http://x/sitemap.xml", read({ "/sitemap.xml": index, "/blog.xml": blog }))).toEqual(["http://x/a/"]);
    await expect(sitemapPages("http://x/sitemap.xml", read({ "/sitemap.xml": index }))).rejects.toThrow("blog.xml (HTTP 404)");
  });
});

describe("--sitemap with the site's address", () => {
  it("finds the sitemap in the usual places", async () => {
    const read = async (url: string) => {
      if (url === "http://x/sitemap-index.xml") return "<urlset><url><loc>https://e.com/a/</loc></url></urlset>";
      if (url === "http://y/sitemap.xml") return "<html>the app's page for every address</html>";
      throw new Error("404");
    };
    expect(await sitemapPages("http://x/", read)).toEqual(["http://x/a/"]);
    await expect(sitemapPages("http://y", read)).rejects.toThrow("No sitemap found at http://y. Give its full address");
  });
});

describe("a sitemap with a name of its own", () => {
  const read = (files: Record<string, string>) => async (url: string) => {
    const text = files[new URL(url).pathname];
    if (text === undefined) throw new Error(`Could not read the sitemap ${url} (HTTP 404)`);
    return text;
  };
  const map = "<urlset><url><loc>https://e.com/a/</loc></url></urlset>";

  it("is found in robots.txt, on the server that is measured", async () => {
    const robots = "User-agent: *\nDisallow:\nSitemap: https://e.com/gone.xml\nsitemap: https://e.com/map/pages.xml\n";
    expect(await sitemapPages("http://localhost:3000/", read({ "/robots.txt": robots, "/map/pages.xml": map }))).toEqual(["http://localhost:3000/a/"]);
  });

  it("is asked for when robots.txt has none, or only the site's address", async () => {
    await expect(sitemapPages("http://localhost:3000/", read({ "/robots.txt": "Sitemap: https://e.com/\n" }))).rejects.toThrow(/No sitemap found/);
    await expect(sitemapPages("http://localhost:3000/", read({}))).rejects.toThrow(/No sitemap found/);
  });
});

describe("a sitemap index of indexes", () => {
  const index = (...names: string[]) => `<sitemapindex>${names.map((n) => `<sitemap><loc>https://e.com/${n}</loc></sitemap>`).join("")}</sitemapindex>`;

  it("is followed to the pages, and one that lists itself doesn't go on forever", async () => {
    const files: Record<string, string> = { "/map.xml": index("en.xml", "map.xml"), "/en.xml": index("en-posts.xml", "map.xml"), "/en-posts.xml": "<urlset><url><loc>https://e.com/en/a/</loc></url></urlset>" };
    const asked: string[] = [];
    const pages = await sitemapPages("http://localhost:3000/map.xml", async (url) => (asked.push(new URL(url).pathname), files[new URL(url).pathname]));
    expect(pages).toEqual(["http://localhost:3000/en/a/"]);
    expect(asked).toEqual(["/map.xml", "/en.xml", "/en-posts.xml"]);
  });

  it("stops at 50 sitemaps", async () => {
    let asked = 0;
    const names = Array.from({ length: 300 }, (_, i) => `${i}.xml`);
    await sitemapPages("http://localhost:3000/map.xml", async (url) => (asked++, url.endsWith("/map.xml") ? index(...names) : "<urlset><url><loc>https://e.com/a/</loc></url></urlset>"));
    expect(asked).toBe(51);
  });
});

describe("matchingPages", () => {
  const site = ["/", "/docs/", "/docs/a/", "/docs-old/", "/blog/a/print/", "/search?q=a", "/v1.2/", "/v1x2/", "/%E0%A4%AC/"].map((p) => "http://x" + p);
  const paths = (patterns: string) => matchingPages(site, patterns).map((u) => new URL(u).pathname + new URL(u).search);

  it("takes what starts with a path, several with commas, and * for anything", () => {
    expect(paths("/docs/")).toEqual(["/docs/", "/docs/a/"]);
    expect(paths("docs/, */print/")).toEqual(["/docs/", "/docs/a/", "/blog/a/print/"]);
    expect(paths("https://live.example/docs/a")).toEqual(["/docs/a/"]);
  });

  it("reads dots and question marks as themselves, and letters outside English", () => {
    expect(paths("/v1.2/")).toEqual(["/v1.2/"]);
    expect(paths("/search?q=")).toEqual(["/search?q=a"]);
    expect(paths("/\u092c/")).toEqual(["/%E0%A4%AC/"]);
  });
});

describe("parseSitemap, on what real files hold", () => {
  it("leaves out pages in a comment", () => {
    expect(parseSitemap("<urlset><!-- <url><loc>http://x/old/</loc></url> --><url><loc>http://x/new/</loc></url></urlset>").pages).toEqual(["http://x/new/"]);
  });

  it("reads addresses with brackets and every way to write &", () => {
    const xml = "<url><loc>http://x/?a[]=1&#38;b=2</loc></url><url><loc><![CDATA[http://x/?c=1&d=2]]></loc></url><url><loc>http://x/?e&#x26;f&amp;g</loc></url>";
    expect(parseSitemap(xml).pages).toEqual(["http://x/?a[]=1&b=2", "http://x/?c=1&d=2", "http://x/?e&f&g"]);
  });
});

describe("sitemapPages, with files among the pages", () => {
  const map = (...urls: string[]) => async () => urls.map((u) => `<url><loc>${u}</loc></url>`).join("");

  it("leaves out PDFs and pictures", async () => {
    expect(await sitemapPages("http://x/sitemap.xml", map("http://y/", "http://y/menu.PDF", "http://y/a.jpg?v=2", "http://y/docs/v1.2"))).toEqual(["http://x/", "http://x/docs/v1.2"]);
  });

  it("says so when there is nothing else", async () => {
    await expect(sitemapPages("http://x/sitemap.xml", map("http://y/menu.pdf"))).rejects.toThrow("lists only files (/menu.pdf)");
  });
});

describe("sitemap.txt", () => {
  it("is read as one address per line", async () => {
    const files: Record<string, string> = { "http://x/sitemap.txt": "\uFEFFhttps://y.com/\r\nhttps://y.com/blog/\n\n" };
    const read = async (url: string) => files[url] ?? Promise.reject(new Error("404"));
    expect(await sitemapPages("http://x/", read)).toEqual(["http://x/", "http://x/blog/"]);
  });

  it("is not any page that is no sitemap", () => {
    expect(parseSitemap("<!doctype html><a href='http://x/'>Not found</a>").pages).toEqual([]);
    expect(parseSitemap("Not found\nhttp://x/").pages).toEqual([]);
  });
});

describe("matchingPages, with letters that addresses write as codes", () => {
  it("takes the word and its code for the same", () => {
    const pages = ["http://x/caf%C3%A9/menu/", "http://x/about/"];
    for (const pattern of ["/café/", "/caf%C3%A9/", "http://x/caf%C3%A9/"]) expect(matchingPages(pages, pattern), pattern).toEqual([pages[0]]);
  });
});
