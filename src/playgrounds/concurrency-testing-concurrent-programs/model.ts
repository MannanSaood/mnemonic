// Find the order: two requests redeem the same voucher, and a test should notice when both succeed.
//
// Purpose. After this, the reader can answer: "Our concurrency test has been green for a year. What
// has it shown?" It has shown something about the orders that it ran. A test needs two things to
// catch the bug: an order in which it happens, and a check that notices. Repeating a test mostly
// repeats the same two orders, so the test has to choose the order itself.
//
// Each request takes 5 steps, so there are C(10, 5) = 252 orders. Three ways to run the test:
// - plain: threads as the machine runs them. One is hardly ever interrupted within its 5 short
//   steps (1 chance in 10,000 per step here), so nearly every run is "all of A, then all of B".
// - pauses: a random thread goes next at every step, as with random waits in the code.
// - every: a controlled scheduler tries each order once, those with the fewest interruptions first.
//
// Plain state + a pure step function, so it can be tested without a browser.

export const STEPS = 5;
export const BATCH = 100;
export const INTERRUPT = 1 / 10_000;
export type Tid = "A" | "B";
export type Code = "bug" | "fixed";
export type Runner = "plain" | "pauses" | "every";
export type Check = "used" | "once";
export type Guess = "2" | "50" | "100";
export const ANSWER: Guess = "2";
export const RUNNERS: Runner[] = ["plain", "pauses", "every"];

/** How often a thread is interrupted before it has finished. */
export function interruptions(order: string): number {
  const left: Record<Tid, number> = { A: STEPS, B: STEPS };
  let n = 0;
  for (let i = 0; i < order.length; i++) {
    const t = order[i] as Tid;
    left[t]--;
    if (i + 1 < order.length && order[i + 1] !== t && left[t] > 0) n++;
  }
  return n;
}

function build(): string[] {
  const out: string[] = [];
  const go = (s: string, a: number, b: number) => {
    if (a + b === 0) return void out.push(s);
    if (a) go(s + "A", a - 1, b);
    if (b) go(s + "B", a, b - 1);
  };
  go("", STEPS, STEPS);
  return out.map((o, i) => ({ o, i, n: interruptions(o) })).sort((x, y) => x.n - y.n || x.i - y.i).map((x) => x.o);
}
/** All 252 orders, those with the fewest interruptions first. */
export const ORDERS = build();
const INDEX = new Map(ORDERS.map((o, i) => [o, i]));

export interface Line { who: Tid; text: string; key: boolean }
export interface Outcome { lines: Line[]; accepted: number; used: boolean }

/** Plays one order through the real steps of the two requests. */
export function play(order: string, code: Code): Outcome {
  let used = false;
  const pc = { A: 0, B: 0 }, ok = { A: false, B: false };
  const lines: Line[] = [];
  for (const who of order as Iterable<Tid>) {
    const at = pc[who]++;
    let text = "", key = false;
    if (at === 0) text = "reads the request";
    else if (at === 1) {
      key = true;
      ok[who] = !used;
      if (code === "bug") text = `asks: used? ${used ? "Yes" : "No"}`;
      else { text = used ? "marks it used: not the first" : "marks it used: the first"; used = true; }
    } else if (at === 2) text = "writes a log line";
    else if (at === 3) {
      if (code === "fixed") text = "counts the request";
      else if (ok[who]) { text = "marks it used"; key = true; used = true; }
      else text = "has nothing to mark";
    } else text = `answers: ${ok[who] ? "accepted" : "refused"}`;
    lines.push({ who, text, key });
  }
  return { lines, accepted: Number(ok.A) + Number(ok.B), used };
}
export const isBad = (order: string, code: Code) => play(order, code).accepted !== 1;
/** Does the test's check pass on this outcome? */
export const passes = (o: Outcome, check: Check) => (check === "used" ? o.used : o.accepted === 1);

export function rng(seed: number): [number, number] {
  let t = (seed + 0x6d2b79f5) | 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

/** One run's order under the plain or the random-pause scheduler. */
export function pick(runner: "plain" | "pauses", seed: number): [string, number] {
  const left: Record<Tid, number> = { A: STEPS, B: STEPS };
  let u: number, cur: Tid, order = "";
  [u, seed] = rng(seed);
  cur = u < 0.5 ? "A" : "B";
  while (order.length < 2 * STEPS) {
    order += cur;
    left[cur]--;
    const other: Tid = cur === "A" ? "B" : "A";
    [u, seed] = rng(seed);
    if (left[cur] === 0 || (left[other] > 0 && u < (runner === "plain" ? INTERRUPT : 0.5))) cur = other;
  }
  return [order, seed];
}

export interface Setup { code: Code; runner: Runner; check: Check }
export interface Session extends Setup { runs: number; seen: number[]; doubled: number; failedAt: number | null; last: number | null }
export interface State extends Session { seed: number; guess: Guess | null; past: Session[] }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "set"; set: Partial<Setup> }
  | { type: "run" }
  | { type: "reset" };

const fresh = (s: Setup): Session => ({ code: s.code, runner: s.runner, check: s.check, runs: 0, seen: [], doubled: 0, failedAt: null, last: null });
export const init = (): State => ({ ...fresh({ code: "bug", runner: "plain", check: "used" }), seed: 7, guess: null, past: [] });
export const allTried = (s: Session) => s.runner === "every" && s.seen.length === ORDERS.length;
export const canRun = (s: Session) => s.failedAt === null && !allTried(s);
export const revealed = (s: State) => sessions(s).some((x) => x.runner === "plain" && x.runs >= BATCH);
const same = (a: Setup, b: Setup) => a.code === b.code && a.runner === b.runner && a.check === b.check;
export function sessions(s: State): Session[] {
  const { seed: _s, guess: _g, past, ...now } = s;
  return now.runs ? [...past.filter((p) => !same(p, now)), now] : past;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "set": {
      const next = { code: s.code, runner: s.runner, check: s.check, ...a.set };
      return same(next, s) ? s : { ...s, past: sessions(s).slice(-7), ...fresh(next) };
    }
    case "run": {
      if (!canRun(s)) return s;
      let { runs, doubled, failedAt, last, seed } = s;
      const seen = new Set(s.seen);
      for (let i = 0; i < BATCH && failedAt === null; i++) {
        let idx: number;
        if (s.runner === "every") {
          if (seen.size === ORDERS.length) break;
          idx = seen.size;
        } else {
          const [order, next] = pick(s.runner, seed);
          seed = next;
          idx = INDEX.get(order)!;
        }
        runs++;
        seen.add(idx);
        last = idx;
        const o = play(ORDERS[idx], s.code);
        if (o.accepted !== 1) doubled++;
        if (!passes(o, s.check)) failedAt = runs;
      }
      return { ...s, runs, doubled, failedAt, last, seed, seen: [...seen] };
    }
  }
}

export function verdict(s: Session): { good: boolean; text: string } | null {
  if (!s.runs) return null;
  const n = s.seen.length, orders = `${n} of the ${ORDERS.length} orders`;
  if (s.failedAt !== null) return { good: true, text: `The test failed at run ${s.failedAt}. Both requests were accepted, and the check noticed. The order below brings the bug back every time.` };
  if (s.doubled) return { good: false, text: `Green, and wrong. In ${s.doubled} of ${s.runs} runs both requests were accepted. The voucher does end up marked as used, and that is all this check looks at.` };
  if (allTried(s)) return { good: true, text: `Green, and this time it means something. All ${ORDERS.length} orders ran, and none broke the rule${s.check === "used" ? " that this check looks at" : ""}.` };
  if (s.runner === "every") return { good: true, text: `Green so far, after ${orders}. Run on until all are done.` };
  return { good: false, text: `Green after ${s.runs} runs, which covered ${orders}. ${s.runner === "plain" ? "Nearly every run was one request from start to end, and then the other." : "It can go on like this, and it never tells you that it has seen them all."}` };
}
