import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pageAddress, pageProblem } from "../src/address.js";

describe("pageAddress", () => {
  it("keeps addresses that already say http:// or https://", () => {
    expect(pageAddress("http://localhost:3000/blog/")).toBe("http://localhost:3000/blog/");
    expect(pageAddress("https://example.com")).toBe("https://example.com");
    expect(pageAddress("HTTP://127.0.0.1:8080")).toBe("HTTP://127.0.0.1:8080");
  });

  it("adds http:// to local servers, as dev and preview servers print them", () => {
    expect(pageAddress("localhost:4321")).toBe("http://localhost:4321");
    expect(pageAddress("localhost:4321/blog/?x=1")).toBe("http://localhost:4321/blog/?x=1");
    expect(pageAddress("localhost")).toBe("http://localhost");
    expect(pageAddress("127.0.0.1:8080/")).toBe("http://127.0.0.1:8080/");
    expect(pageAddress("0.0.0.0:3000")).toBe("http://0.0.0.0:3000");
    expect(pageAddress("[::1]:5173")).toBe("http://[::1]:5173");
    expect(pageAddress("my-app.localhost:3000")).toBe("http://my-app.localhost:3000");
    expect(pageAddress("blog.test")).toBe("http://blog.test");
  });

  it("reads a bare port as localhost", () => {
    expect(pageAddress(":3000")).toBe("http://localhost:3000");
    expect(pageAddress(":3000/about")).toBe("http://localhost:3000/about");
  });

  it("doesn't guess http or https for a real site, but shows how to write it", () => {
    expect(() => pageAddress("example.com/blog")).toThrow('"example.com/blog" needs http:// or https:// in front, e.g. https://example.com/blog');
  });

  it("says when the text is not an address at all", () => {
    expect(() => pageAddress("before.json")).toThrow('"before.json" is not a web address');
    expect(() => pageAddress("localhostess")).toThrow("is not a web address");
    expect(() => pageAddress("ftp://localhost")).toThrow("is not a web address");
  });
});

describe("pageProblem", () => {
  let server: Server;
  let base: string;
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === "/") return res.writeHead(200, { "content-type": "text/html" }).end("<h1>hi</h1>");
      if (req.url === "/old") return res.writeHead(301, { location: "/" }).end();
      if (req.url === "/broken") return res.writeHead(500).end();
      res.writeHead(404).end();
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it("is happy with a page that answers, also after a redirect", async () => {
    expect(await pageProblem(base + "/")).toBeUndefined();
    expect(await pageProblem(base + "/old")).toBeUndefined();
  });

  it("names the status of a missing or broken page", async () => {
    expect(await pageProblem(base + "/nope")).toEqual({ message: `${base}/nope answered 404 Not Found, so there is no page to measure. Check the address.` });
    expect((await pageProblem(base + "/broken"))?.message).toContain("answered 500 Internal Server Error");
  });

  it("says when no server is running on the port", async () => {
    const closed = createServer();
    await new Promise<void>((done) => closed.listen(0, "127.0.0.1", done));
    const port = (closed.address() as AddressInfo).port;
    await new Promise((done) => closed.close(done));
    expect(await pageProblem(`http://127.0.0.1:${port}/`)).toEqual({ message: `Nothing is answering at http://127.0.0.1:${port}/. Is the server running, on this port?`, down: true });
  });

  it("says when browsers refuse the port", async () => {
    expect((await pageProblem("http://127.0.0.1:6000/"))?.message).toBe("Browsers refuse to open port 6000, so Chrome can't load http://127.0.0.1:6000/. Serve the site on another port, e.g. 3000.");
  });
});

describe("addresses on the local network", () => {
  it("are read as http, like localhost", () => {
    expect(pageAddress("192.168.1.5:3000/blog")).toBe("http://192.168.1.5:3000/blog");
    expect(pageAddress("10.0.0.7")).toBe("http://10.0.0.7");
    expect(pageAddress("172.20.1.1:8080")).toBe("http://172.20.1.1:8080");
    expect(() => pageAddress("172.40.1.1")).toThrow("needs http://");
  });
});

describe("an address cut short or with a space in it", () => {
  it("is refused before Chrome starts", () => {
    for (const text of ["http://", "https://local host/", "http://localhost:3000/a b", "http://localhost:99999"]) expect(() => pageAddress(text)).toThrow("is not a complete web address");
    expect(pageAddress("http://localhost:3000/a%20b")).toBe("http://localhost:3000/a%20b");
  });
});

describe("an address that isn't a web page", () => {
  it("is named before Chrome starts", async () => {
    const server = createServer((_, res) => res.writeHead(200, { "content-type": "application/json; charset=utf-8" }).end("{}"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const problem = await pageProblem(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api`);
      expect(problem?.message).toContain("is not a web page (the server sends it as application/json)");
    } finally {
      server.close();
    }
  });
});
