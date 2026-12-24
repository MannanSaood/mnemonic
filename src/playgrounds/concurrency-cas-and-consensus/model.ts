// One winner: the primary database is down, and several health-check threads each propose a
// different replica as the new primary. All of them must end up using the same one. The reader
// schedules the threads and compares three ways to decide, then sees the everyday retry loop.
//
// Purpose. After this, the reader can answer: "What can compare-and-swap do that plain reads and
// writes, or a first-one-wins flag, cannot?" It has exactly one winner, and it leaves the winner's
// value where every loser can read it, so any number of threads agree and nobody waits.
//
// The programs are fixed and every schedule is counted. A program that fails here does not prove
// that all programs fail; Herlihy's 1991 paper does, and the lesson says so.

export type Prog = "plain" | "tas" | "cas" | "loop";
export const PROGS: Prog[] = ["plain", "tas", "cas", "loop"];
export const NAMES: Record<Prog, string> = { plain: "read, then write", tas: "test-and-set", cas: "compare-and-swap", loop: "CAS retry loop" };
export const LETTERS = ["A", "B", "C", "D"];
export const CAP = 10;
export const USED_AT_START = 8;
export type Size = 2 | 3 | 4;

/** Replica proposed by thread i. */
export const mine = (i: number) => i + 1;
export const replica = (r: number) => `replica-${r}`;

export const LINES: Record<Prog, string[]> = {
  plain: ["seen = chosen", "if seen is none:\n  chosen = mine", "use chosen"],
  tas: ["offer[me] = mine", "won = testAndSet(flag)", "lost: use an offer\n  that is not mine", "won: use mine"],
  cas: ["CAS(chosen, none, mine)", "use chosen"],
  loop: ["n = used\n  (full? give up)", "CAS(used, n, n + 1)\n  (failed? go back)"],
};
export const DONE = 9;

export interface Thread { pc: number; /** value read earlier, 0 = none */ seen: number; /** replica used, or 1 = got a slot, 0 = refused */ result: number | null }
export interface World { th: Thread[]; chosen: number; flag: boolean; offers: number[]; used: number }

export const world = (n: Size): World => ({
  th: Array.from({ length: n }, () => ({ pc: 0, seen: 0, result: null })), chosen: 0, flag: false, offers: Array(n).fill(0), used: USED_AT_START,
});
export const over = (w: World) => w.th.every((t) => t.pc === DONE);

export interface Happened { w: World; text: string; kind: "ok" | "fail" | "win" }

/** Run thread i's next line. */
export function advance(p: Prog, from: World, i: number): Happened {
  const w: World = { ...from, th: from.th.map((t) => ({ ...t })), offers: [...from.offers] };
  const t = w.th[i];
  const who = LETTERS[i];
  const use = (r: number, how: string): Happened => { t.result = r; t.pc = DONE; return { w, text: `${who} uses ${replica(r)}${how}`, kind: "ok" }; };
  if (p === "plain") {
    if (t.pc === 0) {
      t.seen = w.chosen;
      t.pc = t.seen ? 2 : 1;
      return { w, text: `${who} read ${t.seen ? replica(t.seen) : "none"}`, kind: "ok" };
    }
    if (t.pc === 1) {
      const was = w.chosen;
      w.chosen = mine(i);
      t.pc = 2;
      return { w, text: was ? `${who} wrote ${replica(mine(i))} over ${replica(was)}` : `${who} wrote ${replica(mine(i))}`, kind: was ? "fail" : "ok" };
    }
    return use(w.chosen, "");
  }
  if (p === "tas") {
    if (t.pc === 0) { w.offers[i] = mine(i); t.pc = 1; return { w, text: `${who} offered ${replica(mine(i))}`, kind: "ok" }; }
    if (t.pc === 1) {
      const won = !w.flag;
      w.flag = true;
      t.pc = won ? 3 : 2;
      return { w, text: won ? `${who} was first at the flag` : `${who} lost, but the flag does not say to whom`, kind: won ? "win" : "fail" };
    }
    if (t.pc === 3) return use(mine(i), ", its own");
    return use(w.offers.find((o, j) => j !== i && o > 0)!, ", the first other offer it found");
  }
  if (p === "cas") {
    if (t.pc === 0) {
      const won = w.chosen === 0;
      if (won) w.chosen = mine(i);
      t.pc = 1;
      return { w, text: won ? `${who}'s CAS won: chosen is ${replica(w.chosen)}` : `${who}'s CAS failed: ${replica(w.chosen)} is already there`, kind: won ? "win" : "fail" };
    }
    return use(w.chosen, "");
  }
  if (t.pc === 0) {
    t.seen = w.used;
    if (t.seen >= CAP) { t.pc = DONE; t.result = 0; return { w, text: `${who} read ${t.seen}: full, gives up`, kind: "ok" }; }
    t.pc = 1;
    return { w, text: `${who} read ${t.seen}`, kind: "ok" };
  }
  if (w.used === t.seen) {
    w.used++;
    t.pc = DONE;
    t.result = 1;
    return { w, text: `${who}'s CAS ${t.seen} → ${w.used} won a slot`, kind: "win" };
  }
  t.pc = 0;
  return { w, text: `${who}'s CAS failed: it expected ${t.seen} and found ${w.used}`, kind: "fail" };
}

/** Did a finished run break its promise? */
export function broken(p: Prog, w: World): boolean {
  if (p === "loop") return w.used > CAP || w.used !== USED_AT_START + w.th.filter((t) => t.result === 1).length;
  return new Set(w.th.map((t) => t.result)).size > 1;
}

/* ---------------- every order ---------------- */

export interface Tally { total: number; bad: number; /** one failing schedule, as thread numbers */ example: number[] | null }
const cache = new Map<string, Tally>();

/** Count every schedule from the start, and those that end broken. */
export function everyOrder(p: Prog, n: Size): Tally {
  const id = `${p}${n}`;
  const hit = cache.get(id);
  if (hit) return hit;
  const memo = new Map<string, Tally>();
  const go = (w: World): Tally => {
    if (over(w)) return broken(p, w) ? { total: 1, bad: 1, example: [] } : { total: 1, bad: 0, example: null };
    const k = JSON.stringify(w);
    const known = memo.get(k);
    if (known) return known;
    const out: Tally = { total: 0, bad: 0, example: null };
    w.th.forEach((t, i) => {
      if (t.pc === DONE) return;
      const r = go(advance(p, w, i).w);
      out.total += r.total;
      out.bad += r.bad;
      if (r.example && (!out.example || r.example.length + 1 < out.example.length)) out.example = [i, ...r.example];
    });
    memo.set(k, out);
    return out;
  };
  const res = go(world(n));
  cache.set(id, res);
  return res;
}

/* ---------------- the playground ---------------- */

export type Guess = "any" | "two" | "none";
export const ANSWER: Guess = "two";
export interface TraceItem { id: number; i: number; text: string; kind: Happened["kind"] }
export interface Row { prog: Prog; n: Size; total: number; bad: number }

export interface State {
  prog: Prog;
  n: Size;
  w: World;
  trace: TraceItem[];
  seq: number;
  hand: { runs: number; bad: number; failedCas: number };
  /** disagreements the reader has seen, as `prog` + `n` */
  seen: string[];
  rows: Row[];
  guess: Guess | null;
  note: string;
}

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "prog"; prog: Prog }
  | { type: "size"; n: Size }
  | { type: "step"; i: number }
  | { type: "again" }
  | { type: "every" }
  | { type: "example" }
  | { type: "reset" };

const START: Record<Prog, string> = {
  plain: "Each thread looks whether a replica is chosen, and if not writes its own. Step the threads in any order.",
  tas: "Each thread posts its offer, then tries to be first at a flag. Losers must work out who won.",
  cas: "Each thread tries to swap its replica in, but only if nothing is chosen yet. Then it uses what is there.",
  loop: `A pool has ${CAP} slots and ${USED_AT_START} are used. Each thread reads the count and tries to swap in one more.`,
};

const fresh = (prog: Prog, n: Size) => ({ prog, n, w: world(n), trace: [] as TraceItem[], note: START[prog] });
export const init = (): State => ({ ...fresh("plain", 2), seq: 0, hand: { runs: 0, bad: 0, failedCas: 0 }, seen: [], rows: [], guess: null });

export const revealed = (s: State) => s.seen.some((k) => k === "tas3" || k === "tas4") || s.rows.some((r) => r.prog === "tas" && r.n > 2);

function verdict(p: Prog, w: World): string {
  if (p === "loop") {
    const got = w.th.filter((t) => t.result === 1).length;
    return `${got} got a slot and ${w.th.length - got} gave up. used = ${w.used}, and every slot is accounted for.`;
  }
  const parts = w.th.map((t, i) => `${LETTERS[i]} uses ${replica(t.result!)}`);
  return broken(p, w) ? `They disagree: ${parts.join(", ")}. Two databases now take writes.` : `They agree: everyone uses ${replica(w.th[0].result!)}.`;
}

function doStep(s: State, i: number): State {
  if (i >= s.n || s.w.th[i].pc === DONE) return s;
  const h = advance(s.prog, s.w, i);
  const n: State = {
    ...s, w: h.w, seq: s.seq + 1, note: h.text + ".", trace: [...s.trace, { id: s.seq + 1, i, text: h.text, kind: h.kind }],
    hand: { ...s.hand, failedCas: s.hand.failedCas + ((s.prog === "cas" || s.prog === "loop") && h.kind === "fail" ? 1 : 0) },
  };
  if (!over(h.w)) return n;
  const bad = broken(s.prog, h.w);
  const id = `${s.prog}${s.n}`;
  return {
    ...n, note: verdict(s.prog, h.w), hand: { ...n.hand, runs: n.hand.runs + 1, bad: n.hand.bad + (bad ? 1 : 0) },
    seen: bad && !n.seen.includes(id) ? [...n.seen, id] : n.seen,
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "prog": return { ...s, ...fresh(a.prog, s.n) };
    case "size": return { ...s, ...fresh(s.prog, a.n) };
    case "step": return doStep(s, a.i);
    case "again": return { ...s, ...fresh(s.prog, s.n) };
    case "every": {
      if (s.rows.some((r) => r.prog === s.prog && r.n === s.n)) return s;
      const { total, bad } = everyOrder(s.prog, s.n);
      return { ...s, rows: [...s.rows, { prog: s.prog, n: s.n, total, bad }] };
    }
    case "example": {
      const { example } = everyOrder(s.prog, s.n);
      if (!example) return s;
      const n = example.reduce(doStep, { ...s, ...fresh(s.prog, s.n) });
      return { ...n, hand: s.hand };
    }
    case "reset": return init();
  }
}
