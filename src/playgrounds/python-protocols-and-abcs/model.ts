// Protocols-and-ABCs playground: four notifier classes, one contract, four moments to fail at.
//
// Purpose. After this, the reader can answer: "This class does not fit. When will I find out?"
// Duck typing finds out at the call. An ABC finds a missing method when the object is created.
// A Protocol finds it in the type checker, and does nothing if no checker runs. No runtime
// check in Python looks at a method's signature.
//
// The backup channel is only called when the primary one fails, on a day the reader picks, so
// a check at the call means the bug stays hidden until then and the alert is lost.
//
// The outcomes follow what CPython 3.13 does when run, and what a type checker reports for the
// same classes. Error texts of the runtime cases are CPython's.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Style = "duck" | "abc" | "protocol";
export const STYLES: Style[] = ["duck", "abc", "protocol"];

export type Candidate = "slack" | "pager" | "sms" | "vendor";
export const CANDIDATES: Candidate[] = ["slack", "pager", "sms", "vendor"];
export interface Info { name: string; method: string; note: string; fits: boolean }
export const INFO: Record<Candidate, Info> = {
  slack: { name: "SlackNotifier", method: "def send(self, message)", note: "your class, correct", fits: true },
  pager: { name: "PagerNotifier", method: "def notify(self, message)", note: "your class, no send()", fits: false },
  sms: { name: "SmsNotifier", method: "def send(self, to, message)", note: "your class, extra parameter", fits: false },
  vendor: { name: "VendorNotifier", method: "def send(self, message)", note: "from a package, correct", fits: true },
};

/** In the order they happen. */
export type Moment = "ci" | "create" | "guard" | "call";
export const MOMENTS: Moment[] = ["ci", "create", "guard", "call"];

export interface Config {
  style: Style;
  /** a type checker runs in CI */
  checker: boolean;
  /** start-up runs `if not isinstance(backup, Notifier): raise TypeError` */
  guard: boolean;
}
/** Duck typing has no class to test against, so the guard does not apply. */
export const guards = (c: Config) => c.guard && c.style !== "duck";

export interface Outcome { candidate: Candidate; stop: Moment | null; error: string; refusedGood: boolean }

export function outcome(k: Candidate, c: Config): Outcome {
  const n = INFO[k].name;
  const stops = (stop: Moment, error: string): Outcome => ({ candidate: k, stop, error, refusedGood: INFO[k].fits });
  const works: Outcome = { candidate: k, stop: null, error: "", refusedGood: false };
  // Your own classes inherit from the ABC. The package's class cannot.
  if (k === "vendor" && c.style === "abc") {
    if (c.checker) return stops("ci", `${n} is not a subclass of Notifier`);
    if (guards(c)) return stops("guard", `TypeError: ${n} is not a Notifier`);
  }
  if (k === "pager") {
    if (c.checker && c.style !== "duck") return stops("ci", c.style === "abc" ? `${n} is abstract: send is missing` : `${n} does not fit Notifier: send is missing`);
    if (c.style === "abc") return stops("create", `TypeError: Can't instantiate abstract class ${n} without an implementation for abstract method 'send'`);
    if (guards(c)) return stops("guard", `TypeError: ${n} is not a Notifier`);
    return stops("call", `AttributeError: '${n}' object has no attribute 'send'`);
  }
  if (k === "sms") {
    if (c.checker && c.style !== "duck") return stops("ci", `${n}.send does not match Notifier.send`);
    return stops("call", `TypeError: ${n}.send() missing 1 required positional argument: 'message'`);
  }
  return works;
}

export interface Tally { ci: number; startup: number; lost: number; refused: number }
export function tally(c: Config): Tally {
  const os = CANDIDATES.map((k) => outcome(k, c));
  const bugs = os.filter((o) => !INFO[o.candidate].fits);
  return {
    ci: bugs.filter((o) => o.stop === "ci").length,
    startup: bugs.filter((o) => o.stop === "create" || o.stop === "guard").length,
    lost: bugs.filter((o) => o.stop === "call").length,
    refused: os.filter((o) => o.refusedGood).length,
  };
}

/* ---------------- challenges ---------------- */

export interface Run { key: string; config: Config; tally: Tally }
export const keyOf = (c: Config) => `${c.style}|${c.checker}|${guards(c)}`;
const summarise = (c: Config): Run => ({ key: keyOf(c), config: { ...c }, tally: tally(c) });

export interface Challenge { id: string; text: string; met: (runs: Run[]) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "nothing", text: "Declare a contract that catches neither bug before the outage.", met: (rs) => rs.some((r) => r.config.style !== "duck" && r.tally.lost === 2) },
  { id: "startup", text: "Without a type checker, stop PagerNotifier at start-up.", met: (rs) => rs.some((r) => !r.config.checker && r.tally.startup > 0) },
  { id: "best", text: "Catch both bugs before the deploy and still accept VendorNotifier.", met: (rs) => rs.some((r) => r.tally.ci === 2 && r.tally.refused === 0) },
];

/* ---------------- state ---------------- */

export type Guess = "create" | "guard" | "call";
export const DAY = { min: 1, max: 90, start: 23 };
export interface State { config: Config; day: number; picked: Candidate; guess: Guess | null; runs: Run[] }
export type Action =
  | { type: "style"; style: Style }
  | { type: "checker" }
  | { type: "guard" }
  | { type: "day"; day: number }
  | { type: "pick"; candidate: Candidate }
  | { type: "guess"; guess: Guess }
  | { type: "reset" };

export const START: Config = { style: "duck", checker: false, guard: false };

export function init(): State {
  return { config: { ...START }, day: DAY.start, picked: "pager", guess: null, runs: [summarise(START)] };
}

/** Answered once the reader has run the ABC without a type checker. */
export const revealed = (st: State) => st.runs.some((r) => r.config.style === "abc" && !r.config.checker);

function apply(st: State, config: Config): State {
  const r = summarise(config);
  return { ...st, config, runs: [...st.runs.filter((x) => x.key !== r.key), r] };
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "style": return apply(st, { ...st.config, style: a.style });
    case "checker": return apply(st, { ...st.config, checker: !st.config.checker });
    case "guard": return st.config.style === "duck" ? st : apply(st, { ...st.config, guard: !st.config.guard });
    case "day": return { ...st, day: Math.max(DAY.min, Math.min(DAY.max, a.day)) };
    case "pick": return { ...st, picked: a.candidate };
    case "guess": return st.guess ? st : { ...st, guess: a.guess };
  }
}
