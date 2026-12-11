/** Hosts that only exist on this machine or a local network name: a dev or preview server, never https by default. */
const LOCAL_HOST = /^(localhost|127(\.\d{1,3}){3}|0\.0\.0\.0|\[::1\]|[\w-]+(\.[\w-]+)*\.(localhost|test|local))(:\d{1,5})?([/?#]|$)/i;

/**
 * The address to measure. People type what their server prints, and many print "localhost:4321" with no
 * "http://": for a local host that is turned into http://localhost:4321 (local servers don't use https). Anything
 * else needs its http:// or https://, because guessing which one a real site uses could measure a redirect.
 * Throws with a hint when the text is not an address.
 */
export function pageAddress(text: string): string {
  if (/^https?:\/\//i.test(text)) return text;
  if (/^:\d{1,5}([/?#]|$)/.test(text)) return "http://localhost" + text;
  if (LOCAL_HOST.test(text)) return "http://" + text;
  const looksLikeSite = /^[\w-]+(\.[\w-]+)+(:\d{1,5})?([/?#]|$)/.test(text) && !/\.(json|txt|xml|html?|md)$/i.test(text);
  throw new Error(
    looksLikeSite
      ? `"${text}" needs http:// or https:// in front, e.g. https://${text}`
      : `"${text}" is not a web address. Start it with http:// or https://, e.g. http://localhost:3000`,
  );
}
