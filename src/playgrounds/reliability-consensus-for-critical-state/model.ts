// After this, the reader can answer: where must the members of a consensus store run so that
// losing any one region does not stop it, and what does that placement cost on every write?
// Three regions with fixed distances. A write waits until a majority of ALL members, dead ones
// included, has written it down. The leader counts itself.

export const REGIONS = ["Frankfurt", "Dublin", "Virginia"] as const;
/** Round trips in ms. Within a region it is 1 ms between two zones. */
export const RTT = [[1, 25, 90], [25, 1, 75], [90, 75, 1]];
export const MAX_PER_REGION = 5;
export const MAX_MEMBERS = 7;

export type Layout = [number, number, number];
export const size = (l: Layout) => l[0] + l[1] + l[2];
export const majority = (n: number) => Math.floor(n / 2) + 1;

export interface Outcome { alive: number; need: number; writes: boolean; leader: number | null; ms: number | null }

/** What the store can do while the region `down` is away (null: all are up). */
export function outcome(l: Layout, down: number | null): Outcome {
  const n = size(l), need = majority(n);
  const up = l.map((k, r) => (r === down ? 0 : k));
  const alive = up.reduce((a, b) => a + b, 0);
  if (n === 0 || alive < need) return { alive, need, writes: false, leader: null, ms: null };
  let best: { leader: number; ms: number } | null = null;
  up.forEach((k, leader) => {
    if (k === 0) return;
    const acks = up.flatMap((m, r) => Array.from({ length: m }, () => RTT[leader][r])).sort((a, b) => a - b);
    acks[0] = 0; // the leader itself
    const ms = acks[need - 1];
    if (!best || ms < best.ms) best = { leader, ms };
  });
  return { alive, need, writes: true, leader: best!.leader, ms: best!.ms };
}

export const survivesAny = (l: Layout) => size(l) > 0 && REGIONS.every((_, r) => outcome(l, r).writes);

export interface State { layout: Layout; down: number | null; prediction: string | null; started: boolean; seen: { layout: Layout; down: number | null }[] }
export type Action = { type: "predict"; value: string } | { type: "add" | "remove"; region: number } | { type: "down"; region: number | null } | { type: "reset" };
export const init = (): State => ({ layout: [3, 2, 0], down: null, prediction: null, started: false, seen: [] });

export function step(s: State, a: Action): State {
  const saw = (x: State): State => ({ ...x, seen: [...x.seen, { layout: x.layout, down: x.down }] });
  switch (a.type) {
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "add": case "remove": {
      const n = s.layout[a.region] + (a.type === "add" ? 1 : -1);
      if (n < 0 || n > MAX_PER_REGION || (a.type === "add" && size(s.layout) >= MAX_MEMBERS) || (a.type === "remove" && size(s.layout) <= 1)) return s;
      return saw({ ...s, layout: s.layout.map((k, r) => (r === a.region ? n : k)) as Layout });
    }
    case "down": return saw({ ...s, down: a.region, started: s.started || a.region !== null });
    case "reset": return init();
  }
}

export const CHALLENGES = [
  { id: "any", text: "Find a layout that survives the loss of any one region." },
  { id: "fast", text: "Do it with a write of 25 ms or less while all regions are up." },
  { id: "small", text: "Do it with only three members. What does a write cost now?" },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  return s.seen.some(({ layout }) => survivesAny(layout) && (id === "any" || (id === "fast" ? outcome(layout, null).ms! <= 25 : size(layout) === 3)));
}
