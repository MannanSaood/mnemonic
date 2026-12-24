// Purpose. After this, the reader can answer: "Why can no timeout be both fast and right, and
// what does an adaptive detector change?" A monitor expects one heartbeat per second from a
// database. The same heartbeats go to a fixed timeout and to a phi-accrual detector. A frozen
// node and a dead node go equally silent. Every threshold is scored on the reader's own trace.

export type Cause = "run" | "pause" | "crash";
export type Load = "light" | "heavy";
export interface Beat {
  id: number;
  sent: number;
  /** arrival time at the monitor, ms */
  at: number;
  /** what caused the silence before this heartbeat */
  cause: Cause;
  load: Load;
}
export interface State {
  beats: Beat[];
  /** heartbeats sent since the node came under load, for the ramp */
  busyFor: number;
  timeout: number;
  phi: number;
  seen: { pause: boolean; crash: boolean; load: boolean };
}
export type Action =
  | { type: "run"; load: Load }
  | { type: "pause" }
  | { type: "crash" }
  | { type: "timeout"; ms: number }
  | { type: "phi"; value: number }
  | { type: "reset" };

export const INTERVAL = 1000;
export const RUN = 30;
/** under load: heartbeats fall behind over RAMP beats, by HEAVY_EXTRA plus up to HEAVY_JITTER ms each */
export const RAMP = 12, HEAVY_EXTRA = 1100, HEAVY_JITTER = 500;
export const PAUSE = 4000;
export const DOWN = 15_000;
export const WINDOW = 20;
/** longer silences are not learned, so one freeze does not dull the detector afterwards */
export const MAX_LEARNED = 4000;
/** floor for the standard deviation, so a very regular stream does not make a hair trigger */
export const MIN_SD = 100;
export const T_MIN = 1200, T_MAX = 6000;
export const PHI_MIN = 1, PHI_MAX = 12;

/** Repeatable noise in 0..1 for heartbeat number id. */
function noise(id: number): number {
  let x = Math.imul(id + 1, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 2 ** 32;
}

/** Append heartbeats. Under load the node falls behind: each heartbeat leaves later and less evenly. */
function send(s: State, count: number, load: Load, silence = 0, cause: Cause = "run"): State {
  const beats = [...s.beats];
  let busyFor = load === "heavy" ? s.busyFor : 0;
  for (let k = 0; k < count; k++) {
    if (load === "heavy") busyFor++;
    const id = beats.length;
    const late = load === "heavy" ? Math.min(1, busyFor / RAMP) * (HEAVY_EXTRA + noise(id + 7919) * HEAVY_JITTER) : 0;
    const prev = beats[id - 1];
    const sent = prev ? prev.sent + INTERVAL + late + (k === 0 ? silence : 0) : 0;
    const at = Math.max((prev?.at ?? -1) + 1, Math.round(sent + 20 + noise(id) * 60));
    beats.push({ id, sent, at, cause: k === 0 ? cause : "run", load });
  }
  return { ...s, beats, busyFor };
}

const blank = (): State => ({ beats: [], busyFor: 0, timeout: 2000, phi: 8, seen: { pause: false, crash: false, load: false } });
/** The monitor has already heard a healthy node for a while. */
export const init = (): State => send(blank(), WINDOW + 1, "light");

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function step(s: State, a: Action): State {
  const load: Load = s.beats[s.beats.length - 1].load;
  switch (a.type) {
    case "reset": return init();
    case "timeout": return { ...s, timeout: clamp(a.ms, T_MIN, T_MAX) };
    case "phi": return { ...s, phi: clamp(a.value, PHI_MIN, PHI_MAX) };
    case "run": return { ...send(s, RUN, a.load), seen: { ...s.seen, load: s.seen.load || a.load === "heavy" } };
    case "pause": return { ...send(s, 5, load, PAUSE, "pause"), seen: { ...s.seen, pause: true } };
    case "crash": return { ...send(s, 5, load, DOWN, "crash"), seen: { ...s.seen, crash: true } };
  }
}

/* ---------------- the detectors ---------------- */

/** Chance that a normal value is more than z standard deviations above its mean. */
export function tail(z: number): number {
  if (z < 0) return 1 - tail(-z);
  // Continued fraction for large z, series for small z: both are accurate to many digits.
  const pdf = Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI);
  if (z > 2) {
    let f = z;
    for (let k = 60; k >= 1; k--) f = z + k / f;
    return pdf / f;
  }
  let term = z, sum = z;
  for (let k = 1; k < 60; k++) { term *= (z * z) / (2 * k + 1); sum += term; }
  return 0.5 - pdf * sum;
}
/** Suspicion level after `silence` ms: minus log10 of the chance that a heartbeat is still coming. */
export const phiOf = (silence: number, mean: number, sd: number) => -Math.log10(tail((silence - mean) / Math.max(sd, MIN_SD)));

const zCache = new Map<number, number>();
/** How many standard deviations of lateness reach this phi. */
export function zFor(phi: number): number {
  const hit = zCache.get(phi);
  if (hit !== undefined) return hit;
  let lo = -5, hi = 12;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (-Math.log10(tail(m)) < phi) lo = m; else hi = m; }
  zCache.set(phi, lo);
  return lo;
}

/** Mean and spread of the last WINDOW gaps known when beat i arrived. */
export function stats(beats: Beat[], i: number): { mean: number; sd: number } {
  const gaps: number[] = [];
  for (let k = i; k >= 1 && gaps.length < WINDOW; k--) {
    const gap = beats[k].at - beats[k - 1].at;
    if (gap <= MAX_LEARNED) gaps.push(gap);
  }
  if (gaps.length < 2) return { mean: INTERVAL, sd: MIN_SD };
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  return { mean, sd: Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length) };
}

export type Detector = { kind: "fixed"; timeout: number } | { kind: "adaptive"; phi: number };
/** Silence this detector tolerates after beat i. */
export function limit(beats: Beat[], i: number, d: Detector): number {
  if (d.kind === "fixed") return d.timeout;
  const { mean, sd } = stats(beats, i);
  return mean + zFor(d.phi) * Math.max(sd, MIN_SD);
}

export interface Alarm { from: number; to: number; cause: Cause; after: number }
export interface Score {
  alarms: Alarm[];
  /** alarms while the node was alive */
  falseAlarms: number;
  /** average silence before a crash would be noticed, over the whole trace, ms */
  detect: number;
}
export function score(beats: Beat[], d: Detector): Score {
  const alarms: Alarm[] = [];
  let total = 0, count = 0;
  for (let i = WINDOW; i < beats.length; i++) {
    const lim = limit(beats, i, d);
    total += lim; count++;
    const next = beats[i + 1];
    if (next && next.at - beats[i].at > lim) alarms.push({ from: beats[i].at + lim, to: next.at, cause: next.cause, after: lim });
  }
  return { alarms, falseAlarms: alarms.filter((a) => a.cause !== "crash").length, detect: total / count };
}

export interface Point { x: number; y: number }
/** Every threshold of one kind of detector, scored on the same heartbeats. */
export function curve(beats: Beat[], kind: Detector["kind"]): Point[] {
  const out: Point[] = [];
  if (kind === "fixed") for (let t = T_MIN; t <= T_MAX; t += 200) { const r = score(beats, { kind, timeout: t }); out.push({ x: r.detect, y: r.falseAlarms }); }
  else for (let p = PHI_MIN; p <= PHI_MAX; p += 0.5) { const r = score(beats, { kind, phi: p }); out.push({ x: r.detect, y: r.falseAlarms }); }
  return out;
}
/** Smallest detection time on a curve with at most `allowed` false alarms. */
export const fastest = (points: Point[], allowed: number) => points.filter((p) => p.y <= allowed).reduce((m, p) => Math.min(m, p.x), Infinity);
