import { describe, expect, it } from "vitest";
import { pageAddress } from "../src/address.js";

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
