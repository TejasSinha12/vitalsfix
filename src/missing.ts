import { isLocalUrl } from "./address.js";
import type { PageRequest } from "./prefetch.js";

/** A stylesheet, script, font or picture of the page's own site that the server answered with an error. */
export interface MissingFile {
  url: string;
  status: number;
}

/** What a page needs to look and work as it should; a failed ping or API call says nothing about the build. */
const NEEDED = new Set(["Stylesheet", "Script", "Font", "Image"]);

/** Browsers ask for this address by themselves when the page names no icon. */
const ASKED_BY_CHROME = /\/favicon\.ico$/i;

/**
 * The site's own files that came back with an error (404, 500). A page without its stylesheets and pictures is fast and
 * its report says nothing about the real one: the Python Packaging guide (Sphinx, Furo theme), opened with a "/" too
 * many at the end, lost all its CSS and got 100 with no warning. It happens when a site built for
 * /docs/ is served from the root or the other way round. Files from other servers are left out: a blocked ad or
 * counter is not a broken build.
 */
export function missingFiles(requests: PageRequest[], pageUrl: string): MissingFile[] {
  const page = originOf(pageUrl);
  const found = new Map<string, MissingFile>();
  for (const { url, statusCode, resourceType } of requests) {
    if (!statusCode || statusCode < 400 || !NEEDED.has(resourceType ?? "")) continue;
    if (originOf(url) !== page || ASKED_BY_CHROME.test(new URL(url).pathname)) continue;
    found.set(url, { url, status: statusCode });
  }
  return [...found.values()];
}

function originOf(url: string): string | undefined {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

/**
 * The warning's two parts: how many files are missing, and what to do about it. A live site that lacks a script or a
 * picture is what its visitors get, so its numbers are right: jupyterbook.org links a script that isn't there. Without
 * its CSS a page is another page, wherever it is.
 */
export function missingText(missing: MissingFile[]): { what: string; todo: string } {
  const count = missing.length === 1 ? "1 file of this page is missing" : `${missing.length} files of this page are missing`;
  if (missing.every((f) => !isLocalUrl(f.url) && !/\.css$/i.test(f.url.split(/[?#]/)[0]))) {
    return { what: `${count}, for visitors too:`, todo: "Add what is missing, or take out the link to it: the browser asks for it on every visit." };
  }
  return {
    what: `${count}, so these numbers don't count:`,
    todo: "Check the address (a / too many at the end?) and that the site is served from the folder it was built for (its base path).",
  };
}
