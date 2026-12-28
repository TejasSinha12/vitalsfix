import { describe, expect, it } from "vitest";
import { markPictureServers, sizeSetting } from "../src/pictureservers.js";
import { itemText } from "../src/report.js";

describe("pictures whose server makes them smaller on request", () => {
  it("say what to add to the address", () => {
    expect(sizeSetting("https://avatars.githubusercontent.com/u/280420?v=4")).toBe("&s=128");
    expect(sizeSetting("https://www.gravatar.com/avatar/205e460b")).toBe("?s=128");
    expect(sizeSetting("https://secure.gravatar.com/avatar/205e460b?d=mm")).toBe("&s=128");
    expect(sizeSetting("https://images.unsplash.com/photo-1506744038136")).toBe("?w=800&auto=format");
  });
  it("say nothing when a size is asked for, or the server is another one", () => {
    for (const url of ["https://avatars.githubusercontent.com/u/1?s=64&v=4", "https://images.unsplash.com/photo-1?w=3000", "https://a.dev/avatar.png", "https://notgravatar.com/a", "hero.png", undefined]) expect(sizeSetting(url)).toBeUndefined();
  });
  it("are named with their file in the report", () => {
    const items = [{ element: "li > img", url: "https://avatars.githubusercontent.com/u/280420?v=4", wastedBytes: 1 }, { element: "img", url: "https://a.dev/a.png" }];
    markPictureServers(items);
    expect(items.map(itemText)).toEqual(["li > img (280420): add &s=128 to its address, with twice its width on the page: the server then sends it smaller", "img (a.png)"]);
  });
});
