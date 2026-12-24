// Pipeline playground: a backup check with a lister, a few workers and one reader. The reader of
// this page decides who closes the results channel and what happens when the pipeline's reader
// leaves early, then runs the design on a corrupt backup and on a healthy one.
//
// Purpose. After this, the reader can answer: "How does each goroutine of a pipeline end, on the
// day the reader leaves early and on the day it reads everything?" Closing tells readers that
// nothing more comes. Cancelling tells senders that nobody listens. A pipeline needs both, each
// from the side that knows.
//
// A small event simulation of unbuffered channels: plain state + pure functions, testable without
// a browser. The 16 outcomes with 3 workers were compared with real programs on go1.25.1.

export type Closer = "none" | "worker" | "reader" | "last";
export type Leave = "return" | "cancel";
export type Day = "bad" | "good";
export type Workers = 1 | 3 | 8;
export interface Design { closer: Closer; leave: Leave; workers: Workers }

export const OBJECTS = 40, BAD_AT = 3;

export type Phase = "work" | "wait";
export interface Span { from: number; to: number; phase: Phase }
export type Fate = "ended" | "stuck" | "panic" | "killed";
export interface Lane { name: string; spans: Span[]; fate: Fate; endAt: number; note: string }
export type Outcome = "clean" | "leak" | "panic" | "hang";
export interface Run { outcome: Outcome; lanes: Lane[]; stuck: number; got: number; end: number; text: string }

type Mode = "recv" | "work" | "send" | "wg" | "ended" | "panic";
interface G { name: string; kind: "lister" | "worker" | "closer" | "reader"; mode: Mode; until: number; item: number; since: number; spans: Span[]; endAt: number }

/** How long checking an object takes, in ticks. */
const took = (item: number) => 3 + ((item * 5) % 4);

export function simulate(d: Design, day: Day): Run {
  const g = (name: string, kind: G["kind"], mode: Mode): G => ({ name, kind, mode, until: 0, item: 0, since: 0, spans: [], endAt: -1 });
  const lister = g("lister", "lister", "send");
  const workers = Array.from({ length: d.workers }, (_, i) => g(`worker ${i + 1}`, "worker", "recv"));
  const closer = d.closer === "last" ? g("closer", "closer", "wg") : null;
  const reader = g("reader", "reader", "recv");
  const all = [lister, ...workers, ...(closer ? [closer] : []), reader];
  lister.item = 1;
  let jobsClosed = false, resultsClosed = false, cancelled = false, got = 0, t = 0, panic = "";

  const go = (x: G, mode: Mode) => {
    if (t > x.since) x.spans.push({ from: x.since, to: t, phase: x.mode === "work" ? "work" : "wait" });
    x.mode = mode; x.since = t;
    if (mode === "ended" || mode === "panic") x.endAt = t;
  };
  const closeResults = (x: G) => {
    if (resultsClosed) { panic = "close of closed channel"; go(x, "panic"); return false; }
    resultsClosed = true;
    return true;
  };
  const finish = (w: G) => { if (d.closer !== "worker" || closeResults(w)) go(w, "ended"); };

  const act = (x: G): boolean => {
    if (x.mode === "ended" || x.mode === "panic") return false;
    if (x.kind === "lister") {
      if (cancelled || x.item > OBJECTS) { jobsClosed = true; go(x, "ended"); return true; }
      const w = workers.filter((v) => v.mode === "recv").sort((a, b) => a.since - b.since)[0];
      if (!w) return false;
      w.item = x.item++; go(w, "work"); w.until = t + took(w.item);
      return true;
    }
    if (x.kind === "worker") {
      if (x.mode === "recv" && jobsClosed) { finish(x); return true; }
      if (x.mode === "work" && t >= x.until) { go(x, "send"); return true; }
      if (x.mode === "send") {
        if (resultsClosed) { panic = "send on closed channel"; go(x, "panic"); return true; }
        if (cancelled) { finish(x); return true; }
      }
      return false;
    }
    if (x.kind === "closer") {
      if (workers.some((w) => w.mode !== "ended")) return false;
      if (closeResults(x)) go(x, "ended");
      return true;
    }
    if (x.mode === "work") {
      if (t < x.until) return false;
      if (day === "bad" && x.item === BAD_AT) {
        go(x, "ended");
        if (d.closer === "reader") closeResults(x);
        if (d.leave === "cancel") cancelled = true;
      } else go(x, "recv");
      return true;
    }
    const w = workers.filter((v) => v.mode === "send").sort((a, b) => a.since - b.since)[0];
    if (w && !resultsClosed) {
      got++; x.item = w.item; go(w, "recv"); go(x, "work"); x.until = t + 1;
      return true;
    }
    if (resultsClosed) { go(x, "ended"); return true; }
    return false;
  };

  for (;;) {
    let moved = true;
    while (moved && !panic) {
      moved = false;
      for (const x of all) if (act(x)) { moved = true; if (panic) break; }
    }
    if (panic) break;
    const next = all.filter((x) => x.mode === "work").map((x) => x.until);
    if (!next.length) break;
    t = Math.min(...next);
  }

  const end = t;
  const stuckNote: Partial<Record<Mode, string>> = { send: "waits to send", recv: "waits to receive", wg: "waits for the workers" };
  const lanes = all.map((x): Lane => {
    if (x.endAt < 0 && end > x.since) x.spans.push({ from: x.since, to: end, phase: x.mode === "work" ? "work" : "wait" });
    const fate: Fate = x.mode === "panic" ? "panic" : x.mode === "ended" ? "ended" : panic ? "killed" : "stuck";
    const note = fate === "panic" ? `panics: ${panic}` : fate === "ended" ? "ended" : fate === "killed" ? "dies with the process" : `${stuckNote[x.mode]}, for ever`;
    return { name: x.name, spans: x.spans, fate, endAt: x.endAt, note };
  });
  const stuck = lanes.filter((l) => l.fate === "stuck").length;
  const outcome: Outcome = panic ? "panic" : reader.mode !== "ended" ? "hang" : stuck ? "leak" : "clean";
  const text = outcome === "panic" ? `The process crashes: ${panic}.`
    : outcome === "hang" ? `The reader has all ${got} results and waits for one more. Nobody closed the channel, so Verify never returns.`
    : outcome === "leak" ? `Verify returned after ${got} results. ${stuck} goroutine${stuck === 1 ? "" : "s"} stay${stuck === 1 ? "s" : ""} behind for ever.`
    : `Verify returned after ${got} results, and every goroutine ended.`;
  return { outcome, lanes, stuck, got, end, text };
}

export type Guess = "none" | "workers" | "all";
export const ANSWER: Guess = "all";
export const key = (d: Design) => `${d.closer}/${d.leave}/${d.workers}`;

export interface Tried { design: Design; bad: Outcome | null; good: Outcome | null; stuck: number }
export interface State { design: Design; day: Day | null; tried: Tried[]; guess: Guess | null }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "set"; patch: Partial<Design> }
  | { type: "run"; day: Day }
  | { type: "reset" };

export const init = (): State => ({ design: { closer: "last", leave: "return", workers: 3 }, day: null, tried: [], guess: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.tried.length ? s : { ...s, guess: a.guess };
    case "set": return { ...s, design: { ...s.design, ...a.patch }, day: null };
    case "run": {
      const r = simulate(s.design, a.day), k = key(s.design);
      const old = s.tried.find((x) => key(x.design) === k) ?? { design: s.design, bad: null, good: null, stuck: 0 };
      const row = { ...old, [a.day]: r.outcome, stuck: a.day === "bad" ? r.stuck : old.stuck };
      return { ...s, day: a.day, tried: [row, ...s.tried.filter((x) => key(x.design) !== k)].slice(0, 8) };
    }
    case "reset": return init();
  }
}

export const revealed = (s: State) => s.tried.some((x) => x.bad !== null);
export const passes = (x: Tried) => x.bad === "clean" && x.good === "clean";
