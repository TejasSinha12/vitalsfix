import { describe, expect, it } from "vitest";
import { hiddenPictureFinding } from "../src/hiddenpictures.js";
import { offscreenFinding, type Picture } from "../src/offscreen.js";
import type { PageRequest } from "../src/prefetch.js";

const at = (file: string) => `http://127.0.0.1:5300/img/${file}`;
const picture = (file: string, more: Partial<Picture> = {}): Picture => ({ url: at(file), kind: "img", top: 0, late: false, element: "img.logo", ...more });
const request = (file: string, transferSize: number, priority = "Low"): PageRequest => ({ url: at(file), resourceType: "Image", transferSize, priority });

describe("hiddenPictureFinding", () => {
  it("lists hidden pictures that were downloaded, biggest first", () => {
    const pictures = [picture("light.png"), picture("dark.png", { hidden: true }), picture("menu.jpg", { hidden: true, element: "img#menu" })];
    const requests = [request("light.png", 40_000), request("dark.png", 40_960), request("menu.jpg", 204_800, "Medium")];
    const finding = hiddenPictureFinding(pictures, requests, "mobile")!;
    expect(finding).toMatchObject({ check: "hidden-images", recipe: "images", detail: "2 pictures, 240 KB", impact: 520 });
    expect(finding.items.map((i) => i.url)).toEqual([at("menu.jpg"), at("dark.png")]);
    expect(finding.items[0].note).toBe('img#menu, hidden on this screen: with loading="lazy" it waits until it shows');
    // they have no place on the page, so they are not "below the first screen"
    expect(offscreenFinding(pictures, requests, "mobile")).toBeUndefined();
  });

  it("leaves out a file the page shows somewhere else, small ones and lazy ones", () => {
    const requests = [request("a.png", 100_000), request("b.png", 5_000)];
    expect(hiddenPictureFinding([picture("a.png", { hidden: true }), picture("a.png", { top: 3000 })], requests, "mobile")).toBeUndefined();
    expect(hiddenPictureFinding([picture("b.png", { hidden: true })], requests, "mobile")).toBeUndefined();
    expect(hiddenPictureFinding([picture("a.png", { hidden: true, late: true })], requests, "mobile")).toBeUndefined();
  });
});
