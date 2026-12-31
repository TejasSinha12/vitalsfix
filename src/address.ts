/** Hosts that only exist on this machine or a local network name: a dev or preview server, never https by default. */
const LOCAL_HOST = /^(localhost|127(\.\d{1,3}){3}|0\.0\.0\.0|\[::1\]|[\w-]+(\.[\w-]+)*\.(localhost|test|local))(:\d{1,5})?([/?#]|$)/i;

/** A device on the same network by its number ("192.168.1.5:3000"), e.g. a server opened on a phone: http too. */
const LAN_HOST = /^(10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})(:\d{1,5})?([/?#]|$)/;

/** Whether the text is a local address typed without http:// ("localhost:4321/blog", "127.0.0.1:8080", ":3000"). */
export function isBareLocalAddress(text: string): boolean {
  return /^:\d{1,5}([/?#]|$)/.test(text) || LOCAL_HOST.test(text) || LAN_HOST.test(text);
}

/** Whether a full address is on this machine or the local network: a build to check, not the site visitors open. */
export function isLocalUrl(url: string): boolean {
  return /^file:/i.test(url) || isBareLocalAddress(url.replace(/^https?:\/\//i, ""));
}

/**
 * The page an address names after its "#" ("/guide" in "http://localhost:3000/#/guide?id=start"), for sites that keep all their pages in
 * one HTML file and tell them apart there: Docsify, and Vue or React apps with a hash router. A plain "#install" is only a place on the page.
 */
export function hashPage(url: string): string | undefined {
  return /#!?(\/[^?#]*)/.exec(url)?.[1];
}

/**
 * The address to measure. People type what their server prints, and many print "localhost:4321" with no
 * "http://": for a local host that is turned into http://localhost:4321 (local servers don't use https). Anything
 * else needs its http:// or https://, because guessing which one a real site uses could measure a redirect.
 * Throws with a hint when the text is not an address.
 */
export function pageAddress(text: string): string {
  if (/^https?:\/\//i.test(text)) {
    if (!URL.canParse(text) || /\s/.test(text.trim())) throw new Error(`"${text}" is not a complete web address, e.g. http://localhost:3000`);
    return text;
  }
  if (/^:\d{1,5}([/?#]|$)/.test(text)) return "http://localhost" + text;
  if (LOCAL_HOST.test(text) || LAN_HOST.test(text)) return "http://" + text;
  const looksLikeSite = /^[\w-]+(\.[\w-]+)+(:\d{1,5})?([/?#]|$)/.test(text) && !/\.(json|txt|xml|html?|md)$/i.test(text);
  throw new Error(
    looksLikeSite
      ? `"${text}" needs http:// or https:// in front, e.g. https://${text}`
      : `"${text}" is not a web address. Start it with http:// or https://, e.g. http://localhost:3000`,
  );
}

/**
 * Whether the page answers before Chrome starts, so a server that isn't running gives a plain message instead of
 * Lighthouse's "Chrome prevented page load with an interstitial". Returns the problem in plain words (`down` when no
 * server is listening at all), or undefined when the page answered (or was only slow: then Lighthouse gets its own,
 * longer try).
 */
export async function pageProblem(url: string, timeoutMs = 15_000): Promise<{ message: string; down?: boolean } | undefined> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    const cause = (error as { cause?: { code?: string; message?: string } }).cause;
    const code = cause?.code ?? "";
    // browsers refuse a short list of ports (6000, 6665-6669, 5060...); Node's fetch uses the same list
    if (cause?.message === "bad port") {
      return { message: `Browsers refuse to open port ${new URL(url).port}, so Chrome can't load ${url}. Serve the site on another port, e.g. 3000.` };
    }
    if (code === "ECONNREFUSED") return { message: `Nothing is answering at ${url}. Is the server running, on this port?`, down: true };
    if (code === "ENOTFOUND" || code === "EAI_AGAIN") return { message: `The host in ${url} was not found. Check the address.` };
    if (code.startsWith("CERT_") || code.includes("SELF_SIGNED") || code.includes("TLS")) {
      return { message: `${url} has a certificate the browser won't trust (${code}). Use http:// for a local server.` };
    }
    return undefined;
  }
  await res.body?.cancel();
  const type = res.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (res.status < 400 && type && !["text/html", "application/xhtml+xml"].includes(type)) {
    return { message: `${url} is not a web page (the server sends it as ${type}), so there is nothing to measure. Check the address.` };
  }
  if (res.status >= 400) {
    const reason = res.statusText ? ` ${res.statusText}` : "";
    return { message: `${url} answered ${res.status}${reason}, so there is no page to measure. Check the address.` };
  }
  return undefined;
}
