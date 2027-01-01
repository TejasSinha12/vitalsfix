import { describe, expect, it } from "vitest";
import { libraryOf, twiceFinding } from "../src/twice.js";

const KB = 1024;
const script = (url: string, kb: number, resourceType = "Script") => ({ url, resourceType, transferSize: kb * KB });

describe("libraryOf", () => {
  it("knows a library by its file, whatever version, build or CDN", () => {
    for (const url of ["http://x/js/jquery.min.js", "http://x/jquery-3.7.1.min.js?ver=6.9", "https://code.jquery.com/jquery-4.0.0-beta.2.slim.min.js", "https://cdn.jsdelivr.net/npm/jquery@3.7.1"]) {
      expect(libraryOf(url), url).toBe("jquery");
    }
    expect(libraryOf("https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js")).toBe("bootstrap");
    expect(libraryOf("https://unpkg.com/react@19/umd/react.production.min.js")).toBe("react");
    expect(libraryOf("https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js")).toBe("chart");
  });

  it("doesn't take a plugin or the site's own file for the library", () => {
    for (const url of ["http://x/jquery-migrate.min.js", "http://x/jquery.validate.min.js", "http://x/react-router.js", "http://x/main.js", "http://x/bootstrap-icons.css"]) expect(libraryOf(url), url).toBeUndefined();
  });
});

describe("twiceFinding", () => {
  it("lists both copies and counts all but the biggest", () => {
    const finding = twiceFinding([script("http://x/wp-includes/js/jquery/jquery.min.js?ver=3.7.1", 31), script("https://code.jquery.com/jquery-1.12.4.min.js", 34), script("http://x/jquery-migrate.min.js", 6)], "mobile");
    expect(finding).toMatchObject({ check: "loaded-twice", recipe: "modern-javascript", detail: "31 KB more than one copy" });
    expect(finding!.items.map((i) => i.url)).toEqual(["https://code.jquery.com/jquery-1.12.4.min.js", "http://x/wp-includes/js/jquery/jquery.min.js?ver=3.7.1"]);
  });

  it("finds one file under two versions of its address", () => {
    expect(twiceFinding([script("http://x/main.css?ver=1", 20, "Stylesheet"), script("http://x/main.css?ver=2", 20, "Stylesheet")], "mobile")?.detail).toBe("20 KB more than one copy");
  });

  it("is quiet about a library's CSS next to its script, two sites' main.js, one file asked for twice, and small ones", () => {
    expect(twiceFinding([script("http://x/swiper.js", 40), script("http://x/swiper.css", 10, "Stylesheet")], "mobile")).toBeUndefined();
    expect(twiceFinding([script("http://x/main.js", 40), script("http://y/main.js", 40)], "mobile")).toBeUndefined();
    expect(twiceFinding([script("http://x/jquery.js", 40), script("http://x/jquery.js", 40)], "mobile")).toBeUndefined();
    expect(twiceFinding([script("http://x/aos.js", 4), script("http://y/aos.js", 4)], "mobile")).toBeUndefined();
  });
});
