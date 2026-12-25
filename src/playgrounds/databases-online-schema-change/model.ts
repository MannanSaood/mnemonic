// A schema change on a busy table: who waits, and for what?
//
// After this, the reader can answer: why can an ALTER TABLE of ten milliseconds stop a site for
// half a minute, and what prevents it? (The ALTER needs the table alone, so it waits for a running
// report. New requests line up behind the waiting ALTER. A short lock timeout with retries limits
// the wait for the lock. It does nothing about a change that HOLDS the lock for long, so the slow
// part has to move out of the locked step: expand, backfill in batches, contract.)
//
// Time is in seconds. RATE requests per second need the table. A report started before the run and
// ends at `report`. The migration starts at START. A request that arrives while the ALTER waits
// or works joins a line and goes on when the ALTER ends or gives up. The pool has POOL
// connections, and a request that finds them all waiting gets an error.
//   add:    one ALTER that adds an empty column. It works for no visible time.
//   single: one transaction that adds the column, fills FILL seconds of rows and sets NOT NULL.
//   split:  add, then fill in batches (row locks only, for FILL seconds), then the final ALTER.
// With a timeout, an attempt gives up after TIMEOUT seconds and the next starts PAUSE later.
// Row locks of the batches and the short work of the ALTERs are taken as zero. Validating the
// constraint between fill and final step does not block requests and is left out.

export const RATE = 10, POOL = 100, START = 2, FILL = 30, TIMEOUT = 1, PAUSE = 4, END = 80, MAX_REPORT = 40;
export type Plan = "add" | "single" | "split";
export type Guess = "ms" | "report" | "none";
export interface Span { from: number; to: number; kind: "wait" | "hold" | "fill"; ok: boolean }
export interface Outcome {
  plan: Plan; timeout: boolean; report: number;
  /** What the migration did, in order. */
  spans: Span[];
  /** Attempts to get the lock that gave up. */
  gaveUp: number;
  done: number;
  delayed: number;
  errors: number;
  worst: number;
  /** The longest the line gets within each second, up to the pool size. */
  line: number[];
}
export interface State {
  plan: Plan; timeout: boolean; report: number;
  guess: Guess | null; revealed: boolean;
  last: Outcome | null;
  runs: Outcome[];
}

export function simulate(plan: Plan, timeout: boolean, report: number): Outcome {
  const spans: Span[] = [];
  let gaveUp = 0;
  /** Takes the lock and works for `hold` seconds. Returns when it is finished. */
  const alter = (from: number, hold: number): number => {
    let t = from;
    while (timeout && report > t + TIMEOUT) {
      spans.push({ from: t, to: t + TIMEOUT, kind: "wait", ok: false });
      gaveUp++;
      t += TIMEOUT + PAUSE;
    }
    const got = Math.max(t, report);
    if (got > t) spans.push({ from: t, to: got, kind: "wait", ok: true });
    spans.push({ from: got, to: got + hold, kind: "hold", ok: true });
    return got + hold;
  };
  let done: number;
  if (plan === "split") {
    const added = alter(START, 0);
    spans.push({ from: added, to: added + FILL, kind: "fill", ok: true });
    done = alter(added + FILL, 0);
  } else done = alter(START, plan === "single" ? FILL : 0);

  // Requests are stopped while the ALTER waits or holds. Touching spans make one long stop.
  const stops: { from: number; to: number }[] = [];
  for (const s of spans) {
    if (s.kind === "fill" || s.to === s.from) continue;
    const prev = stops[stops.length - 1];
    if (prev && prev.to === s.from) prev.to = s.to; else stops.push({ from: s.from, to: s.to });
  }
  let delayed = 0, errors = 0, worst = 0;
  const line = Array(END).fill(0);
  for (const stop of stops) {
    let waiting = 0;
    for (let i = Math.ceil(stop.from * RATE); i < stop.to * RATE; i++) {
      const at = i / RATE;
      if (waiting >= POOL) { errors++; continue; }
      waiting++;
      delayed++;
      worst = Math.max(worst, stop.to - at);
      for (let sec = Math.floor(at); sec < stop.to && sec < END; sec++) line[sec]++;
    }
  }
  return { plan, timeout, report, spans, gaveUp, done, delayed, errors, worst: Math.round(worst * 10) / 10, line };
}

export const init = (): State => ({ plan: "add", timeout: false, report: 30, guess: null, revealed: false, last: null, runs: [] });

export type Action =
  | { type: "guess"; guess: Guess } | { type: "plan"; plan: Plan } | { type: "timeout"; on: boolean }
  | { type: "report"; seconds: number } | { type: "run" } | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "plan": return { ...s, plan: a.plan, last: null };
    case "timeout": return { ...s, timeout: a.on, last: null };
    case "report": return { ...s, report: Math.min(MAX_REPORT, Math.max(0, Math.round(a.seconds) || 0)), last: null };
    case "run": {
      const last = simulate(s.plan, s.timeout, s.report);
      return { ...s, last, runs: [...s.runs, last].slice(-5), revealed: s.revealed || (last.plan === "add" && !last.timeout && last.errors + last.delayed > 0) };
    }
    case "reset": return init();
  }
}

export const NAME: Record<Plan, string> = { add: "Add an empty column", single: "Add and fill in one go", split: "Add, fill in batches, finish" };

/** One line about why this run went as it did. */
export function why(o: Outcome): string {
  if (o.plan === "single") {
    return o.timeout
      ? `The timeout kept the wait short. Then the change held the lock for ${FILL} seconds while it filled the rows, and no timeout ends that.`
      : `The change waited for the report${o.report > START ? "" : ", which was already done,"} and then kept the lock for ${FILL} seconds more.`;
  }
  if (o.worst === 0) return "The lock was free at once, so nobody noticed. The same change behind a long report looks quite different.";
  if (!o.timeout) return `The change itself takes no time. It waited ${o.report - START} seconds for the report, and every request lined up behind it.`;
  return o.gaveUp
    ? `The change gave up ${o.gaveUp === 1 ? "once" : `${o.gaveUp} times`}, and the line behind it emptied at once. It got the lock when the report was done.`
    : "The report ended before the timeout, so the first attempt got the lock.";
}

export function summary(s: State): string | null {
  const o = s.last ?? s.runs[s.runs.length - 1];
  if (!s.revealed || !o) return null;
  const worst = [...s.runs].sort((a, b) => b.errors - a.errors || b.worst - a.worst)[0];
  const text = (r: Outcome) => `${r.delayed} requests waited, up to ${r.worst} s, and ${r.errors} failed`;
  const first = `Your last run, "${NAME[o.plan]}" ${o.timeout ? "with" : "without"} a lock timeout: ${text(o)}.`;
  return worst.errors === o.errors && worst.worst === o.worst ? first : `${first} Your worst run, "${NAME[worst.plan]}" ${worst.timeout ? "with" : "without"} one: ${text(worst)}.`;
}
