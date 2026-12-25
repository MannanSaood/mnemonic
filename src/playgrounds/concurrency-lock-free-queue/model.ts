// Two request threads add audit events to a linked queue and a shipper takes them out. Adding
// takes two writes: link the node behind the last one, then move the tail. The reader schedules
// the three threads and stops one between its two writes.
//
// Purpose. After this, the reader can answer: "How can a queue without locks go on when a thread
// stops half-way through an add?" Whoever finds the tail behind moves it, and then does its own
// work. And if removed nodes are used again too early, a swap can succeed on a node that has left
// the queue, and the event is lost.
//
// Each line is one atomic step. Reading two or three pointers counts as one step here.

export type Mode = "wait" | "help" | "reuse";
export const MODES: Mode[] = ["wait", "help", "reuse"];
export const MODE_NAMES: Record<Mode, string> = { wait: "wait for the other", help: "finish its work", reuse: "finish + reuse nodes" };
export const LETTERS = ["A", "B", "C"];
export const EVENTS = ["", "login", "refund", "export"];
/** Node that A and B put in. */
export const MINE = [2, 3];
export const TAKES = 2;
export const NONE = -1;
/** A thread that is asked to finish gives up after this many steps. */
export const PATIENCE = 10;

export interface Thread { pc: number; h: number; t: number; n: number; done: number; steps: number }
export interface World { mode: Mode; head: number; tail: number; next: number[]; gone: number[]; out: string[]; th: Thread[] }
export const world = (mode: Mode): World => ({
  mode, head: 0, tail: 1, next: [1, NONE, NONE, NONE], gone: [], out: [],
  th: LETTERS.map(() => ({ pc: 0, h: NONE, t: NONE, n: NONE, done: 0, steps: 0 })),
});
export const finished = (w: World, i: number) => w.th[i].done >= (i === 2 ? TAKES : 1);
export const over = (w: World) => w.th.every((_, i) => finished(w, i));

/** Nodes that a walk from the head reaches. */
export function chain(w: World): number[] {
  const out: number[] = [];
  for (let k = w.head; k !== NONE && !out.includes(k); k = w.next[k]) out.push(k);
  return out;
}
/** Events that a thread believes it has added, and that nobody will ever take out. */
export function lost(w: World): string[] {
  const here = chain(w).slice(1);
  return MINE.filter((k, i) => (w.th[i].pc === 2 || finished(w, i)) && !here.includes(k) && !w.out.includes(EVENTS[k])).map((k) => EVENTS[k]);
}

export type Kind = "ok" | "win" | "fail" | "help" | "bad";
export interface Happened { w: World; text: string; kind: Kind }
export const nodeName = (k: number) => (k === NONE ? "nothing" : k === 0 ? "the empty first node" : `"${EVENTS[k]}"`);

export function advance(from: World, i: number): Happened {
  const w: World = { ...from, next: [...from.next], gone: [...from.gone], out: [...from.out], th: from.th.map((t) => ({ ...t })) };
  const t = w.th[i], who = LETTERS[i];
  t.steps++;
  const behind = (last: number, next: number): Happened => {
    t.pc = 0;
    if (w.mode === "wait") return { w, text: `${who} finds a node behind the tail. Somebody is half-way through an add, so ${who} looks again later`, kind: "fail" };
    if (w.tail !== last) return { w, text: `${who} wanted to move the tail, but it has moved already. ${who} starts again`, kind: "ok" };
    w.tail = next;
    return { w, text: `${who} finds the tail behind and moves it to ${nodeName(next)} for the other thread. Then ${who} starts its own work again`, kind: "help" };
  };
  if (i === 2) {
    if (t.pc === 0) {
      t.h = w.head; t.t = w.tail; t.n = w.next[w.head]; t.pc = 1;
      return { w, text: `C read the head, the tail and the first event: ${nodeName(t.n)}`, kind: "ok" };
    }
    if (t.n === NONE) { t.pc = 0; t.done++; return { w, text: "C found the queue empty", kind: "win" }; }
    if (t.h === t.t) return behind(t.t, t.n);
    t.pc = 0;
    w.head = t.n;
    w.out.push(EVENTS[t.n]);
    w.gone.push(t.h);
    if (w.mode === "reuse") w.next[t.h] = NONE;
    t.done++;
    return { w, text: `C moved the head and took ${nodeName(t.n)}. The node before it ${w.mode === "reuse" ? "is wiped and goes back to the pool" : "has left the queue"}`, kind: "win" };
  }
  const mine = MINE[i];
  if (t.pc === 0) {
    t.t = w.tail; t.n = w.next[w.tail]; t.pc = 1;
    return { w, text: `${who} read the tail: ${nodeName(t.t)}, with ${nodeName(t.n)} behind it`, kind: "ok" };
  }
  if (t.pc === 1) {
    if (t.n !== NONE) return behind(t.t, t.n);
    if (w.next[t.t] !== NONE) { t.pc = 0; return { w, text: `${who}'s swap failed: ${nodeName(w.next[t.t])} is behind ${nodeName(t.t)} now. ${who} starts again`, kind: "fail" }; }
    w.next[t.t] = mine; t.pc = 2;
    if (w.gone.includes(t.t)) return { w, text: `${who}'s swap worked, because ${nodeName(t.t)} has nothing behind it again. But that node left the queue long ago. ${nodeName(mine)} hangs on a node that nobody visits`, kind: "bad" };
    return { w, text: `${who} linked ${nodeName(mine)} behind ${nodeName(t.t)}. The tail does not know yet`, kind: "win" };
  }
  t.pc = 0; t.done++;
  if (w.tail === t.t) { w.tail = mine; return { w, text: `${who} moved the tail to ${nodeName(mine)}. Its add is complete`, kind: "win" }; }
  return { w, text: `${who} wanted to move the tail, but it has moved already. ${who}'s add is complete`, kind: "win" };
}

export function linesOf(w: World, i: number): string[] {
  const t = w.th[i], full = t.pc === 1 && (i === 2 ? t.n !== NONE && t.h === t.t : t.n !== NONE);
  const other = w.mode === "wait" ? "look again" : "CAS(tail, t, n)";
  if (i === 2) return ["read head, tail, first", full ? other : t.pc === 1 && t.n === NONE ? "queue is empty" : "CAS(head, h, first)"];
  return ["t = tail, n = t.next", full ? other : "CAS(t.next, none, mine)", "CAS(tail, t, mine)"];
}

/* ---------------- every order ---------------- */

export interface Tally { total: number; bad: number; example: number[] | null }
const cache = new Map<Mode, Tally>();
/** Every order of the three threads, and those in which an event is lost. For the modes that always end. */
export function everyOrder(mode: Exclude<Mode, "wait">): Tally {
  const hit = cache.get(mode);
  if (hit) return hit;
  const memo = new Map<string, Tally>();
  const go = (w: World): Tally => {
    if (over(w)) { const bad = lost(w).length > 0; return { total: 1, bad: bad ? 1 : 0, example: bad ? [] : null }; }
    const k = JSON.stringify([w.head, w.tail, w.next, w.gone, w.out, w.th.map((t) => [t.pc, t.h, t.t, t.n, t.done])]);
    const known = memo.get(k);
    if (known) return known;
    const out: Tally = { total: 0, bad: 0, example: null };
    LETTERS.forEach((_, i) => {
      if (finished(w, i)) return;
      const r = go(advance(w, i).w);
      out.total += r.total;
      out.bad += r.bad;
      if (r.example && (!out.example || r.example.length + 1 < out.example.length)) out.example = [i, ...r.example];
    });
    memo.set(k, out);
    return out;
  };
  const r = go(world(mode));
  cache.set(mode, r);
  return r;
}

/* ---------------- the playground ---------------- */

export type Guess = "wait" | "help" | "over";
export const ANSWER: Guess = "help";
export interface State {
  w: World; guess: Guess | null; seq: number; last: { id: number; text: string; kind: Kind } | null;
  /** steps that a thread spent on finding the tail behind, in the waiting version */ waited: number;
  /** times somebody moved the tail for another thread */ helped: number;
  /** events that were lost */ lost: number;
  rows: { mode: Mode; total: number; bad: number }[];
}
export type Action =
  | { type: "guess"; guess: Guess } | { type: "mode"; mode: Mode } | { type: "step"; i: number } | { type: "run"; i: number }
  | { type: "again" } | { type: "every" } | { type: "example" } | { type: "reset" };

export const init = (): State => ({ w: world("wait"), guess: null, seq: 0, last: null, waited: 0, helped: 0, lost: 0, rows: [] });
export const revealed = (s: State) => s.helped > 0;
const fresh = (s: State, mode: Mode): State => ({ ...s, w: world(mode), last: null });

function one(s: State, i: number): State {
  if (finished(s.w, i)) return s;
  const h = advance(s.w, i);
  return {
    ...s, w: h.w, seq: s.seq + 1, last: { id: s.seq + 1, text: h.text, kind: h.kind },
    waited: s.waited + (h.kind === "fail" && s.w.mode === "wait" && s.w.th[i].n !== NONE ? 1 : 0),
    helped: s.helped + (h.kind === "help" ? 1 : 0), lost: s.lost + (h.kind === "bad" ? 1 : 0),
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "mode": return fresh(s, a.mode);
    case "again": return fresh(s, s.w.mode);
    case "step": return one(s, a.i);
    case "run": {
      let n = s;
      for (let k = 0; k < PATIENCE && !finished(n.w, a.i); k++) n = one(n, a.i);
      if (!finished(n.w, a.i)) return { ...n, last: { id: n.seq, text: `${LETTERS[a.i]} used ${PATIENCE} steps and is still not finished. The tail stays behind until the thread that linked the last event runs again`, kind: "fail" } };
      return n;
    }
    case "every": {
      const { mode } = s.w;
      if (mode === "wait" || s.rows.some((r) => r.mode === mode)) return s;
      const { total, bad } = everyOrder(mode);
      return { ...s, rows: [...s.rows, { mode, total, bad }] };
    }
    case "example": {
      const { mode } = s.w;
      const example = mode === "wait" ? null : everyOrder(mode).example;
      if (!example) return s;
      let n = fresh(s, mode);
      for (const i of example) { n = one(n, i); if (n.last?.kind === "bad") break; }
      return n;
    }
    case "reset": return init();
  }
}
