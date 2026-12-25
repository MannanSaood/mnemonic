// Purpose: after this, the reader can answer "I wrote After=, so why did my service still start too
// early?"
// Insight: needing a unit and coming after it are two settings, and After= waits only until the
// other unit counts as started. For a simple service that is when its process exists. Only a
// service that says when it is ready makes the order mean something.
//
// The model: a boot with two units. `rates` loads a file for 20 seconds and then answers. `api`
// connects once when it starts, and exits if it is refused. Times are in seconds since boot. The
// rules are those of systemd.unit(5) and systemd.service(5), with the default limits: 90 seconds to
// start, a pause of 0.1 s before a restart, and at most 5 starts in 10 seconds. The combinations
// were compared with systemd 255.

export const BEGIN = 2;
export const LOAD = 20;
export const TIMEOUT = 90;
export type Need = "none" | "wants" | "requires";
export type Kind = "simple" | "notify";
export type Fault = "none" | "crash" | "silent";
export type Retry = "no" | "now" | "later";
export interface Setup { need: Need; after: boolean; kind: Kind; fault: Fault; retry: Retry }

export interface Result {
  /** When the process of `rates` starts, when systemd counts it as started, when it answers, when it is gone. */
  rates: { begin: number | null; started: number | null; answers: number | null; ends: number | null };
  /** The moments at which `api` was started. Empty: never. */
  tries: number[];
  up: number | null;
  why: "up" | "not-pulled-in" | "too-early" | "dependency-failed" | "gone" | "start-limit";
}

export function boot(s: Setup): Result {
  const pulled = s.need !== "none";
  const crash = pulled && s.fault === "crash", silent = pulled && s.fault === "silent";
  const begin = pulled ? BEGIN : null;
  const timedOut = silent && s.kind === "notify";
  const ends = crash ? BEGIN + 1 : timedOut ? BEGIN + TIMEOUT : null;
  const answers = pulled && !crash ? BEGIN + LOAD : null;
  const started = !pulled ? null : s.kind === "simple" ? BEGIN : crash || silent ? null : answers;
  const rates = { begin, started, answers, ends };

  // When may api start? After= waits until the start of rates has succeeded or failed.
  const waits = pulled && s.after;
  const settled = started ?? ends ?? BEGIN;
  if (waits && started === null && s.need === "requires") return { rates, tries: [], up: null, why: "dependency-failed" };
  const first = waits ? settled : BEGIN;

  const works = (t: number) => answers !== null && t >= answers && (ends === null || t < ends);
  const tries = [first];
  if (!works(first) && s.retry === "now") for (let i = 1; i < 5; i++) tries.push(first + i * 0.1);
  if (!works(first) && s.retry === "later") for (let t = first + 5; t <= first + 60; t += 5) { tries.push(t); if (works(t)) break; }
  const last = tries[tries.length - 1];
  if (works(last)) return { rates, tries, up: last, why: "up" };
  const why = s.retry === "now" ? "start-limit" : !pulled ? "not-pulled-in" : ends !== null && (answers === null || last >= ends) ? "gone" : "too-early";
  return { rates, tries, up: null, why };
}

export type Guess = "waits" | "refused";
export interface State { prediction: Guess | null; ran: boolean; setup: Setup; boots: number }
export type Action =
  | { type: "predict"; value: Guess }
  | { type: "boot" }
  | { type: "set"; value: Partial<Setup> }
  | { type: "reset" };
export const START: Setup = { need: "requires", after: true, kind: "simple", fault: "none", retry: "no" };
export const init = (): State => ({ prediction: null, ran: false, setup: START, boots: 0 });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "boot": return { ...s, ran: true, boots: s.boots + 1 };
    case "set": return { ...s, setup: { ...s.setup, ...a.value }, boots: s.boots + 1 };
  }
}
