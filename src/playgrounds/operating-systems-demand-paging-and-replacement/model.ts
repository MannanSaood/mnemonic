// Purpose: after this, the reader can answer "We added memory and it got slower. How can that
// be, and which replacement policies rule it out?"
// Insight: when memory is full, the policy picks the victim, and that choice decides how many
// faults you get. FIFO ignores use, so a bigger memory can give more faults (Belady's anomaly).
// With LRU and with the optimal policy, a bigger memory holds everything the smaller one held.

export type Policy = "fifo" | "lru" | "clock" | "opt" | "you";
export type Load = "nightly" | "hot" | "loop";
export type Frames = "3" | "4";
export const POLICY: Record<Policy, { label: string; rule: string }> = {
  fifo: { label: "FIFO", rule: "The page that was loaded first leaves." },
  lru: { label: "LRU", rule: "The page that was not used for the longest time leaves." },
  clock: { label: "Clock", rule: "A hand goes round the frames. It clears the used mark of each page it passes, and takes the first page without one." },
  opt: { label: "Optimal", rule: "The page that will not be needed for the longest time leaves. This needs to know the future." },
  you: { label: "You", rule: "On each fault with full frames, you press the page that leaves. You can see what comes next." },
};
export const LOADS: Record<Load, { label: string; refs: number[] }> = {
  nightly: { label: "Nightly reports", refs: [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5] },
  hot: { label: "One busy page", refs: [1, 2, 1, 3, 1, 4, 1, 5, 1, 2, 1, 3] },
  loop: { label: "A loop over four", refs: [1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4] },
};

export interface Slot { page: number; loaded: number; used: number; bit: boolean }
export interface Sim { slots: Slot[]; hand: number }
export interface Row { page: number; fault: boolean; evicted: number | null; slots: number[]; frame: number }

/** The frame whose page leaves. Moves the clock hand and clears marks on the way. */
export function victim(sim: Sim, policy: Exclude<Policy, "you">, future: number[]): { index: number; sim: Sim } {
  const { slots } = sim;
  const least = (f: (s: Slot) => number) => slots.reduce((b, s, i) => (f(s) < f(slots[b]) ? i : b), 0);
  if (policy === "fifo") return { index: least((s) => s.loaded), sim };
  if (policy === "lru") return { index: least((s) => s.used), sim };
  if (policy === "opt") {
    const next = (s: Slot) => { const i = future.indexOf(s.page); return i < 0 ? Infinity : i; };
    return { index: slots.reduce((b, s, i) => (next(s) > next(slots[b]) ? i : b), 0), sim };
  }
  const marks = slots.map((s) => ({ ...s }));
  let hand = sim.hand;
  while (marks[hand].bit) { marks[hand].bit = false; hand = (hand + 1) % marks.length; }
  return { index: hand, sim: { slots: marks, hand: (hand + 1) % marks.length } };
}

/** Use refs[t]. `choice` is the frame to empty when the reader decides. */
export function use(sim: Sim, refs: number[], t: number, frames: number, policy: Policy, choice?: number): { sim: Sim; row: Row } | null {
  const page = refs[t];
  const at = sim.slots.findIndex((s) => s.page === page);
  const row = (slots: Slot[], frame: number, fault: boolean, evicted: number | null): Row => ({ page, fault, evicted, slots: slots.map((s) => s.page), frame });
  if (at >= 0) {
    const slots = sim.slots.map((s, i) => (i === at ? { ...s, used: t, bit: true } : s));
    return { sim: { ...sim, slots }, row: row(slots, at, false, null) };
  }
  const fresh: Slot = { page, loaded: t, used: t, bit: true };
  if (sim.slots.length < frames) {
    const slots = [...sim.slots, fresh];
    return { sim: { ...sim, slots }, row: row(slots, slots.length - 1, true, null) };
  }
  let index: number, base = sim;
  if (policy === "you") {
    if (choice === undefined || choice < 0 || choice >= frames) return null; // waiting for the reader
    index = choice;
  } else ({ index, sim: base } = victim(sim, policy, refs.slice(t + 1)));
  const evicted = base.slots[index].page;
  const slots = base.slots.map((s, i) => (i === index ? fresh : s));
  return { sim: { ...base, slots }, row: row(slots, index, true, evicted) };
}

export function faults(refs: number[], frames: number, policy: Exclude<Policy, "you">): number {
  let sim: Sim = { slots: [], hand: 0 }, n = 0;
  refs.forEach((_, t) => { const r = use(sim, refs, t, frames, policy)!; sim = r.sim; n += r.row.fault ? 1 : 0; });
  return n;
}

export type Guess = "fewer" | "same" | "more";
export interface State {
  load: Load; policy: Policy; frames: Frames; sim: Sim; rows: Row[];
  scores: Record<string, number>; guess: Guess | null;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "set"; load?: Load; policy?: Policy; frames?: Frames }
  | { type: "next" }
  | { type: "run" }
  | { type: "evict"; frame: number }
  | { type: "fill" }
  | { type: "reset" };

export const scoreKey = (load: Load, policy: Policy, frames: Frames) => `${load}-${policy}-${frames}`;
export const init = (): State => ({ load: "nightly", policy: "fifo", frames: "3", sim: { slots: [], hand: 0 }, rows: [], scores: {}, guess: null });
export const count = (s: State) => s.rows.filter((r) => r.fault).length;
export const refsOf = (s: State) => LOADS[s.load].refs;
export const ended = (s: State) => s.rows.length === refsOf(s).length;
/** True when the reader has to pick a victim before anything else can happen. */
export const waiting = (s: State) => s.policy === "you" && !ended(s) && s.sim.slots.length === Number(s.frames) && !s.sim.slots.some((x) => x.page === refsOf(s)[s.rows.length]);

function advance(s: State, choice?: number): State {
  if (ended(s)) return s;
  const r = use(s.sim, refsOf(s), s.rows.length, Number(s.frames), s.policy, choice);
  if (!r) return s;
  const t = { ...s, sim: r.sim, rows: [...s.rows, r.row] };
  return ended(t) ? { ...t, scores: { ...t.scores, [scoreKey(t.load, t.policy, t.frames)]: count(t) } } : t;
}
const restart = (s: State): State => ({ ...s, sim: { slots: [], hand: 0 }, rows: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "set": return restart({ ...s, load: a.load ?? s.load, policy: a.policy ?? s.policy, frames: a.frames ?? s.frames });
    case "next": return advance(s);
    case "run": {
      let t = ended(s) ? restart(s) : s;
      while (!ended(t) && !waiting(t)) t = advance(t);
      return t;
    }
    case "evict": return waiting(s) ? advance(s, a.frame) : s;
    case "fill": {
      const scores = { ...s.scores };
      for (const p of ["fifo", "lru", "clock", "opt"] as const) for (const f of ["3", "4"] as const) scores[scoreKey(s.load, p, f)] = faults(refsOf(s), Number(f), p);
      return { ...s, scores };
    }
    case "reset": return init();
  }
}
