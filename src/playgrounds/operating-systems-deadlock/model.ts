// Purpose: after this, the reader can answer "Which four things must be true for a service to
// freeze for good, what does it cost to take one of them away, and how do I get out once it froze?"
// Insight: a deadlock needs all four conditions at once. A bigger pool removes none of them, it only
// moves the number that freezes the service. Taking any single condition away ends it, at a price
// you can read off. A frozen service recovers when one request gives its connection back.
//
// A refund holds a database connection for its transaction (20 ms), and then needs a second one to
// write the audit entry (10 ms). Then it commits and gives both back. Connections go to whoever
// asked first.

export type Design = "asis" | "five" | "both" | "limit" | "own";
export const DESIGNS: Design[] = ["asis", "five", "both", "limit", "own"];
export const POOL = 4;
export const WORK = 20;
export const AUDIT = 10;
/** the requests of a burst arrive this far apart */
export const GAP = 3;
/** longest wait for a connection in the "limit" design */
export const LIMIT = 100;
/** when somebody looks at the frozen service and cancels one request. A second look comes as much later */
export const CANCEL_AT = 1000;
export const BURSTS = [2, 3, 4, 5, 6] as const;
export type Burst = (typeof BURSTS)[number];

export type Kind = "wait1" | "work" | "wait2" | "audit";
export type Fate = "done" | "error" | "cancelled" | "stuck";
export interface Bar { kind: Kind; from: number; to: number }
export interface Req { id: number; bars: Bar[]; fate: Fate; end: number; held: number }
export interface Outcome {
  reqs: Req[];
  done: number;
  errors: number;
  stuck: number;
  /** when the last request ended, or null if some never do */
  last: number | null;
  /** when the last thing happened before everything stood still */
  frozenAt: number | null;
  connections: number;
}

export const connectionsOf = (d: Design) => (d === "five" || d === "own" ? POOL + 1 : POOL);

/** The condition a design takes away. The bigger pool takes away none. */
export type Condition = "exclusive" | "hold" | "nopreempt" | "circle";
export const removes = (d: Design): Condition | null =>
  d === "both" ? "hold" : d === "limit" ? "nopreempt" : d === "own" ? "circle" : null;

/** Smallest burst that freezes the design, or null. One pool of P freezes when P requests hold one each. */
export const freezesAt = (d: Design): number | null => (d === "asis" ? POOL : d === "five" ? POOL + 1 : null);

interface Wait { id: number; pool: "main" | "audit"; n: number; since: number }

/** Play one burst. `cancels` are the requests that somebody cancels, one each time everything stands still. */
export function simulate(design: Design, burst: number, cancels: number[] = []): Outcome {
  const free = { main: design === "five" ? POOL + 1 : POOL, audit: design === "own" ? 1 : 0 };
  const reqs: Req[] = Array.from({ length: burst }, (_, id) => ({ id, bars: [], fate: "stuck", end: 0, held: 0 }));
  const heldAudit = reqs.map(() => 0);
  const waits: Wait[] = [];
  const events: { t: number; seq: number; run: () => void }[] = [];
  let now = 0, seq = 0;
  const at = (t: number, run: () => void) => events.push({ t, seq: seq++, run });
  const second: Wait["pool"] = design === "own" ? "audit" : "main";

  const release = (r: Req) => {
    free.main += r.held - heldAudit[r.id];
    free.audit += heldAudit[r.id];
    r.held = 0;
    heldAudit[r.id] = 0;
  };
  const finish = (r: Req, fate: Fate) => {
    release(r);
    r.fate = fate;
    r.end = now;
    serve();
  };
  const start = (w: Wait) => {
    const r = reqs[w.id];
    free[w.pool] -= w.n;
    r.held += w.n;
    if (w.pool === "audit") heldAudit[w.id] += w.n;
    const first = r.bars.length === 0;
    if (now > w.since) r.bars.push({ kind: first ? "wait1" : "wait2", from: w.since, to: now });
    if (first) {
      r.bars.push({ kind: "work", from: now, to: now + WORK });
      at(now + WORK, () => {
        if (design === "both") audit(r);
        else ask({ id: r.id, pool: second, n: 1, since: now });
      });
    } else audit(r);
  };
  const audit = (r: Req) => {
    r.bars.push({ kind: "audit", from: now, to: now + AUDIT });
    at(now + AUDIT, () => finish(r, "done"));
  };
  /** First come, first served, in each pool. */
  const serve = () => {
    for (const pool of ["main", "audit"] as const) {
      for (;;) {
        const i = waits.findIndex((w) => w.pool === pool);
        if (i < 0 || waits[i].n > free[pool]) break;
        start(waits.splice(i, 1)[0]);
      }
    }
  };
  const giveUp = (w: Wait, fate: Fate) => {
    waits.splice(waits.indexOf(w), 1);
    const r = reqs[w.id];
    r.bars.push({ kind: r.bars.length ? "wait2" : "wait1", from: w.since, to: now });
    finish(r, fate);
  };
  const ask = (w: Wait) => {
    waits.push(w);
    if (design === "limit") at(now + LIMIT, () => { if (waits.includes(w)) giveUp(w, "error"); });
    serve();
  };
  const drain = () => {
    while (events.length) {
      events.sort((a, b) => a.t - b.t || a.seq - b.seq);
      const e = events.shift()!;
      now = e.t;
      e.run();
    }
  };

  for (const r of reqs) at(r.id * GAP, () => ask({ id: r.id, pool: "main", n: design === "both" ? 2 : 1, since: now }));
  drain();
  cancels.forEach((id, k) => {
    const victim = waits.find((w) => w.id === id);
    if (!victim) return;
    now = CANCEL_AT * (k + 1);
    giveUp(victim, "cancelled");
    drain();
  });
  const frozenAt = waits.length ? now : null;
  for (const w of waits) reqs[w.id].bars.push({ kind: reqs[w.id].bars.length ? "wait2" : "wait1", from: w.since, to: Infinity });
  const count = (f: Fate) => reqs.filter((r) => r.fate === f).length;
  const stuck = count("stuck");
  return {
    reqs, done: count("done"), errors: count("error") + count("cancelled"), stuck, frozenAt,
    last: stuck ? null : Math.max(...reqs.map((r) => r.end)), connections: connectionsOf(design),
  };
}

export type Guess = "2" | "4" | "8";
export interface Try { design: Design; burst: Burst }
export interface State {
  design: Design;
  burst: Burst;
  cancels: number[];
  guess: Guess | null;
  tried: Try[];
  /** the reader has seen the service freeze */
  froze: Try | null;
  /** the reader has freed a frozen service: which burst, how many it cancelled, how many finished */
  freed: { burst: Burst; cancelled: number; done: number } | null;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "design"; design: Design }
  | { type: "burst"; burst: Burst }
  | { type: "cancel"; id: number }
  | { type: "reset" };

export const init = (): State => ({
  design: "asis", burst: 3, cancels: [], guess: null, tried: [{ design: "asis", burst: 3 }], froze: null, freed: null,
});

function note(s: State): State {
  const now: Try = { design: s.design, burst: s.burst };
  const tried = [...s.tried.filter((t) => t.design !== now.design || t.burst !== now.burst), now];
  return { ...s, tried, froze: simulate(s.design, s.burst).stuck ? now : s.froze };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "design": return note({ ...s, design: a.design, cancels: [] });
    case "burst": return note({ ...s, burst: a.burst, cancels: [] });
    case "cancel": {
      if (!simulate(s.design, s.burst, s.cancels).reqs.some((r) => r.id === a.id && r.fate === "stuck")) return s;
      const cancels = [...s.cancels, a.id];
      const o = simulate(s.design, s.burst, cancels);
      return { ...s, cancels, freed: o.stuck ? s.freed : { burst: s.burst, cancelled: o.errors, done: o.done } };
    }
    case "reset": return init();
  }
}
