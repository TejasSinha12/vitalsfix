import { describe, expect, it } from "vitest";
import { lcpRedraw } from "../src/redraw.js";

// from Chrome's traces of a docs page made with Analog, shortened
const candidate = (ts: number, data: object) => ({ name: "largestContentfulPaint::Candidate", ts, args: { data: { isOutermostMainFrame: true, navigationId: "A", nodeName: "P", type: "text", ...data } } });
const first = candidate(100, { nodeId: 13, size: 61540 });

describe("a text the app drew twice", () => {
  it("is the same kind of element, new, and hardly larger", () => {
    expect(lcpRedraw([candidate(200, { nodeId: 216, size: 61880 }), { name: "firstContentfulPaint", ts: 100 }, first])).toEqual({ from: 61540, to: 61880 });
  });

  it("is not a font that arrived, a picture, a bigger text or another page", () => {
    expect(lcpRedraw([first])).toBeUndefined();
    for (const second of [{ nodeId: 13, size: 61880 }, { nodeId: 216, size: 61880, type: "image" }, { nodeId: 216, size: 90000 }, { nodeId: 216, size: 61880, nodeName: "H1" }, { nodeId: 216, size: 61880, navigationId: "B" }, { nodeId: 216, size: 61880, isOutermostMainFrame: false }]) {
      expect(lcpRedraw([first, candidate(200, second)]), JSON.stringify(second)).toBeUndefined();
    }
  });
});
