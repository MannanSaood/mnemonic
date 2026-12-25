// Flaky tests: many tests, each almost always right, and a build that is red all the time.
//
// After this, the reader can answer: should we simply run a failed test again? (It makes the noise
// go away, and with it the one failure that was real. A race that shows in 1 of 10 runs gets through
// three tries 999 times in 1,000.)
//
// The numbers are expected values for 100 builds, with no dice. The false failures are not spread
// evenly: a tenth of the tests causes nine tenths of them, which is the usual shape in this model
// and an assumption. One of the tests in that tenth is right, because the code has a race.
// Pure state + step, tested in tests/delivery-and-cloud-flaky-tests.test.ts.

export const TESTS = [50, 300, 1000, 3000] as const;
export const RATES = [10000, 1000, 200] as const; // one false failure in so many runs
export const RACE = 0.1; // share of runs in which the race shows
export const TRIES = 3;
export const RED_MINUTES = 15; // spent by somebody on each red build
export const BUILDS = 100;
export const POLICIES = ["nothing", "retry", "record", "aside", "repair"] as const;
export type Policy = (typeof POLICIES)[number];

export interface Out {
  /** builds red for no reason */ noise: number;
  /** builds red because of the race */ real: number;
  /** tests that guard nothing at the moment */ unguarded: number;
  hours: number;
  race: "lost in the noise" | "hidden" | "on the list" | "nobody is testing it" | "found and repaired";
}
export interface State { tests: number; oneIn: number; policy: Policy; tried: Policy[] }
export type Action = { type: "tests"; value: number } | { type: "oneIn"; value: number } | { type: "policy"; value: Policy } | { type: "reset" };

/** Chance that at least one of n tests fails for nothing. */
export const falseRed = (n: number, rate: number) => 1 - (1 - rate) ** n;

export function outcome(s: Pick<State, "tests" | "oneIn">, policy: Policy): Out {
  const rate = 1 / s.oneIn, worst = s.tests / 10, rest = s.tests - worst;
  const high = Math.min(0.5, 9 * rate), low = rate / 9, k = policy === "retry" || policy === "record" ? TRIES : 1;
  const gone = policy === "aside" || policy === "repair";
  const quiet = (gone ? 1 : (1 - high ** k) ** worst) * (1 - low ** k) ** rest;
  const noise = (1 - quiet) * BUILDS, real = gone ? 0 : RACE ** k * BUILDS;
  return {
    noise, real,
    unguarded: policy === "aside" ? worst : 0,
    hours: ((noise + real) * RED_MINUTES) / 60,
    race: ({ nothing: "lost in the noise", retry: "hidden", record: "on the list", aside: "nobody is testing it", repair: "found and repaired" } as const)[policy],
  };
}
export const init = (): State => ({ tests: 300, oneIn: 1000, policy: "nothing", tried: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "tests": return { ...s, tests: a.value };
    case "oneIn": return { ...s, oneIn: a.value };
    case "policy": return { ...s, policy: a.value, tried: [...new Set([...s.tried, a.value])] };
  }
}
/** One cell per build. Real failures and noise are spread out, so they look alike. */
export function cells(o: Out): ("ok" | "noise" | "real")[] {
  const out: ("ok" | "noise" | "real")[] = Array(BUILDS).fill("ok");
  const put = (count: number, kind: "noise" | "real", from: number) => {
    for (let i = 0, at = from; i < count; at = (at + 37) % BUILDS) if (out[at] === "ok") { out[at] = kind; i++; }
  };
  const real = Math.round(o.real);
  put(real, "real", 11);
  put(Math.min(BUILDS - real, Math.round(o.noise)), "noise", 4);
  return out;
}
