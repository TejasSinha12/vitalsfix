import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { shiftCauses, traceShifts } from "../src/shifts.js";

// Loads a small page in headless Chrome, apart from e2e.test.ts so the two run side by side. Skip with
// VITALSFIX_SKIP_E2E=1.
describe.skipIf(process.env.VITALSFIX_SKIP_E2E)("layout shifts in real Chrome", () => {
  it("sees that a script hid the block above the text, which then jumped", async () => {
    const page = `<!doctype html><meta name="viewport" content="width=device-width"><title>x</title><body style="margin:0;padding-top:1px"><div id="intro" style="height:400px">Intro</div>
      <p id="text" style="height:300px">Some text the reader has already started on</p>
      <div id="popup" style="position:fixed">Menu</div><script src="/app.js"></script>`;
    const script = `document.querySelector("#popup").style.display = "none"; document.querySelector("#intro").style.display = "none";`;
    // the script takes a second to come, so the text is on screen before it runs
    const jumpy = createServer((req, res) => {
      if (req.url === "/app.js") setTimeout(() => res.writeHead(200, { "content-type": "text/javascript" }).end(script), 1000);
      else res.writeHead(200, { "content-type": "text/html" }).end(page);
    });
    await new Promise<void>((done) => jumpy.listen(0, "127.0.0.1", done));
    try {
      const trace = await traceShifts(`http://127.0.0.1:${(jumpy.address() as { port: number }).port}/`);
      const causes = shiftCauses(trace);
      expect(causes[0].text).toMatch(/^p#text moved 4\d\d px up \(CLS 0\.\d\d\) right after a script hid div#intro$/);
      // hiding something that floats over the page moves nothing
      expect(trace.changes.map((c) => c.element)).not.toContain("div#popup");
    } finally {
      await new Promise<void>((done) => jumpy.close(() => done()));
    }
  }, 120_000);

  it("names the block added above the text, not the one added further down in the same moment", async () => {
    const page = `<!doctype html><meta name="viewport" content="width=device-width"><title>x</title><body style="margin:0;padding-top:1px"><div id="top"></div>
      <p id="text" style="height:300px;margin:0">Some text</p><div id="end"></div><script defer src="/app.js"></script>`;
    const script = `const add = (where, id, height) => { const e = document.createElement("div"); e.id = id; e.style.height = height; document.querySelector(where).append(e); };
      add("#top", "banner", "200px"); add("#end", "panel", "500px");`;
    const server = createServer((req, res) => {
      if (req.url === "/app.js") setTimeout(() => res.writeHead(200, { "content-type": "text/javascript" }).end(script), 1000);
      else res.writeHead(200, { "content-type": "text/html" }).end(page);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const trace = await traceShifts(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
      expect(trace.changes.map((c) => c.element)).toEqual(["div#banner", "div#panel"]);
      expect(shiftCauses(trace)[0].text).toMatch(/^p#text moved 200 px down \(CLS 0\.\d\d\) right after a script added div#banner$/);
    } finally {
      await new Promise<void>((done) => server.close(() => done()));
    }
  }, 120_000);

  it("names what a blocking script adds at the top while the rest of the HTML is still to come", async () => {
    const page = `<!doctype html><meta name="viewport" content="width=device-width"><title>x</title><body style="margin:0;padding-top:1px"><div id="top"></div>
      <p id="text" style="height:300px;margin:0">Some text</p><script src="/app.js"></script><p id="rest" style="height:300px">The rest of the page</p>`;
    const script = `const e = document.createElement("div"); e.id = "banner"; e.style.height = "200px"; document.querySelector("#top").append(e);`;
    const server = createServer((req, res) => {
      if (req.url === "/app.js") setTimeout(() => res.writeHead(200, { "content-type": "text/javascript" }).end(script), 1000);
      else res.writeHead(200, { "content-type": "text/html" }).end(page);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const trace = await traceShifts(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
      // not #text and #rest, which the browser added while it read the HTML
      expect(trace.changes.map((c) => c.element)).toEqual(["div#banner"]);
      expect(shiftCauses(trace)[0].text).toMatch(/^p#text moved 200 px down \(CLS 0\.\d\d\) right after a script added div#banner$/);
    } finally {
      await new Promise<void>((done) => server.close(() => done()));
    }
  }, 120_000);

  it("sees it too when the script comes right away, by holding script files until the page has painted", async () => {
    // defer: without holding it back, the script runs before the first paint and nothing visible moves
    const page = `<!doctype html><meta name="viewport" content="width=device-width"><title>x</title><script defer src="/app.js"></script>
      <body style="margin:0;padding-top:1px"><div id="intro" style="height:400px">Intro</div><p id="text" style="height:300px">Some text</p>`;
    const quick = createServer((req, res) => {
      if (req.url === "/app.js") res.writeHead(200, { "content-type": "text/javascript" }).end(`document.querySelector("#intro").style.display = "none";`);
      else res.writeHead(200, { "content-type": "text/html" }).end(page);
    });
    await new Promise<void>((done) => quick.listen(0, "127.0.0.1", done));
    try {
      const trace = await traceShifts(`http://127.0.0.1:${(quick.address() as { port: number }).port}/`, { holdScripts: true });
      expect(shiftCauses(trace)[0].text).toMatch(/^p#text moved 4\d\d px up \(CLS 0\.\d\d\) right after a script hid div#intro$/);
    } finally {
      await new Promise<void>((done) => quick.close(() => done()));
    }
  }, 120_000);
});
