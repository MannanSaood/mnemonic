// Rolling updates: a Deployment moves a service from v1 to v2 under a steady load. The reader sets
// maxSurge, maxUnavailable, minReadySeconds, the start-up time and the load, and picks how v2
// behaves: good, never ready, broken but reporting ready, or dying shortly after it is ready.
//
// After this, the reader can answer: what do maxSurge and maxUnavailable cost, and when does a bad
// image stall instead of taking the service down? (Surge buys speed with extra pods, unavailability
// buys it with capacity. The controller removes an old pod only when it counts enough available
// ones, so an honest "not ready" stops it. A pod that says ready while it is broken is counted, and
// the rollout replaces everything that worked.)
//
// The scaling rules follow the Deployment controller's rolling update code: scale the new
// ReplicaSet up to replicas + maxSurge pods in total; then scale the old one down by at most
// total - minAvailable - (new pods not yet available), unavailable old pods first.
//
// Simplified: one decision round per second, removed pods stop at once, every ready pod gets an
// equal share of traffic, and one pod handles 10 requests a second.

export const RPS_PER_POD = 10;
/** A "dies" pod works for this long after it becomes ready, then crashes. */
export const LIVES = 10;
const BACKOFF = [10, 20, 40, 80, 160, 300];
const LIMIT = 900;

export type Health = "good" | "stuck" | "lying" | "dies";
export interface Settings {
  replicas: number;
  /** Percent of replicas, rounded up. */
  surge: number;
  /** Percent of replicas, rounded down. */
  unavailable: number;
  /** Seconds from pod start to ready. */
  start: number;
  minReady: number;
  /** Load as a percentage of what all the replicas can handle. */
  load: number;
  health: Health;
}

export interface Frame {
  t: number;
  v1: number;
  /** v2 pods counted as available. */
  v2: number;
  /** v2 pods that exist but are not available. */
  v2Waiting: number;
  /** v1 pods that exist but are not available (only while rolling back). */
  v1Waiting: number;
  /** Ready pods that really answer. */
  serving: number;
  failed: number;
}
export interface Run {
  frames: Frame[];
  surge: number;
  unavailable: number;
  /** Second at which every replica was the target version and available. */
  doneAt: number | null;
  /** Fewest pods available, as Kubernetes counts them. */
  minAvailable: number;
  /** Fewest pods really serving. */
  minServing: number;
  peak: number;
  total: number;
  overload: number;
  broken: number;
}

export interface State {
  settings: Settings;
  run: Run | null;
  /** Second at which the reader rolled back, if they did. */
  undoAt: number | null;
  found: { stall: boolean; outage: boolean; fast: boolean; caught: boolean };
}
export type Action =
  | { type: "set"; patch: Partial<Settings> }
  | { type: "run" }
  | { type: "undo" }
  | { type: "reset" };

/** The two limits in pods. If both round to zero, the controller uses one unavailable pod. */
export function limits(s: Pick<Settings, "replicas" | "surge" | "unavailable">): { surge: number; unavailable: number } {
  const surge = Math.ceil((s.replicas * s.surge) / 100);
  const unavailable = Math.floor((s.replicas * s.unavailable) / 100);
  return { surge, unavailable: surge === 0 && unavailable === 0 ? 1 : unavailable };
}
/** The API server rejects a Deployment with both fields set to zero. */
export const rejected = (s: Pick<Settings, "surge" | "unavailable">) => s.surge === 0 && s.unavailable === 0;

interface Pod { v: 1 | 2; born: number }

/** How long the pod has been ready at time t, or -1 if it is not. */
export function readyFor(p: Pod, t: number, s: Pick<Settings, "start" | "health">): number {
  const age = t - p.born;
  if (p.v === 1 || s.health === "good" || s.health === "lying") return age >= s.start ? age - s.start : -1;
  if (s.health === "stuck") return -1;
  let up = s.start;
  for (let i = 0; ; i++) {
    if (age < up) return -1;
    if (age < up + LIVES) return age - up;
    up += LIVES + BACKOFF[Math.min(i, BACKOFF.length - 1)] + s.start;
  }
}

export function simulate(s: Settings, undoAt: number | null): Run {
  const { surge, unavailable } = limits(s);
  const floor = s.replicas - unavailable;
  let pods: Pod[] = Array.from({ length: s.replicas }, () => ({ v: 1, born: -10_000 }));
  const frames: Frame[] = [];
  const demand = (s.replicas * RPS_PER_POD * s.load) / 100;
  let target: 1 | 2 = 2;
  let lastAction = 0, doneAt: number | null = null, overload = 0, broken = 0, peak = 0;
  const quiet = s.start + s.minReady + 30;

  for (let t = 0; t <= LIMIT; t++) {
    if (t === undoAt) { target = 1; doneAt = null; lastAction = t; }
    const available = (p: Pod) => { const r = readyFor(p, t, s); return r >= 0 && r >= (p.born < 0 ? 0 : s.minReady); };
    for (let round = 0; round < 100; round++) {
      const fresh = pods.filter((p) => p.v === target);
      const old = pods.filter((p) => p.v !== target);
      const add = Math.min(s.replicas + surge - pods.length, s.replicas - fresh.length);
      if (add > 0) {
        pods = [...pods, ...Array.from({ length: add }, (): Pod => ({ v: target, born: t }))];
        lastAction = t;
        continue;
      }
      const spare = pods.length - floor - fresh.filter((p) => !available(p)).length;
      if (old.length === 0 || spare <= 0) break;
      const unhealthy = old.filter((p) => !available(p)).slice(0, spare);
      const healthy = old.filter(available).slice(0, Math.max(0, Math.min(spare - unhealthy.length, pods.filter(available).length - floor)));
      const gone = new Set([...unhealthy, ...healthy]);
      if (gone.size === 0) break;
      pods = pods.filter((p) => !gone.has(p));
      lastAction = t;
    }
    peak = Math.max(peak, pods.length);

    const ready = pods.filter((p) => readyFor(p, t, s) >= 0);
    const bad = s.health === "lying" ? ready.filter((p) => p.v === 2).length : 0;
    const handled = Math.min(demand, ready.length * RPS_PER_POD);
    const wrong = ready.length ? (handled * bad) / ready.length : 0;
    overload += demand - handled;
    broken += wrong;
    const count = (v: 1 | 2, ok: boolean) => pods.filter((p) => p.v === v && available(p) === ok).length;
    frames.push({ t, v1: count(1, true), v2: count(2, true), v1Waiting: count(1, false), v2Waiting: count(2, false), serving: ready.length - bad, failed: demand - handled + wrong });

    if (doneAt === null && pods.every((p) => p.v === target && available(p)) && pods.length === s.replicas) doneAt = t;
    if (undoAt !== null && t < undoAt) continue;
    if (doneAt !== null && t >= doneAt + 20) break;
    if (doneAt === null && t >= lastAction + quiet) break;
  }
  return {
    frames, surge, unavailable, doneAt, peak,
    minAvailable: Math.min(...frames.map((f) => f.v1 + f.v2)),
    minServing: Math.min(...frames.map((f) => f.serving)),
    total: Math.round(demand * frames.length), overload: Math.round(overload), broken: Math.round(broken),
  };
}

export const init = (): State => ({
  settings: { replicas: 10, surge: 25, unavailable: 25, start: 20, minReady: 0, load: 80, health: "stuck" },
  run: null, undoAt: null, found: { stall: false, outage: false, fast: false, caught: false },
});

const BOUNDS: Record<Exclude<keyof Settings, "health">, [number, number]> = {
  replicas: [3, 20], surge: [0, 100], unavailable: [0, 100], start: [5, 40], minReady: [0, 30], load: [50, 100],
};

function launch(s: State, undoAt: number | null): State {
  if (rejected(s.settings)) return { ...s, run: null, undoAt: null };
  const run = simulate(s.settings, undoAt);
  const failed = run.overload + run.broken;
  const { health, load, minReady } = s.settings;
  const f = s.found;
  return {
    ...s, run, undoAt,
    found: undoAt !== null ? f : {
      stall: f.stall || (health === "stuck" && run.doneAt === null && failed === 0),
      outage: f.outage || (health === "lying" && run.minServing === 0),
      fast: f.fast || (health === "good" && load === 100 && run.doneAt !== null && run.doneAt < 60 && failed === 0),
      caught: f.caught || (health === "dies" && minReady > 0 && run.doneAt === null && run.frames.every((x) => x.v2 === 0)),
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "set": {
      const settings = { ...s.settings, ...a.patch };
      for (const k of Object.keys(BOUNDS) as (keyof typeof BOUNDS)[]) settings[k] = Math.min(BOUNDS[k][1], Math.max(BOUNDS[k][0], Math.round(settings[k])));
      const next = { ...s, settings, undoAt: null };
      return s.run || s.found.stall || s.found.outage || s.found.fast || s.found.caught ? launch(next, null) : next;
    }
    case "run": return launch(s, null);
    case "undo": return s.run && s.undoAt === null ? launch(s, s.run.frames.length) : s;
    case "reset": return init();
  }
}
