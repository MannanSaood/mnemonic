// Three workers go through rounds and wait for each other after each one. The reader decides who moves
// next, with a barrier that only counts and with one that also numbers its rounds.
//
// Purpose. After this, the reader can answer: "Why is a counter not enough for a barrier that is used again?"
// Because a fast worker can arrive for the next round before a slow one has left the last, and the count then
// says something about the wrong round.

export const WORKERS = ["A", "B", "C"] as const;
export const N = WORKERS.length;
/** Rounds in a run of the whole job. */
export const ROUNDS = 30;
export type Kind = "count" | "round";
export type At = "work" | "asleep" | "woken";
export interface Worker { at: At; /** rounds finished */ done: number; /** number of the round it waits for */ waitsFor: number }
export interface Sim { kind: Kind; count: number; round: number; workers: Worker[] }

export const start = (kind: Kind): Sim => ({ kind, count: 0, round: 1, workers: WORKERS.map(() => ({ at: "work", done: 0, waitsFor: 0 })) });
export const canMove = (s: Sim, i: number) => s.workers[i].at !== "asleep" && s.workers[i].done < ROUNDS;
/** Everybody sleeps, or has left for good, and somebody still waits. */
export const stuck = (s: Sim) => s.workers.some((w) => w.at === "asleep") && s.workers.every((w) => w.at === "asleep" || w.done >= ROUNDS);

export function move(s: Sim, i: number): { sim: Sim; text: string } {
  const w = s.workers[i], me = WORKERS[i];
  const put = (sim: Sim, change: Partial<Worker>): Sim => ({ ...sim, workers: sim.workers.map((x, j) => (j === i ? { ...x, ...change } : x)) });
  if (!canMove(s, i)) return { sim: s, text: "" };
  if (w.at === "work") {
    const count = s.count + 1;
    if (count < N) return { sim: put({ ...s, count }, { at: "asleep", waitsFor: s.round }), text: `${me} arrives as number ${count} and goes to sleep.` };
    const woken = { ...s, count: 0, round: s.round + 1, workers: s.workers.map((x): Worker => (x.at === "asleep" ? { ...x, at: "woken" } : x)) };
    return { sim: put(woken, { done: w.done + 1 }), text: `${me} arrives last. It sets the count to 0, wakes the others and goes on.` };
  }
  const open = s.kind === "count" ? s.count === 0 : s.round !== w.waitsFor;
  if (open) return { sim: put(s, { at: "work", done: w.done + 1 }), text: s.kind === "count" ? `${me} looks, sees 0 and goes on.` : `${me} looks. It waited for round ${w.waitsFor} and it is round ${s.round} now, so it goes on.` };
  return { sim: put(s, { at: "asleep" }), text: `${me} looks, sees ${s.count} and goes back to sleep. That ${s.count} belongs to the next round.` };
}

/** Runs the whole job with workers that move in random order. Returns whether it got stuck, and after how many rounds. */
export function runJob(kind: Kind, seed: number): { hung: boolean; rounds: number } {
  let s = start(kind), x = (seed * 48271 + 11) % 2147483647;
  while (!stuck(s)) {
    const able = WORKERS.map((_, i) => i).filter((i) => canMove(s, i));
    if (!able.length) return { hung: false, rounds: ROUNDS };
    x = (x * 48271) % 2147483647;
    // A worker that was just woken usually looks at once. One time in 200 something faster gets in between.
    const woken = able.filter((i) => s.workers[i].at === "woken");
    const from = woken.length && x % 1000 >= 5 ? woken : able;
    s = move(s, from[Math.floor(x / 1000) % from.length]).sim;
  }
  return { hung: true, rounds: Math.min(...s.workers.map((w) => w.done)) };
}
const batches = new Map<Kind, { hung: number; first: number }>();
export const JOBS = 1000;
export function runMany(kind: Kind) {
  let r = batches.get(kind);
  if (!r) {
    const all = Array.from({ length: JOBS }, (_, i) => runJob(kind, i + 1));
    batches.set(kind, (r = { hung: all.filter((j) => j.hung).length, first: all.findIndex((j) => j.hung) + 1 }));
  }
  return r;
}

export type Guess = "go" | "sleep";
export const ANSWER: Guess = "sleep";
export interface Entry { id: number; ok: boolean; text: string }
export interface State { sim: Sim; log: Entry[]; guess: Guess | null; hungBy: string | null; many: Kind[]; moves: string }
export type Action = { type: "guess"; guess: Guess } | { type: "kind"; kind: Kind } | { type: "move"; i: number } | { type: "again" } | { type: "many" } | { type: "reset" };
export const init = (): State => ({ sim: start("count"), log: [], guess: null, hungBy: null, many: [], moves: "" });
export const revealed = (s: State) => s.hungBy !== null;
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "kind": return { ...s, sim: start(a.kind), log: [], moves: "" };
    case "again": return { ...s, sim: start(s.sim.kind), log: [], moves: "" };
    case "move": {
      if (!canMove(s.sim, a.i)) return s;
      const { sim, text } = move(s.sim, a.i), moves = s.moves + WORKERS[a.i], id = moves.length;
      const back = sim.workers[a.i].at === "asleep" && s.sim.workers[a.i].at === "woken";
      const log = [{ id, ok: !back, text }, ...s.log];
      if (stuck(sim)) log.unshift({ id: id + 1000, ok: false, text: "Everybody sleeps. Nobody is left to arrive, so nobody will ever wake them." });
      return { ...s, sim, moves, log: log.slice(0, 7), hungBy: s.hungBy ?? (stuck(sim) ? moves : null) };
    }
    case "many": return s.many.includes(s.sim.kind) ? s : { ...s, many: [...s.many, s.sim.kind] };
    case "reset": return init();
  }
}
