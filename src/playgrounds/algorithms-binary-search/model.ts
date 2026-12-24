// Find the boundary: 63 candidates in order, one yes/no question, and a point where the answer
// flips from no to yes.
//
// After this, the reader can answer: how can binary search find something whose value I do not
// know (the first bad build, the first event at or after a time, the smallest size that works),
// and what has to be true of the question for the answer to be right?
//
// Each candidate hides the answer to one question. Testing candidate i reveals it. If the answer
// is no, everything up to i is ruled out; if it is yes, everything after i is. The candidates
// still open are lo..hi, where hi may be N, meaning "no candidate says yes". The reader picks the
// candidates, or lets the search take the middle one.
// One question breaks the rule on purpose: the builds went slow, were fixed, and went slow again.
// Plain state + a pure step function, so it can be tested without a browser.

export const N = 63;
export type Question = "build" | "event" | "pool" | "relapse";

export interface Info { label: string; ask: string; yes: string; no: string; item: string; found: string; minutes: number }
export const QUESTIONS: Record<Question, Info> = {
  build: { label: "First slow build", ask: "Does this build miss the 200 ms p99 target?", yes: "slow", no: "fast", item: "build", found: "the first slow build", minutes: 4 },
  event: { label: "First event at or after 14:05:00", ask: "Is this event's time 14:05:00 or later?", yes: "at or after", no: "before", item: "event", found: "the first event at or after 14:05:00", minutes: 0 },
  pool: { label: "Smallest pool that keeps up", ask: "Does a pool of this size meet the target?", yes: "keeps up", no: "too small", item: "size", found: "the smallest pool that keeps up", minutes: 4 },
  relapse: { label: "Break it: fixed, then slow again", ask: "Does this build miss the 200 ms p99 target?", yes: "slow", no: "fast", item: "build", found: "the first slow build", minutes: 4 },
};

/** Where the answer flips, per round. N means that no candidate says yes. */
const FLIPS: Record<Question, readonly number[]> = {
  build: [41, 18, 61, 6, N],
  event: [27, 40, 9],
  pool: [22, 37, 12],
  relapse: [13],
};
/** Events that share the exact time 14:05:00, per round. */
const EQUAL = [9, 0, 3] as const;
export const RELAPSE = { slow: [13, 21], again: 45 } as const; // slow for 13..21, fixed, slow from 45

export const flip = (q: Question, round: number) => FLIPS[q][round % FLIPS[q].length];

/** The hidden answer for candidate i. */
export function truth(q: Question, round: number, i: number): boolean {
  if (q === "relapse") return (i >= RELAPSE.slow[0] && i <= RELAPSE.slow[1]) || i >= RELAPSE.again;
  return i >= flip(q, round);
}

/** Seconds relative to 14:05:00 for event i. Sorted, with repeats at zero in some rounds. */
export function eventTime(round: number, i: number): number {
  const b = flip("event", round), same = EQUAL[round % EQUAL.length];
  if (i < b) return (i - b) * 3 + 1; // -2, -5, -8 ...
  return i < b + same ? 0 : (i - b - same) * 3 + 2;
}

/** The label a reader sees: a build number, a clock time or a pool size. */
export function label(q: Question, round: number, i: number): string {
  if (q === "pool") return String(i + 1);
  if (q !== "event") return `#${412 + i}`;
  const t = 14 * 3600 + 5 * 60 + eventTime(round, i);
  return [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map((x) => String(x).padStart(2, "0")).join(":");
}

/** Binary search for an equal value, stopping at the first match: what a "find this value" search does. */
export function valueSearch(round: number): number | null {
  let lo = 0, hi = N - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, t = eventTime(round, mid);
    if (t === 0) return mid;
    if (t < 0) lo = mid + 1; else hi = mid - 1;
  }
  return null;
}

/** Most tests a halving search needs over n candidates: one of n + 1 answers. */
export const halvings = (n: number) => Math.ceil(Math.log2(n + 1));
/** Tests a scan from the left needs to reach the first yes. */
export function scanTests(q: Question, round: number): number {
  for (let i = 0; i < N; i++) if (truth(q, round, i)) return i + 1;
  return N;
}

export type Prediction = "6" | "32" | "63";
export type ChallengeId = "six" | "none" | "wrong";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "six", text: "Find a boundary in 6 tests or fewer, choosing every candidate yourself." },
  { id: "none", text: "Find the round in which no build is slow, and see what the search answers." },
  { id: "wrong", text: "Make the search return a wrong answer while every single test is right." },
];

export interface State {
  q: Question;
  round: number;
  lo: number;
  hi: number;
  tests: number[]; // candidates in the order tested
  byHand: boolean; // no candidate was picked by the machine
  note: string;
  prediction: Prediction | null;
  revealed: boolean;
  done: Record<ChallengeId, boolean>;
}

const fresh = (q: Question, round: number) => ({
  q, round, lo: 0, hi: N, tests: [] as number[], byHand: true,
  note: `Pick any ${QUESTIONS[q].item} to test it. Plain ones are still open.`,
});
export const init = (): State => ({
  ...fresh("build", 0), prediction: null, revealed: false, done: { six: false, none: false, wrong: false },
});

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "test"; i: number }
  | { type: "middle" }
  | { type: "finish" }
  | { type: "question"; q: Question }
  | { type: "again" } // same question, new hidden boundary
  | { type: "reset" };

export const solved = (s: State) => s.lo === s.hi;
export const middle = (s: State) => (s.lo + s.hi) >> 1;
/** True when the search has finished on a candidate that is not the first yes. */
export const wrong = (s: State) => solved(s) && s.lo + 1 !== scanTests(s.q, s.round) && !(s.lo === N && !truth(s.q, s.round, N - 1));

function test(s: State, i: number, byHand: boolean): State {
  if (i < 0 || i >= N || solved(s)) return s;
  const inf = QUESTIONS[s.q], name = label(s.q, s.round, i);
  if (i < s.lo || i >= s.hi) {
    const known = s.tests.includes(i) ? "You already tested" : "No need to test";
    return { ...s, note: `${known} ${name}. ${i < s.lo ? `A later one was ${inf.no}, so this is ${inf.no} too` : `An earlier one was ${inf.yes}, so this is ${inf.yes} too`}, if the answer flips only once.` };
  }
  const yes = truth(s.q, s.round, i);
  const lo = yes ? s.lo : i + 1, hi = yes ? i : s.hi;
  const others = yes ? s.hi - i - 1 : i - s.lo;
  const next: State = {
    ...s, lo, hi, tests: [...s.tests, i], byHand: s.byHand && byHand,
    note: `${name} is ${yes ? inf.yes : inf.no}. That one test also settles ${others === 1 ? "1 other" : `${others} others`}: everything ${yes ? "after it is" : "before it is"} ${yes ? inf.yes : inf.no} as well.`,
  };
  if (!solved(next)) return next;
  const done = { ...next.done };
  if (next.byHand && next.tests.length <= 6 && !wrong(next)) done.six = true;
  if (next.lo === N) done.none = true;
  if (wrong(next)) done.wrong = true;
  return { ...next, done, revealed: true };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "test": return test(s, a.i, true);
    case "middle": return test(s, middle(s), false);
    case "finish": {
      let t = s;
      while (!solved(t)) t = test(t, middle(t), false);
      return t;
    }
    case "question": return { ...s, ...fresh(a.q, 0) };
    case "again": return { ...s, ...fresh(s.q, (s.round + 1) % FLIPS[s.q].length) };
    case "reset": return init();
  }
}

export const duration = (min: number) => (min < 120 ? `${min} minutes` : `${Math.round(min / 60)} hours`);
const n0 = (x: number) => x.toLocaleString("en");

/** The closing sentence, from the reader's own run. */
export function summary(s: State): string {
  const inf = QUESTIONS[s.q], k = s.tests.length, scan = scanTests(s.q, s.round);
  const cost = inf.minutes ? `${k} tests, ${duration(k * inf.minutes)}` : `${k} looks`;
  if (wrong(s)) return `You reported ${label(s.q, s.round, s.lo)} after ${cost}. The first slow build was ${label(s.q, s.round, scan - 1)}. Every test told the truth, but the answer flipped three times, and halving finds one flip without saying which. The build before your answer is fast, so the result looks perfectly convincing.`;
  if (s.lo === N) return `No ${inf.item} says yes. The search answered ${N}, one past the last ${inf.item}, after ${cost}. Check for that value before you use the result as an index.`;
  const saved = inf.minutes ? ` Testing from the first one would have taken ${scan} tests, ${duration(scan * inf.minutes)}.` : ` Reading from the first one would have taken ${scan}.`;
  const more = ` With 1,000 candidates, halving needs at most ${halvings(1_000)}, and with ${n0(1_000_000)} at most ${halvings(1_000_000)}.`;
  return `You found ${inf.found}, ${label(s.q, s.round, s.lo)}, in ${cost}.${saved} You never looked for a value. You looked for the place where the answer changes.${more}`;
}

/** What a search for the exact value would have reported, for the event question. */
export function valueReport(s: State): string | null {
  if (s.q !== "event") return null;
  const v = valueSearch(s.round), first = flip("event", s.round);
  if (v === null) return `Searching for the value 14:05:00 reports "not found", because no event has exactly that time. The question "at or after?" still has an answer: ${label("event", s.round, first)}.`;
  const skipped = v - first;
  return skipped
    ? `Searching for the value 14:05:00 stops at event ${v + 1}, the first match it happens to hit. ${skipped} earlier ${skipped === 1 ? "event has" : "events have"} the same time, and a read from there would miss ${skipped === 1 ? "it" : "them"}.`
    : `Searching for the value 14:05:00 happens to stop at the first match this time. With repeats, that is luck.`;
}
