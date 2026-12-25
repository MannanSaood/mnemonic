// After this, the reader can answer: what makes a failure experiment worth running, and what do a
// small share and a stop condition save when the system turns out to be weaker than expected?
// Four faults can be injected into a checkout. For each the team has written down what it believes.
// Two beliefs are wrong. One outcome is already known, so running it teaches nothing.

export const TRAFFIC = 6000; // checkouts a minute
export const NORMAL = 0.002; // share of checkouts that fail on an ordinary day
export const EXPECT = 0.99; // the steady state: at least 99% of checkouts succeed
export const LENGTH = 10; // minutes an experiment is planned to run
export const SHARES = [1, 10, 50, 100] as const; // percent of checkouts that get the fault
export const STOPS = { auto: 1, watch: 5, none: LENGTH } as const; // minutes until it ends when it goes badly
export type Stop = keyof typeof STOPS;

export type FaultId = "slow" | "rates" | "cache" | "gateway";
export interface Fault { id: FaultId; name: string; belief: string; known: boolean; found: string; held: string; fix: string }
export const FAULTS: Fault[] = [
  {
    id: "slow", name: "Recommendations answer after 2 s", known: false,
    belief: "Checkout stays normal. The design says the page leaves them out after 0.3 s.",
    found: "The 0.3 s limit covers only opening the connection. Checkouts waited the full 2 s, and about 30% of customers gave up.",
    held: "The page left the box out after 0.3 s. Checkouts stayed normal.",
    fix: "Put the time limit on the whole call",
  },
  {
    id: "rates", name: "Exchange rates fail", known: false,
    belief: "Checkout stays normal. The last good rates are used for up to an hour.",
    found: "", held: "The last good rates were used. Checkouts stayed normal, and now you have seen it.",
    fix: "",
  },
  {
    id: "cache", name: "Price cache always misses", known: false,
    belief: "Checkout stays normal. The database answers instead.",
    found: "The database could not answer that many extra reads. It slowed down for everybody, and 40% of all checkouts failed, including those without the fault.",
    held: "The database answered the extra reads. Checkouts stayed normal.",
    fix: "Limit the extra reads and serve the last known price",
  },
  {
    id: "gateway", name: "Card gateway is down", known: true,
    belief: "Checkout fails. There is only one gateway, and everybody knows it.",
    found: "Every checkout with the fault failed, as everybody knew.",
    held: "The second gateway took over. Checkouts stayed normal.",
    fix: "Add a second gateway",
  },
];
export const fault = (id: FaultId) => FAULTS.find((f) => f.id === id)!;

/** Largest share for which the database copes without the cache. */
export const DB_COPES = 25;

/** Share of checkouts that fail in the group with the fault and in the group without it. */
export function failing(id: FaultId, share: number, fixed: boolean): { test: number; rest: number } {
  if (fixed || id === "rates") return { test: NORMAL, rest: NORMAL };
  if (id === "slow") return { test: 0.3, rest: NORMAL };
  if (id === "gateway") return { test: 1, rest: NORMAL };
  return share > DB_COPES ? { test: 0.4, rest: 0.4 } : { test: NORMAL, rest: NORMAL };
}

export type Learned = "confirmed" | "weakness" | "nothing";
export interface Run {
  fault: FaultId; share: number; stop: Stop; fixed: boolean;
  minutes: number;
  held: boolean;
  /** Success in the group with the fault and in the rest. */
  test: number; rest: number;
  /** Checkouts that failed because of the experiment. */
  lost: number;
  learned: Learned;
}

export function experiment(id: FaultId, share: number, stop: Stop, fixed: boolean): Run {
  const f = failing(id, share, fixed);
  const held = 1 - f.test >= EXPECT && 1 - f.rest >= EXPECT;
  const minutes = held ? LENGTH : STOPS[stop];
  const part = share / 100;
  const lost = Math.round(TRAFFIC * minutes * (part * (f.test - NORMAL) + (1 - part) * (f.rest - NORMAL)));
  return { fault: id, share, stop, fixed, minutes, held, test: 1 - f.test, rest: 1 - f.rest, lost, learned: held ? "confirmed" : fault(id).known ? "nothing" : "weakness" };
}

export interface State { prediction: string | null; choice: FaultId; share: number; stop: Stop; runs: Run[]; fixed: FaultId[] }
export type Action =
  | { type: "predict"; value: string }
  | { type: "fault"; id: FaultId }
  | { type: "share"; value: number }
  | { type: "stop"; value: Stop }
  | { type: "run" }
  | { type: "fix" }
  | { type: "reset" };

export const init = (): State => ({ prediction: null, choice: "gateway", share: 1, stop: "auto", runs: [], fixed: [] });
/** A known weakness can be repaired at once, an unknown one only after it was found. */
export const canFix = (s: State) => !s.fixed.includes(s.choice) && (fault(s.choice).known || s.runs.some((r) => r.fault === s.choice && r.learned === "weakness"));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.runs.length ? s : { ...s, prediction: a.value };
    case "fault": return { ...s, choice: a.id };
    case "share": return { ...s, share: a.value };
    case "stop": return { ...s, stop: a.value };
    case "run": return { ...s, runs: [...s.runs, experiment(s.choice, s.share, s.stop, s.fixed.includes(s.choice))] };
    case "fix": return canFix(s) ? { ...s, fixed: [...s.fixed, s.choice] } : s;
    case "reset": return init();
  }
}

export interface Score { lost: number; found: number; confirmed: number; nothing: number; reckless: number }
export function score(s: State): Score {
  return {
    lost: s.runs.reduce((n, r) => n + r.lost, 0),
    found: new Set(s.runs.filter((r) => r.learned === "weakness").map((r) => r.fault)).size,
    confirmed: new Set(s.runs.filter((r) => r.learned === "confirmed").map((r) => r.fault)).size,
    nothing: s.runs.filter((r) => r.learned === "nothing").length,
    // the same experiments on everybody, with nobody to stop them
    reckless: s.runs.reduce((n, r) => n + experiment(r.fault, 100, "none", r.fixed).lost, 0),
  };
}

export const CHALLENGES = [
  { id: "slow", text: "Find out whether the design is right about slow recommendations, for fewer than 50 failed checkouts." },
  { id: "cache", text: "The price cache looks fine at 1%. Find the weakness that only a larger share shows." },
  { id: "gateway", text: "Get the card gateway experiment to hold, without a single failed checkout." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  if (id === "slow") return s.runs.some((r) => r.fault === "slow" && r.learned === "weakness" && r.lost < 50);
  if (id === "cache") return s.runs.some((r) => r.fault === "cache" && r.learned === "weakness");
  const g = s.runs.filter((r) => r.fault === "gateway");
  return g.length > 0 && g.every((r) => r.held);
}

export const num = (n: number) => Math.round(n).toLocaleString("en");
export const pct = (x: number) => `${(x * 100).toFixed(1).replace(/\.0$/, "")}%`;

export function takeaway(s: State): string {
  const r = s.runs[s.runs.length - 1];
  if (!r) return "";
  if (r.learned === "nothing") return `${num(r.lost)} customers could not pay so that you could see what you had written down before. Add the second gateway first. Then there is something to find out.`;
  if (r.learned === "weakness") {
    if (r.fault === "cache" && r.share === 100) return "You found the limit of the database with every customer in the experiment. At 50% you would have found it too. The way there is to raise the share in steps and to watch everybody, since an overloaded database is shared.";
    if (r.fault === "cache") return `A larger share found what 1% could not, because the database only gives way under load. It also hurt the ${100 - r.share}% of customers who were not part of the experiment, so watch both groups and raise the share in steps.`;
    const small = experiment(r.fault, 1, "auto", false).lost;
    return r.lost <= small ? `For ${num(r.lost)} failed checkouts you know that the design was wrong. A slow hour of that service would have told you too, with every customer in it.` : `You learned that the design was wrong, for ${num(r.lost)} failed checkouts. At 1% with an automatic stop the same lesson costs ${num(small)}.`;
  }
  if (r.fixed) return "The repair holds, and this time you have seen it hold. Run it again now and then, since the next change can undo it.";
  if (r.fault === "cache") return `It held at ${r.share}%. That says nothing about 100%, where the database gets all the reads. Raise the share.`;
  return "It stayed normal, as written. A guess has become something you have seen, and it cost nothing.";
}
