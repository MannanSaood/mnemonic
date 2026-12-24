// Autoscaling and disruption budgets: a load spike, then a node drain.
//
// After this, the reader can answer: will the autoscaler save me from a spike? (Only after a
// measurement, a decision and a pod start. The pods you already run must carry the load until
// then, and the CPU request decides when it acts and how many pods it wants.) And: what does a
// disruption budget protect? (Evictions only. A budget of zero blocks a drain for ever, and a
// crash never asks.)
//
// Real rules kept: utilisation = usage / request; desired = ceil(pods x utilisation / target);
// no action within 10% of the target; pods that are not measured yet count as 0% when scaling up;
// at most max(4, double) new pods per 15 s; scaling down uses the highest wish of the last 300 s.
// Simplified: usage is sampled every 15 s and the autoscaler looks every 15 s, 5 s later. A
// payment costs 10 ms of CPU and a pod uses one core at most, so it serves 100 payments per
// second. Payments beyond that fail at once. Every node has room.
// Pure state + step, tested in tests/kubernetes-autoscaling-and-disruption.test.ts.

export const BASE = 100, POD_RPS = 100, CORE = 1000, COST = 10;
export const TICK = 5, END = 900, SPIKE_AT = 60, SPIKE_END = 480, MAX = 20, TOLERANCE = 0.1, WINDOW = 300;

export interface Settings {
  /** CPU request per pod, in millicores */
  request: number;
  /** target utilisation in percent of the request */
  target: number;
  min: number;
  /** seconds from creation to ready */
  start: number;
  /** how many times the normal load the spike is */
  spike: number;
}
export interface Frame { t: number; load: number; ready: number; pods: number; lost: number; util: number }
export interface Run { frames: Frame[]; lost: number; total: number; peak: number; firstHelp: number | null; before: number }

export const loadAt = (t: number, s: Settings) => (t >= SPIKE_AT && t < SPIKE_END ? BASE * s.spike : BASE);
/** CPU use per ready pod, in millicores. One core is all the process can use. */
export const usage = (load: number, ready: number) => Math.min(CORE, (load * COST) / Math.max(1, ready));
const clamp = (n: number, s: Settings) => Math.min(MAX, Math.max(s.min, n));

/** The autoscaler's formula, with pods that are not measured yet counted as 0% on the way up. */
export function desired(current: number, measured: number, unmeasured: number, use: number, s: Settings): number {
  const ratio = (use / s.request) * 100 / s.target;
  const near = (r: number) => Math.abs(r - 1) <= TOLERANCE + 1e-9;
  if (ratio > 1 && unmeasured > 0) {
    const all = measured + unmeasured, r = (ratio * measured) / all;
    return near(r) || r < 1 ? current : Math.ceil(r * all - 1e-9);
  }
  return near(ratio) ? current : Math.ceil(ratio * measured - 1e-9);
}

/** Pods the autoscaler keeps at the normal load. */
export const steady = (s: Settings) => clamp(Math.ceil((BASE * COST * 100) / (s.request * s.target) - 1e-9), s);
/** The utilisation of a pod that is working flat out. Below the target, the autoscaler never adds a pod. */
export const ceiling = (s: Settings) => Math.round((CORE / s.request) * 100);

export function simulate(s: Settings): Run {
  const before = steady(s);
  let readyAt = Array.from({ length: before }, () => -1000);
  const wishes: { t: number; n: number }[] = [];
  const recent: number[] = [];
  let sample: { from: number; use: number } | null = null;
  const run: Run = { frames: [], lost: 0, total: 0, peak: before, firstHelp: null, before };
  for (let t = 0; t <= END; t += TICK) {
    if (t > 0 && t % 15 === 0 && sample) {
      const from = sample.from;
      const measured = readyAt.filter((r) => r <= from).length;
      const n = clamp(desired(readyAt.length, measured, readyAt.length - measured, sample.use, s), s);
      wishes.push({ t, n });
      const now = readyAt.length;
      let goal = Math.min(n, now + Math.max(4, now));
      if (n < now) goal = Math.min(now, Math.max(...wishes.filter((w) => w.t > t - WINDOW).map((w) => w.n), t < WINDOW ? before : 0));
      if (goal > now) readyAt = [...readyAt, ...Array.from({ length: goal - now }, () => t + s.start)];
      if (goal < now) readyAt = readyAt.slice(0, goal);
    }
    const load = loadAt(t, s), ready = readyAt.filter((r) => r <= t).length;
    const use = usage(load, ready), lost = Math.max(0, load - ready * POD_RPS);
    recent.push(use);
    if (t % 15 === 10) sample = { from: t - 10, use: recent.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, recent.length) };
    if (run.firstHelp === null && t >= SPIKE_AT && ready > before) run.firstHelp = t - SPIKE_AT;
    run.lost += lost * TICK;
    run.total += load * TICK;
    run.peak = Math.max(run.peak, readyAt.length);
    run.frames.push({ t, load, ready, pods: readyAt.length, lost, util: Math.round((use / s.request) * 100) });
  }
  return run;
}

export type Budget = "none" | "one" | "zero";
export type Event = "drain" | "crash";
export interface Outcome { event: Event; budget: Budget; pods: number; onNode: number; lines: { ok: boolean; text: string }[]; lowest: number; done: boolean; seconds: number }

/** Pods are spread over 3 nodes; node 1 holds the largest share. */
export function disrupt(event: Event, budget: Budget, pods: number, start: number): Outcome {
  const onNode = Math.ceil(pods / 3);
  const base = { event, budget, pods, onNode };
  const are = (n: number) => (n === 1 ? "1 pod" : `${n} pods`);
  if (event === "crash") {
    return { ...base, lowest: pods - onNode, done: true, seconds: 0, lines: [
      { ok: false, text: `Node 1 loses power. ${are(onNode)} gone at once, ${pods - onNode} of ${pods} left.` },
      { ok: true, text: "Nobody sent an eviction request, so the budget was never asked." },
    ] };
  }
  if (budget === "zero") {
    return { ...base, lowest: pods, done: false, seconds: Infinity, lines: [
      { ok: false, text: "Evict pod 1: 429 Too Many Requests. The budget allows 0 disruptions." },
      { ok: false, text: "kubectl drain waits and tries again. The answer cannot change, so the node is never empty." },
    ] };
  }
  if (budget === "none") {
    return { ...base, lowest: pods - onNode, done: true, seconds: start, lines: [
      { ok: true, text: `Evict ${are(onNode)}: 200 OK, all at the same time.` },
      { ok: pods - onNode > 0, text: `${pods - onNode} of ${pods} serve until the replacements are ready, ${start} s later.` },
    ] };
  }
  return { ...base, lowest: pods - 1, done: true, seconds: onNode * start, lines: Array.from({ length: onNode }, (_, i) => ({
    ok: true, text: `Evict pod ${i + 1}: 200 OK. ${pods - 1} of ${pods} serve for ${start} s, until its replacement is ready.${i < onNode - 1 ? " The next one gets 429 until then." : " Node 1 is empty."}`,
  })) };
}

export interface Found { smooth: boolean; blind: boolean; blocked: boolean; ignored: boolean }
export interface State { settings: Settings; budget: Budget; run: Run | null; outcome: Outcome | null; found: Found }
export type Action =
  | { type: "set"; patch: Partial<Settings> }
  | { type: "budget"; budget: Budget }
  | { type: "run" }
  | { type: "disrupt"; event: Event }
  | { type: "reset" };

const DEFAULTS: Settings = { request: 500, target: 70, min: 3, start: 30, spike: 4 };
export function init(): State {
  return { settings: DEFAULTS, budget: "zero", run: null, outcome: null, found: { smooth: false, blind: false, blocked: false, ignored: false } };
}

function seen(s: State): State {
  const { run, settings: g, outcome: o, found: f } = s;
  return { ...s, found: {
    smooth: f.smooth || (!!run && run.lost === 0 && g.spike >= 4),
    blind: f.blind || (!!run && run.lost > 0 && run.peak === run.before),
    blocked: f.blocked || (!!o && !o.done),
    ignored: f.ignored || (!!o && o.event === "crash" && o.budget !== "none"),
  } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "set": {
      const settings = { ...s.settings, ...a.patch };
      return seen({ ...s, settings, run: s.run && simulate(settings), outcome: null });
    }
    case "budget": return { ...s, budget: a.budget, outcome: null };
    case "run": return seen({ ...s, run: simulate(s.settings) });
    case "disrupt": return seen({ ...s, outcome: disrupt(a.event, s.budget, s.settings.min, s.settings.start) });
  }
}
