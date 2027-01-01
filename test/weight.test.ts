import { describe, expect, it } from "vitest";
import { kindChanges, kindChangesText, weightByKind, weightText } from "../src/weight.js";
import { formatBytes } from "../src/report.js";

const KB = 1024;
const files = [
  { url: "http://x/", resourceType: "Document", transferSize: 10 * KB },
  { url: "http://x/a.js", resourceType: "Script", transferSize: 200 * KB },
  { url: "http://x/next.js", resourceType: "Other", mimeType: "text/javascript", transferSize: 100 * KB },
  { url: "http://x/a.webp", resourceType: "Image", transferSize: 800 * KB },
  { url: "data:image/png;base64,AAAA", resourceType: "Image", transferSize: 0 },
  { url: "http://x/data.json", resourceType: "Fetch", mimeType: "application/json", transferSize: 1 * KB },
];

describe("weightByKind", () => {
  it("adds up each kind of file, a prefetched script as JavaScript, and leaves out files inside the page", () => {
    expect(weightByKind(files)).toEqual({
      html: { files: 1, bytes: 10 * KB },
      js: { files: 2, bytes: 300 * KB },
      images: { files: 1, bytes: 800 * KB },
      other: { files: 1, bytes: 1 * KB },
    });
  });
});

describe("weightText", () => {
  it("names the kinds that matter, biggest first", () => {
    expect(weightText(weightByKind(files), formatBytes)).toBe("pictures 800 KB, JavaScript 300 KB");
  });

  it("has nothing to say about a report of an older version or a page of 0 bytes", () => {
    expect(weightText(undefined, formatBytes)).toBeUndefined();
    expect(weightText({ html: { files: 1, bytes: 0 } }, formatBytes)).toBeUndefined();
  });
});

describe("kindChanges", () => {
  const was = { js: { files: 2, bytes: 300 * KB }, images: { files: 1, bytes: 800 * KB }, html: { files: 1, bytes: 10 * KB } };

  it("names what got lighter and heavier, biggest change first, and not what stayed the same", () => {
    const now = { js: { files: 3, bytes: 312 * KB }, images: { files: 1, bytes: 400 * KB }, html: { files: 1, bytes: 10 * KB + 90 }, fonts: { files: 1, bytes: 20 * KB } };
    expect(kindChangesText(kindChanges(was, now), formatBytes)).toBe("pictures -400 KB, fonts +20 KB, JavaScript +12 KB");
  });

  it("says nothing when a report is of an older version: its files are not known, not gone", () => {
    expect(kindChanges(undefined, was)).toEqual([]);
    expect(kindChangesText(kindChanges(was, was), formatBytes)).toBeUndefined();
  });
});
