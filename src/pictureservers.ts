import type { FindingItem } from "./findings.js";

/**
 * Servers that send a picture in the size the address asks for. Checked on December 28, 2026: a GitHub avatar is 451 KB
 * as it is and 12 KB with s=64, a Gravatar 435 KB at 800 pixels and 6 KB at 64, a photo of Unsplash 4.6 MB and 22 KB with
 * w=400&auto=format. just-the-docs.com shows 86 avatars of its contributors in full size: 5.3 MB of its 5.6 MB page.
 */
const SERVERS: [host: RegExp, size: string, add: string][] = [
  [/^avatars\.githubusercontent\.com$/, "s", "s=128"],
  [/^(?:[\w-]+\.)?gravatar\.com$/, "s", "s=128"],
  [/^images\.unsplash\.com$/, "w", "w=800&auto=format"],
];

/** What to add to a picture's address to get a smaller one, or undefined when its server has no such setting or it is set. */
export function sizeSetting(url: string | undefined): string | undefined {
  if (!url || !URL.canParse(url)) return undefined;
  const { hostname, searchParams, search } = new URL(url);
  const server = SERVERS.find(([host]) => host.test(hostname));
  return server && !searchParams.has(server[1]) ? `${search ? "&" : "?"}${server[2]}` : undefined;
}

/** Mark too big pictures that their server makes smaller when asked: no file to convert, only an address to change. */
export function markPictureServers(items: FindingItem[]): void {
  for (const item of items) {
    const add = sizeSetting(item.url);
    if (add) item.note ??= `add ${add} to its address, with twice its width on the page: the server then sends it smaller`;
  }
}
