import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FRAMEWORK_IDS, frameworkById } from "../src/framework.js";
import { CHECKS } from "../src/findings.js";
import { ABOUT, findRecipe, recipeFor } from "../src/recipes.js";

const read = (name: string) => readFileSync(new URL(`../recipes/${name}.md`, import.meta.url), "utf8");

describe("recipeFor", () => {
  it("keeps only the project's framework in the By framework section", () => {
    const text = recipeFor(read("images"), frameworkById("next")!, "images");
    expect(text).toContain("## For Next.js");
    expect(text).toContain("next/image");
    expect(text).not.toContain("astro:assets");
    expect(text).not.toContain("NuxtImg");
    expect(text).toContain("vitalsfix recipe images --all");
    // the rest of the recipe is untouched
    expect(text).toContain("## Fix, in this order");
    expect(text).toContain("## Don't");
  });

  it("matches a framework listed together with others", () => {
    const html = recipeFor(read("images"), frameworkById("html")!, "images");
    expect(html).toContain("<picture>");
    expect(html).toContain("sharp-cli");
    expect(html).not.toContain("next/image");
  });

  it("matches a Vite app by its UI library", () => {
    const text = recipeFor(read("main-thread"), { id: "vite", name: "Vite", labels: ["Vite", "React"] }, "main-thread");
    expect(text).toContain("React.lazy");
    expect(text).not.toContain("client:visible");
  });

  it("shows an Eleventy site its own fixes and the plain HTML ones", () => {
    const text = recipeFor(read("lcp-image"), frameworkById("eleventy")!, "lcp-image");
    expect(text).toContain("## For Eleventy");
    expect(text).toContain('loading="eager" fetchpriority="high"');
    expect(text).toContain("rel=\"preload\" as=\"image\"");
    expect(text).not.toContain("next/image");
    // a plain HTML project doesn't get the Eleventy bullets
    expect(recipeFor(read("lcp-image"), frameworkById("html")!, "lcp-image")).not.toContain("eleventy-img");
  });

  it("shows a Hugo site its own fixes and the plain HTML ones, and keeps Hugo's out of other projects", () => {
    const text = recipeFor(read("images"), frameworkById("hugo")!, "images");
    expect(text).toContain("## For Hugo");
    expect(text).toContain("render-image.html");
    expect(text).toContain("<picture>");
    expect(text).not.toContain("eleventyImageTransformPlugin");
    // Hugo is a known framework label, so its bullets don't count as advice for everyone
    for (const id of ["html", "eleventy", "next"]) {
      expect(recipeFor(read("images"), frameworkById(id)!, "images"), id).not.toContain("render-image.html");
    }
  });

  it("shows a MkDocs site its own fixes, whole, and a Zensical site the same ones", () => {
    const text = recipeFor(read("render-blocking"), frameworkById("mkdocs")!, "render-blocking");
    expect(text).toContain("## For MkDocs");
    // the hook has empty lines in it: it must not be cut off at the first one
    expect(text).toContain("import posixpath");
    expect(text).toContain("page.write_text(LINK.sub(inline");
    expect(text).not.toContain("**Next.js:**");
    expect(recipeFor(read("fonts"), frameworkById("zensical")!, "fonts")).toContain("`font: false`");
    // MkDocs is a known framework label, so its bullets don't count as advice for everyone
    expect(recipeFor(read("fonts"), frameworkById("next")!, "fonts")).not.toContain("`font: false`");
  });

  it("shows a Jekyll site its own fixes and the plain HTML ones, and keeps Jekyll's out of other projects", () => {
    const text = recipeFor(read("server"), frameworkById("jekyll")!, "server");
    expect(text).toContain("## For Jekyll");
    expect(text).toContain("WEBrick");
    expect(recipeFor(read("caching"), frameworkById("jekyll")!, "caching")).toContain("include:");
    // Jekyll is a known framework label, so its bullets don't count as advice for everyone
    for (const id of ["html", "hugo", "eleventy"]) {
      expect(recipeFor(read("server"), frameworkById(id)!, "server"), id).not.toContain("WEBrick");
    }
  });

  it("has a framework's name as a label of its own in every bullet that is for one", () => {
    // "**Sphinx with the pydata theme**" was no label at all, so every project was shown it
    const names = ["Next.js", "Nuxt", "Astro", "SvelteKit", "Gatsby", "TanStack Start", "Docusaurus", "VitePress", "Eleventy", "Angular", "Analog", "Vite", "Hugo", "Jekyll", "MkDocs", "Zensical", "Sphinx", "mdBook", "Quarto", "Docsify", "WordPress", "plain HTML"];
    for (const file of readdirSync("recipes")) {
      const section = /^## By framework\s*$([\s\S]*?)(?=^## )/m.exec(readFileSync(`recipes/${file}`, "utf8"))?.[1] ?? "";
      for (const line of section.split("\n").filter((l) => l.startsWith("- "))) {
        const start = /^- \*\*(.+?)\*\*/.exec(line)?.[1] ?? "";
        const labels = start.replace(/:$/, "").split(/ \/ /).map((l) => l.toLowerCase());
        if (names.some((n) => start.toLowerCase().includes(n.toLowerCase()))) expect(start.endsWith(":") && names.some((n) => labels.includes(n.toLowerCase())), `${file}: ${start}`).toBe(true);
      }
    }
  });

  it("doesn't show another framework's bullet because its name contains a library name", () => {
    const vite = recipeFor(read("caching"), { id: "vite", name: "Vite", labels: ["Vite", "React"] }, "caching");
    expect(vite).toContain("/assets/*");
    expect(vite).not.toContain("Create React App");
    expect(recipeFor(read("caching"), frameworkById("cra")!, "caching")).toContain("/static/*");
    // a generic React bullet still reaches every React project
    expect(recipeFor(read("lcp-image"), { id: "vite", name: "Vite", labels: ["Vite", "React"] }, "lcp-image")).toContain("client-rendered React");
  });

  it("doesn't give server-rendered React frameworks the single-page app advice", () => {
    const gatsby = recipeFor(read("lcp-image"), frameworkById("gatsby")!, "lcp-image");
    expect(gatsby).toContain("<StaticImage loading=\"eager\"");
    expect(gatsby).not.toContain("client-rendered React");
    const rr = recipeFor(read("client-rendering"), frameworkById("react-router")!, "client-rendering");
    expect(rr).toContain("clientLoader");
    expect(rr).not.toContain("vite-react-ssg");
    // a React-only bullet with no framework of its own still reaches them
    expect(recipeFor(read("dom-size"), frameworkById("gatsby")!, "dom-size")).toContain("**React / Next.js");
  });

  it("gives VitePress its own and the Vue fixes, not the single-page app ones", () => {
    const lcp = recipeFor(read("lcp-image"), frameworkById("vitepress")!, "lcp-image");
    expect(lcp).toContain("**VitePress:**");
    expect(lcp).not.toContain("client-rendered React or Vue (SPA)");
    expect(recipeFor(read("main-thread"), frameworkById("vitepress")!, "main-thread")).toContain("defineAsyncComponent");
    expect(recipeFor(read("third-parties"), frameworkById("vitepress")!, "third-parties")).not.toContain("index.html");
  });

  it("shows bullets that aren't for any framework to every framework", () => {
    for (const id of FRAMEWORK_IDS) expect(recipeFor(read("layout-shift"), frameworkById(id)!, "layout-shift"), id).toContain("Markdown / CMS content");
  });

  it("keeps every framework's own steps from projects made with something else", () => {
    const rails = { id: "rails", name: "Rails", labels: ["Rails"] };
    for (const id of FRAMEWORK_IDS) {
      const { name } = frameworkById(id)!;
      const text = recipeFor(`## By framework\n- **${name}:** its own step\n- **Any other site:** a step for all\n`, rails, "x");
      expect(text, name).toContain("a step for all");
      expect(text, name).not.toContain("its own step");
    }
  });

  it("returns the whole recipe when nothing matches", () => {
    const original = read("fonts");
    expect(recipeFor(original, { id: "rails", name: "Rails", labels: ["Rails"] }, "fonts")).toBe(original);
    expect(recipeFor("# No framework section\n", frameworkById("next")!, "x")).toBe("# No framework section\n");
  });

  it("has fixes for every framework in every recipe", () => {
    const names = readdirSync(new URL("../recipes/", import.meta.url)).map((f) => f.replace(/\.md$/, ""));
    for (const id of FRAMEWORK_IDS) {
      const missing = names.filter((n) => recipeFor(read(n), frameworkById(id)!, n) === read(n));
      expect(missing, `recipes with no fix for ${id}`).toEqual([]);
    }
  });
});

describe("findRecipe", () => {
  const names = readdirSync(new URL("../recipes/", import.meta.url)).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));

  it("says what every recipe is for", () => {
    expect(Object.keys(ABOUT).sort()).toEqual([...names].sort());
  });

  it("finds a recipe by its name, ignoring case", () => {
    expect(findRecipe("images", names, CHECKS)).toEqual({ name: "images", suggestions: [] });
    expect(findRecipe("Fonts", names, CHECKS).name).toBe("fonts");
  });

  it("finds the recipe for every check id the audit can report, also without -insight", () => {
    for (const [id, check] of Object.entries(CHECKS)) expect(findRecipe(id, names, CHECKS)).toMatchObject({ name: check.recipe, via: "check" });
    expect(findRecipe("cache", names, CHECKS).name).toBe("caching");
    expect(findRecipe("cls-culprits", names, CHECKS)).toMatchObject({ name: "layout-shift", via: "check" });
  });

  it("finds a recipe by metric or plain word", () => {
    expect(findRecipe("lcp", names, CHECKS)).toMatchObject({ name: "lcp-image", via: "alias" });
    expect(findRecipe("INP", names, CHECKS).name).toBe("main-thread");
    expect(findRecipe("ttfb", names, CHECKS).name).toBe("server");
  });

  it("suggests close names for a typo or part of a name, and nothing for an unrelated word", () => {
    expect(findRecipe("imgaes", names, CHECKS)).toEqual({ suggestions: ["images"] });
    expect(findRecipe("layout", names, CHECKS).suggestions).toEqual(["layout-shift"]);
    expect(findRecipe("thread", names, CHECKS).suggestions).toEqual(["main-thread"]);
    expect(findRecipe("nope", names, CHECKS)).toEqual({ suggestions: [] });
  });
});

describe("words people try before they know the recipe names", () => {
  it("open the recipe that covers them", () => {
    const names = ["images", "server", "render-blocking", "main-thread"];
    const found = (word: string) => findRecipe(word, names, {}).name;
    expect(["brotli", "WebP", "css", "js"].map(found)).toEqual(["server", "images", "render-blocking", "main-thread"]);
  });
});
