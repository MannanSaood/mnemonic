// Purpose: after this, the reader can answer: "Our ledger is spread over two regions. How can a
// report show a payout and not the deposit before it, and what does it cost to rule that out?"
// Core insight: machines need one order for their transactions. Clocks give one for free and
// sometimes a wrong one. Waiting out the clocks' error, asking one counter, or agreeing on the order
// first all make it right, and each costs time in a different place.
//
// 1,000 pairs: a deposit in one region, and a payout in the other that starts 1 ms after the deposit
// is confirmed. Clock errors come from a fixed random seed. Pure functions, tested without a browser.

export type Method = "clock" | "wait" | "counter" | "order";
export const METHODS: Method[] = ["clock", "wait", "counter", "order"];
export const METHOD_LABEL: Record<Method, string> = { clock: "Clock, no wait", wait: "Clock and wait", counter: "Ask one counter", order: "Agree on the order first" };
export const METHOD_LIKE: Record<Method, string> = { clock: "nobody's plan, and a common accident", wait: "as Spanner does", counter: "as Percolator does", order: "as Calvin does" };
export const ERRORS = [1, 7, 50]; // ms a clock may be wrong, either way
export const DISTANCES = [2, 90]; // ms for a round trip between the regions
export const SAVE = 5; // ms until a majority of the replicas nearby has saved a commit
export const BATCH = 10; // ms: how long requests are collected before their order is agreed
export const GAP = 1; // ms between the first answer and the second transaction
export const PAIRS = 1000;

export interface Tx { start: number; stamp: number; done: number }
export interface Pair { first: Tx; second: Tx; wrong: boolean }

function dice(seed: number) {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** One transaction that starts at `start`, on a machine whose clock is `off` ms ahead of true time. */
export function commit(method: Method, start: number, off: number, error: number, distance: number, inBatch = BATCH / 2): Tx {
  switch (method) {
    case "clock": return { start, stamp: start + off, done: start + SAVE };
    case "wait": {
      // Take the latest time it could be. Answer when even the earliest possible time is past it.
      const stamp = start + off + error;
      return { start, stamp, done: Math.max(start + SAVE, stamp - off + error) };
    }
    // One number to read by, one to commit with. The counter only ever goes up.
    case "counter": return { start, stamp: start + distance * 1.5, done: start + 2 * distance + SAVE };
    // Wait for the batch to close, then both regions agree on it. Running it needs no more talking.
    case "order": return { start, stamp: start + inBatch, done: start + inBatch + Math.max(SAVE, distance) };
  }
}
export function pair(method: Method, off1: number, off2: number, error: number, distance: number, b1?: number, b2?: number): Pair {
  const first = commit(method, 0, off1, error, distance, b1);
  const second = commit(method, first.done + GAP, off2, error, distance, b2);
  return { first, second, wrong: second.stamp <= first.stamp };
}
export interface Result { wrong: number; latency: number; worst: Pair }
export function simulate(method: Method, error: number, distance: number): Result {
  const roll = dice(11);
  let wrong = 0, latency = 0;
  for (let i = 0; i < PAIRS; i++) {
    const p = pair(method, (roll() * 2 - 1) * error, (roll() * 2 - 1) * error, error, distance, roll() * BATCH, roll() * BATCH);
    if (p.wrong) wrong++;
    latency += p.first.done - p.first.start;
  }
  // The pair to draw: the first clock as far ahead as allowed, the second as far behind.
  return { wrong, latency: latency / PAIRS, worst: pair(method, error, -error, error, distance) };
}

/* ---------------- state ---------------- */

export interface State { method: Method; error: number; distance: number; seen: string[]; predict: string | null; revealed: boolean }
export type Action = { type: "method"; method: Method } | { type: "error"; error: number } | { type: "distance"; distance: number } | { type: "run" } | { type: "predict"; value: string } | { type: "reset" };
export const PREDICT_ANSWER = "yes";
export const init = (): State => ({ method: "clock", error: 7, distance: 90, seen: [], predict: null, revealed: false });
const note = (s: State): State => ({ ...s, revealed: true, seen: [...new Set([...s.seen, `${s.method}:${s.error}:${s.distance}`])] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "run": return note(s);
    case "method": return s.revealed ? note({ ...s, method: a.method }) : { ...s, method: a.method };
    case "error": return s.revealed ? note({ ...s, error: a.error }) : { ...s, error: a.error };
    case "distance": return s.revealed ? note({ ...s, distance: a.distance }) : { ...s, distance: a.distance };
  }
}
export const CHALLENGES = [
  { id: "right", text: "Get no wrong pair with clocks that are off by up to 7 ms, in under 20 ms." },
  { id: "bad", text: "Make waiting cost 100 ms." },
  { id: "counter", text: "Find a setup where asking the counter beats waiting." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]) {
  return s.seen.some((key) => {
    const [m, e, d] = key.split(":"), error = Number(e), distance = Number(d), r = simulate(m as Method, error, distance);
    if (id === "right") return error === 7 && r.wrong === 0 && r.latency < 20;
    if (id === "bad") return m === "wait" && r.latency >= 100;
    return m === "counter" && r.latency < simulate("wait", error, distance).latency;
  });
}
