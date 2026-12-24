// A pool of four upload buffers. Free buffers form a stack: head names the first free slot and
// next[slot] names the one below it. Taking a slot reads the head, reads its next, and swaps the
// head with a compare-and-swap. The reader schedules three workers that share the pool.
//
// Purpose. After this, the reader can answer: "The compare-and-swap succeeded, so how can the
// stack be broken?" It checked that the head has the same value, not that nothing happened. A slot
// that was taken and put back looks unchanged, and the next that was read earlier is out of date.
//
// Each line is one atomic step. Two repairs are offered: a version number beside the head, and a
// pool that holds returned slots back while any worker is in the middle of a take.

export type Mode = "plain" | "tag" | "wait";
export const MODES: Mode[] = ["plain", "tag", "wait"];
export const MODE_NAMES: Record<Mode, string> = { plain: "slot number only", tag: "slot + version", wait: "safe reclamation" };
export const LETTERS = ["A", "B", "C"];
export const SLOTS = 4;
export const NONE = -1;

export type Op = "take" | "give";
/** A stalls in the middle of a take, B takes two and returns the first, C comes later. */
export const PROGRAMS: Op[][] = [["take"], ["take", "take", "give"], ["take"]];

export interface Worker {
  /** index into its program */ op: number;
  /** line inside the operation */ pc: number;
  head: number; ver: number; next: number;
  /** slots it is using, oldest first */ using: number[];
}
export interface World { head: number; ver: number; next: number[]; parked: number[]; w: Worker[] }

export const world = (): World => ({
  head: 0, ver: 0, next: [1, 2, 3, NONE], parked: [],
  w: PROGRAMS.map(() => ({ op: 0, pc: 0, head: NONE, ver: 0, next: NONE, using: [] })),
});
export const finished = (w: World, i: number) => w.w[i].op >= PROGRAMS[i].length;
export const over = (w: World) => w.w.every((_, i) => finished(w, i));
const taking = (w: World) => w.w.some((t, i) => !finished(w, i) && PROGRAMS[i][t.op] === "take" && t.pc > 0);

/** Slots on the free stack, top first. */
export function freeList(w: World): number[] {
  const out: number[] = [];
  for (let s = w.head; s !== NONE && !out.includes(s); s = w.next[s]) out.push(s);
  return out;
}

export interface Damage { slot: number; users: string[]; free: boolean }
/** A slot that two workers use, or that is in use and still listed as free. */
export function damage(w: World): Damage | null {
  const free = freeList(w);
  const all = Array.from({ length: SLOTS }, (_, slot) => ({ slot, users: w.w.flatMap((t, i) => t.using.includes(slot) ? [LETTERS[i]] : []), free: free.includes(slot) }));
  return all.find((d) => d.users.length > 1) ?? all.find((d) => d.users.length === 1 && d.free) ?? null;
}

export type Kind = "ok" | "win" | "fail" | "bad";
export interface Happened { w: World; text: string; kind: Kind }
const show = (s: number) => (s === NONE ? "nothing" : `slot ${s}`);

/** Run worker i's next line. */
export function advance(mode: Mode, from: World, i: number): Happened {
  const w: World = { ...from, next: [...from.next], parked: [...from.parked], w: from.w.map((t) => ({ ...t, using: [...t.using] })) };
  const t = w.w[i], who = LETTERS[i];
  const end = () => { t.op++; t.pc = 0; };
  /** put parked slots back once nobody is in the middle of a take */
  const settle = (h: Happened): Happened => {
    if (mode === "wait" && w.parked.length && !taking(w)) {
      for (const s of w.parked) { w.next[s] = w.head; w.head = s; }
      return { ...h, text: `${h.text}. Nobody is in the middle of a take, so ${w.parked.map(show).join(", ")} is free again` };
    }
    return h;
  };
  const done = (h: Happened) => { const r = settle(h); if (r !== h) w.parked = []; return r; };

  if (PROGRAMS[i][t.op] === "take") {
    if (t.pc === 0) {
      t.head = w.head; t.ver = w.ver;
      if (t.head === NONE) { end(); return done({ w, text: `${who} found no free slot`, kind: "ok" }); }
      t.pc = 1;
      return { w, text: `${who} read head: ${show(t.head)}${mode === "tag" ? `, version ${t.ver}` : ""}`, kind: "ok" };
    }
    if (t.pc === 1) {
      t.next = w.next[t.head]; t.pc = 2;
      return { w, text: `${who} read next: ${show(t.next)} is below ${show(t.head)}`, kind: "ok" };
    }
    if (w.head !== t.head || (mode === "tag" && w.ver !== t.ver)) {
      const why = w.head !== t.head ? `it expected ${show(t.head)} and found ${show(w.head)}` : `the slot is the same, but version ${t.ver} is now ${w.ver}`;
      t.pc = 0;
      return done({ w, text: `${who}'s swap failed: ${why}. ${who} starts again`, kind: "fail" });
    }
    const stale = w.next[t.head] !== t.next;
    w.head = t.next; w.ver++;
    t.using.push(t.head);
    end();
    return done({
      w, kind: stale ? "bad" : "win",
      text: stale ? `${who}'s swap succeeded, because the head is ${show(t.head)} again. But ${who} read next too long ago, and the head is now ${show(t.next)}` : `${who} took ${show(t.head)}, and the head is now ${show(w.head)}`,
    });
  }
  const mine = t.using[0];
  if (mode === "wait") {
    t.using.shift();
    w.parked.push(mine);
    end();
    return done({ w, text: `${who} gave ${show(mine)} back`, kind: "ok" });
  }
  if (t.pc === 0) {
    t.head = w.head; t.ver = w.ver; t.pc = 1;
    w.next[mine] = w.head;
    return { w, text: `${who} set next of ${show(mine)} to ${show(w.head)}`, kind: "ok" };
  }
  if (w.head !== t.head || (mode === "tag" && w.ver !== t.ver)) {
    t.pc = 0;
    return { w, text: `${who}'s swap failed: the head moved. ${who} starts again`, kind: "fail" };
  }
  w.head = mine; w.ver++;
  t.using.shift();
  end();
  return { w, text: `${who} gave ${show(mine)} back, and it is the head again`, kind: "win" };
}

export const LINES: Record<Op, string[]> = {
  take: ["h = head", "n = next[h]", "CAS(head, h, n)"],
  give: ["next[s] = head", "CAS(head, old, s)"],
};
export const linesOf = (mode: Mode, op: Op) => (op === "give" && mode === "wait" ? ["hand s to the pool"] : LINES[op]);

/* ---------------- every order ---------------- */

export interface Tally { total: number; bad: number; example: number[] | null }
const cache = new Map<Mode, Tally>();

/** Count every schedule of A and B, and those in which a slot ends up free while in use. */
export function everyOrder(mode: Mode): Tally {
  const hit = cache.get(mode);
  if (hit) return hit;
  const memo = new Map<string, Tally>();
  const go = (w: World): Tally => {
    if (finished(w, 0) && finished(w, 1)) return damage(w) ? { total: 1, bad: 1, example: [] } : { total: 1, bad: 0, example: null };
    const k = JSON.stringify(w);
    const known = memo.get(k);
    if (known) return known;
    const out: Tally = { total: 0, bad: 0, example: null };
    [0, 1].forEach((i) => {
      if (finished(w, i)) return;
      const r = go(advance(mode, w, i).w);
      out.total += r.total;
      out.bad += r.bad;
      if (r.example && (!out.example || r.example.length + 1 < out.example.length)) out.example = [i, ...r.example];
    });
    memo.set(k, out);
    return out;
  };
  const r = go(world());
  cache.set(mode, r);
  return r;
}

/* ---------------- the playground ---------------- */

export type Guess = "fails" | "fine" | "broken";
export const ANSWER: Guess = "broken";
export interface TraceItem { id: number; text: string; kind: Kind; who: string }
export interface Row { mode: Mode; total: number; bad: number }
export interface State {
  mode: Mode; w: World; trace: TraceItem[]; seq: number; guess: Guess | null; rows: Row[];
  /** the reader has seen a stale swap succeed */ fooled: number;
  /** swaps refused by the version, although the slot matched */ caught: number;
  /** runs that the reader finished, per mode */ runs: Record<Mode, { ended: number; broken: number }>;
}
export type Action =
  | { type: "guess"; guess: Guess } | { type: "mode"; mode: Mode } | { type: "step"; i: number } | { type: "run"; i: number }
  | { type: "again" } | { type: "every" } | { type: "example" } | { type: "reset" };

const noRuns = () => ({ plain: { ended: 0, broken: 0 }, tag: { ended: 0, broken: 0 }, wait: { ended: 0, broken: 0 } });
export const init = (): State => ({ mode: "plain", w: world(), trace: [], seq: 0, guess: null, rows: [], fooled: 0, caught: 0, runs: noRuns() });
export const revealed = (s: State) => s.fooled > 0 || s.rows.some((r) => r.mode === "plain");
const fresh = (s: State, mode: Mode): State => ({ ...s, mode, w: world(), trace: [] });

function one(s: State, i: number): State {
  if (finished(s.w, i)) return s;
  const sameSlot = s.mode === "tag" && s.w.w[i].pc === 2 && s.w.w[i].head === s.w.head && s.w.w[i].ver !== s.w.ver;
  const h = advance(s.mode, s.w, i);
  const n: State = {
    ...s, w: h.w, seq: s.seq + 1, trace: [...s.trace, { id: s.seq + 1, text: h.text, kind: h.kind, who: LETTERS[i] }],
    fooled: s.fooled + (h.kind === "bad" ? 1 : 0), caught: s.caught + (sameSlot ? 1 : 0),
  };
  if (!over(h.w)) return n;
  const r = s.runs[s.mode];
  return { ...n, runs: { ...s.runs, [s.mode]: { ended: r.ended + 1, broken: r.broken + (damage(h.w) ? 1 : 0) } } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "mode": return fresh(s, a.mode);
    case "step": return one(s, a.i);
    case "run": { let n = s; while (!finished(n.w, a.i)) n = one(n, a.i); return n; }
    case "again": return fresh(s, s.mode);
    case "every": {
      if (s.rows.some((r) => r.mode === s.mode)) return s;
      const { total, bad } = everyOrder(s.mode);
      return { ...s, rows: [...s.rows, { mode: s.mode, total, bad }] };
    }
    case "example": {
      const { example } = everyOrder(s.mode);
      if (!example) return s;
      const n = example.reduce(one, fresh(s, s.mode));
      return { ...n, runs: s.runs, fooled: s.fooled, caught: s.caught };
    }
    case "reset": return init();
  }
}
