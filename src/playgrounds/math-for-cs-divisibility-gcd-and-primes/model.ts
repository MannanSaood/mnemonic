// GCD playground: a cleaner that strides around a ring of buckets, and two periodic jobs.
//
// After this, the reader can answer: "Which strides visit every bucket, and when do two periodic
// jobs start at the same moment?"
// Core insight: one number answers both. Every jump and every wrap is a multiple of
// g = gcd(stride, buckets), so the walk can only land on multiples of g, and it reaches all of
// them: buckets / g stops. Two jobs with periods a and b can only have start gaps that differ by
// multiples of gcd(a, b): they meet if and only if gcd(a, b) divides their offset, and then
// again every lcm(a, b).
//
// Pure and deterministic.

export const MIN_N = 8, MAX_N = 130, MAX_STRIDE = 64, MAX_PERIOD = 60;

export function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}
export const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;

/** Each division Euclid's algorithm makes: a = q·b + r. The last row has r = 0 and b = gcd. */
export function euclid(a: number, b: number): { a: number; b: number; q: number; r: number }[] {
  const rows = [];
  while (b) {
    rows.push({ a, b, q: Math.floor(a / b), r: a % b });
    [a, b] = [b, a % b];
  }
  return rows;
}

/** Buckets in the order the cleaner reaches them, from bucket 0, for `passes` passes. */
export const walk = (n: number, stride: number, passes: number) => Array.from({ length: passes }, (_, i) => (i * stride) % n);
/** Passes before the walk is back at bucket 0. */
export const cycle = (n: number, stride: number) => n / gcd(n, stride);

export interface Jobs { a: number; b: number; offset: number }
export interface Meeting { g: number; every: number; first: number | null; closest: number }
/** Job A starts at 0, a, 2a, ...; job B at offset, offset + b, ... Times in minutes. */
export function meeting({ a, b, offset }: Jobs): Meeting {
  const g = gcd(a, b), every = lcm(a, b), r = offset % g;
  let first: number | null = null;
  if (r === 0) for (let t = offset; ; t += b) if (t % a === 0) { first = t; break; }
  return { g, every, first, closest: Math.min(r, g - r) };
}

export const CHALLENGES = [
  { id: "stride", text: "Find a stride from 40 to 60 that cleans all 128 buckets, and run it." },
  { id: "apart", text: "Keep periods 12 and 18, and move job B so the two never start together." },
  { id: "coprime", text: "Pick two periods with gcd 1 and try three offsets to keep them apart." },
] as const;

export type Prediction = "all" | "half" | "eight";
export interface State {
  n: number;
  stride: number;
  passes: number;
  prediction: Prediction | null;
  revealed: boolean;
  jobs: Jobs;
  /** Offsets tried since the periods last changed. */
  offsets: number[];
  done: { stride: boolean; apart: boolean; coprime: boolean };
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "n"; n: number }
  | { type: "stride"; stride: number }
  | { type: "pass" }
  | { type: "run" }
  | { type: "period"; job: "a" | "b"; value: number }
  | { type: "offset"; value: number }
  | { type: "reset" };

export const init = (): State => ({
  n: 125, stride: 48, passes: 0, prediction: null, revealed: false,
  jobs: { a: 12, b: 18, offset: 0 }, offsets: [], done: { stride: false, apart: false, coprime: false },
});

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(x) || lo));

function advance(s: State, passes: number): State {
  const full = passes === cycle(s.n, s.stride);
  return {
    ...s, passes,
    revealed: s.revealed || (full && s.n === 128 && s.stride === 48),
    done: { ...s.done, stride: s.done.stride || (passes === 128 && s.n === 128 && s.stride >= 40 && s.stride <= 60) },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "n": return { ...s, n: clamp(a.n, MIN_N, MAX_N), passes: 0 };
    case "stride": return { ...s, stride: clamp(a.stride, 1, MAX_STRIDE), passes: 0 };
    case "pass": return s.passes < cycle(s.n, s.stride) ? advance(s, s.passes + 1) : s;
    case "run": return s.passes < cycle(s.n, s.stride) ? advance(s, cycle(s.n, s.stride)) : s;
    case "period": {
      const jobs = { ...s.jobs, [a.job]: clamp(a.value, 2, MAX_PERIOD) };
      return { ...s, jobs: { ...jobs, offset: Math.min(jobs.offset, jobs.b - 1) }, offsets: [] };
    }
    case "offset": {
      const jobs = { ...s.jobs, offset: Math.max(0, Math.min(s.jobs.b - 1, Math.round(a.value) || 0)) };
      const offsets = s.offsets.includes(jobs.offset) ? s.offsets : [...s.offsets, jobs.offset];
      const m = meeting(jobs);
      return {
        ...s, jobs, offsets,
        done: {
          ...s.done,
          apart: s.done.apart || (jobs.a === 12 && jobs.b === 18 && m.first === null),
          coprime: s.done.coprime || (m.g === 1 && offsets.length >= 3),
        },
      };
    }
    case "reset": return init();
  }
}
