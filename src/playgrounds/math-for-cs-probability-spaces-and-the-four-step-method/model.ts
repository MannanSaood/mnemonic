// Probability playground: the outcomes of a flaky test that CI retries.
//
// After this, the reader can answer: "With retries on, how often does an intermittent bug turn
// the build red, and how do I work that out without guessing?"
// Core insight: draw every outcome, mark the ones you mean, multiply along each path, add them
// up. A bug that fails 30% of runs turns a build with 3 attempts red only 2.7% of the time,
// because red is one path out of four, and that path needs three failures in a row. The outcomes
// are not equally likely, so counting them (1 of 4 = 25%) is wrong too.
//
// Pure and deterministic: a seeded PRNG drives the simulation.

export const BUILDS = 10_000, MAX_ATTEMPTS = 4, STICKY = 0.8, NOISE = 0.005;

/** One path through the tree: F = failed attempt, P = passed. CI stops at the first pass. */
export interface Outcome { id: string; p: number }

/** Chance that the next attempt fails. A sticky failure makes the following attempts fail more. */
export const failChance = (s: Pick<State, "p" | "sticky">, attempt: number) => (attempt > 0 && s.sticky ? Math.max(STICKY, s.p) : s.p);

export function outcomes(s: Pick<State, "p" | "sticky" | "attempts">): Outcome[] {
  const out: Outcome[] = [];
  let path = 1;
  for (let i = 0; i < s.attempts; i++) {
    const f = failChance(s, i);
    out.push({ id: "F".repeat(i) + "P", p: path * (1 - f) });
    path *= f;
  }
  return [...out, { id: "F".repeat(s.attempts), p: path }];
}

export type EventId = "red" | "hidden" | "clean";
export const EVENTS: { id: EventId; label: string; text: string; has: (id: string) => boolean }[] = [
  { id: "red", label: "Build is red", text: "every attempt failed, so the build goes red", has: (o) => !o.includes("P") },
  { id: "hidden", label: "Bug hidden", text: "the test failed at least once and the build is still green", has: (o) => o.includes("F") && o.includes("P") },
  { id: "clean", label: "Bug never fired", text: "the first attempt passed", has: (o) => o === "P" },
];
export const inEvent = (e: EventId, id: string) => EVENTS.find((x) => x.id === e)!.has(id);
export const chance = (s: Pick<State, "p" | "sticky" | "attempts">, e: EventId) =>
  outcomes(s).filter((o) => inEvent(e, o.id)).reduce((t, o) => t + o.p, 0);

/** Chance that healthy code gets a red build: some test out of `tests` fails every attempt by noise. */
export const falseRed = (tests: number, attempts: number) => -Math.expm1(tests * Math.log1p(-(NOISE ** attempts)));

export const CHALLENGES = [
  { id: "red", text: "Mark the outcomes where the build is red, and add them up." },
  { id: "hidden", text: "Do the same for the builds that hide the bug." },
  { id: "sticky", text: "Make failures stick, and find the new chance of a red build." },
  { id: "fewest", text: "Find the fewest attempts that keep false reds under 1%." },
] as const;

export type Prediction = "90" | "30" | "3";
export interface State {
  p: number;
  attempts: number;
  sticky: boolean;
  tests: number;
  event: EventId;
  marks: string[];
  /** Whether the reader has asked for the sum since the last change. */
  summed: boolean;
  /** Builds per outcome in the simulation, if it ran. */
  sim: Record<string, number> | null;
  seed: number;
  prediction: Prediction | null;
  revealed: boolean;
  done: { red: boolean; hidden: boolean; sticky: boolean; fewest: boolean };
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "event"; event: EventId }
  | { type: "mark"; id: string }
  | { type: "sum" }
  | { type: "simulate" }
  | { type: "p"; p: number }
  | { type: "attempts"; attempts: number }
  | { type: "sticky" }
  | { type: "tests"; tests: number }
  | { type: "reset" };

export const init = (): State => ({
  p: 0.3, attempts: 3, sticky: false, tests: 200, event: "red", marks: [], summed: false, sim: null, seed: 1,
  prediction: null, revealed: false, done: { red: false, hidden: false, sticky: false, fewest: false },
});

/** The marked outcomes are exactly the event. */
export const marksRight = (s: State) => outcomes(s).every((o) => s.marks.includes(o.id) === inEvent(s.event, o.id));
export const markedSum = (s: State) => outcomes(s).filter((o) => s.marks.includes(o.id)).reduce((t, o) => t + o.p, 0);

/** mulberry32: returns a number in [0, 1) and the next seed. */
function random(seed: number): [number, number] {
  const next = (seed + 0x6d2b79f5) | 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 2 ** 32, next];
}

/** Run the retry loop itself, one attempt at a time, and count where each build ends. */
export function simulate(s: Pick<State, "p" | "sticky" | "attempts" | "seed">): [Record<string, number>, number] {
  const count: Record<string, number> = Object.fromEntries(outcomes(s).map((o) => [o.id, 0]));
  let seed = s.seed, r: number;
  for (let b = 0; b < BUILDS; b++) {
    let path = "";
    while (path.length < s.attempts && !path.endsWith("P")) {
      [r, seed] = random(seed);
      path += r < failChance(s, path.length) ? "F" : "P";
    }
    count[path]++;
  }
  return [count, seed];
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "event": return { ...s, event: a.event, marks: [], summed: false };
    case "mark": return { ...s, marks: s.marks.includes(a.id) ? s.marks.filter((m) => m !== a.id) : [...s.marks, a.id], summed: false };
    case "sum": {
      if (!s.marks.length) return s;
      const right = marksRight(s), red = right && s.event === "red";
      return {
        ...s, summed: true,
        revealed: s.revealed || (red && s.p === 0.3 && s.attempts === 3 && !s.sticky),
        done: { ...s.done, red: s.done.red || red, hidden: s.done.hidden || (right && s.event === "hidden"), sticky: s.done.sticky || (red && s.sticky) },
      };
    }
    case "simulate": {
      const [sim, seed] = simulate(s);
      return { ...s, sim, seed };
    }
    case "p": return { ...s, p: Math.max(0.05, Math.min(0.95, Math.round(a.p * 100) / 100)), summed: false, sim: null };
    case "attempts": {
      const attempts = Math.max(1, Math.min(MAX_ATTEMPTS, a.attempts));
      const fewest = falseRed(s.tests, attempts) < 0.01 && attempts > 1 && falseRed(s.tests, attempts - 1) >= 0.01;
      return { ...s, attempts, marks: [], summed: false, sim: null, done: { ...s.done, fewest: s.done.fewest || fewest } };
    }
    case "sticky": return { ...s, sticky: !s.sticky, summed: false, sim: null };
    case "tests": return { ...s, tests: Math.max(10, Math.min(2000, Math.round(a.tests))) };
    case "reset": return init();
  }
}
