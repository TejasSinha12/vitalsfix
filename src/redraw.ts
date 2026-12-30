/**
 * Text that was on the screen already and is drawn again a little larger while the app starts. Chrome counts the later
 * drawing as the largest element, so LCP says 3 or 4 seconds for a text visitors could read from the first paint on. Seen on
 * an Angular portfolio's About page (26,676 and then 26,680 square pixels) and on a docs site made with Analog, whose Markdown pages are
 * written into the page a second time (61,540 and then 61,880): image and CSS fixes don't change such an LCP.
 */
export interface LcpRedraw {
  /** Sizes of the first and the counted drawing, in square pixels as Chrome reports them. */
  from: number;
  to: number;
}

interface TraceEvent {
  name: string;
  ts: number;
  args?: { data?: { isOutermostMainFrame?: boolean; navigationId?: string; nodeId?: number; nodeName?: string; size?: number; type?: string } };
}

/** The same text drawn again is at most a few pixels larger; a bigger step is another element. */
const SAME_SIZE = 1.03;

export function lcpRedraw(events: TraceEvent[]): LcpRedraw | undefined {
  const candidates = events
    .filter((e) => e.name === "largestContentfulPaint::Candidate" && e.args?.data?.isOutermostMainFrame && e.args.data.size)
    .sort((a, b) => a.ts - b.ts)
    .map((e) => e.args!.data!);
  const last = candidates.at(-1);
  const before = candidates.at(-2);
  if (!last || !before || last.type !== "text" || before.type !== "text" || last.navigationId !== before.navigationId) return undefined;
  // the same element again is a web font that replaced the fallback; a new one was made by a script
  if (last.nodeId === before.nodeId || last.nodeName !== before.nodeName || last.size! > before.size! * SAME_SIZE) return undefined;
  return { from: before.size!, to: last.size! };
}

export const REDRAWN_NOTE = "it was on the screen before: the app drew it again, a hair larger, and Chrome counts the later one";
