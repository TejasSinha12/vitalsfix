import { requestsOf, type PageRequest } from "./prefetch.js";
import type { LighthouseResult } from "./lighthouse.js";

/** What a page's downloads are made of. "other" is data, manifests and what Chrome gives no kind. */
export type FileKind = "html" | "css" | "js" | "images" | "fonts" | "media" | "other";

/** How many files of a kind a page downloaded, and their size together in bytes, as sent (compressed). */
export interface KindWeight {
  files: number;
  bytes: number;
}

export type WeightByKind = Partial<Record<FileKind, KindWeight>>;

const KINDS: Record<string, FileKind> = { Document: "html", Stylesheet: "css", Script: "js", Image: "images", Font: "fonts", Media: "media" };

export const KIND_NAMES: Record<FileKind, string> = { html: "HTML", css: "CSS", js: "JavaScript", images: "pictures", fonts: "fonts", media: "video and sound", other: "other" };

/**
 * The kind of a file. Chrome calls a file that a <link rel="prefetch"> or a script's fetch() asked for "Other" or "Fetch", so there its content
 * type decides: a prefetched script is JavaScript all the same.
 */
function kindOf({ resourceType, mimeType = "" }: PageRequest): FileKind {
  const known = KINDS[resourceType ?? ""];
  if (known) return known;
  if (/^(?:text|application)\/(?:x-)?javascript$/i.test(mimeType)) return "js";
  if (/^text\/css$/i.test(mimeType)) return "css";
  if (/^image\//i.test(mimeType)) return "images";
  if (/^font\/|^application\/(?:x-)?font/i.test(mimeType)) return "fonts";
  if (/^(?:video|audio)\//i.test(mimeType)) return "media";
  return "other";
}

/** What was downloaded, by kind. Files inside the page (data:, blob:) were not downloaded a second time and are left out. */
export function weightByKind(requests: PageRequest[]): WeightByKind {
  const out: WeightByKind = {};
  for (const request of requests) {
    if (!/^https?:/i.test(request.url)) continue;
    const kind = (out[kindOf(request)] ??= { files: 0, bytes: 0 });
    kind.files++;
    kind.bytes += request.transferSize ?? 0;
  }
  return out;
}

export const weightOf = (lhr: LighthouseResult): WeightByKind => weightByKind(requestsOf(lhr));

/** The kinds that make up the page, biggest first: "pictures 800 KB, JavaScript 300 KB". Those under 2% of it are left out. */
export function weightText(weight: WeightByKind | undefined, size: (bytes: number) => string): string | undefined {
  const kinds = (Object.entries(weight ?? {}) as [FileKind, KindWeight][]).sort(([, a], [, b]) => b.bytes - a.bytes);
  const total = kinds.reduce((sum, [, k]) => sum + k.bytes, 0);
  const shown = kinds.filter(([, k]) => k.bytes >= total * 0.02 && k.bytes > 0);
  return shown.length ? shown.map(([kind, k]) => `${KIND_NAMES[kind]} ${size(k.bytes)}`).join(", ") : undefined;
}

/** A kind of file that changed between two reports, e.g. the JavaScript a new package added. */
export interface KindChange {
  kind: FileKind;
  before: number;
  after: number;
}

/** Less than this is the same build again: a header that got longer, a file that compressed a little better. */
const SAME = 2048;

/** Which kinds of files got heavier or lighter, biggest change first. Nothing when one report is of a version that didn't note them. */
export function kindChanges(before: WeightByKind | undefined, after: WeightByKind | undefined): KindChange[] {
  if (!before || !after) return [];
  const kinds = [...new Set([...Object.keys(before), ...Object.keys(after)])] as FileKind[];
  return kinds
    .map((kind) => ({ kind, before: before[kind]?.bytes ?? 0, after: after[kind]?.bytes ?? 0 }))
    .filter((c) => Math.abs(c.after - c.before) >= SAME)
    .sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before));
}

/** "pictures -400 KB, JavaScript +12 KB", or undefined when nothing changed. */
export function kindChangesText(changes: KindChange[] | undefined, size: (bytes: number) => string): string | undefined {
  if (!changes?.length) return undefined;
  return changes.map((c) => `${KIND_NAMES[c.kind]} ${c.after > c.before ? "+" : "-"}${size(Math.abs(c.after - c.before))}`).join(", ");
}
