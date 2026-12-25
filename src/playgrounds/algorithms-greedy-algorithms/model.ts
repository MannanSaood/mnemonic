// Break the rule: three greedy rules plan the same day on one load-test rig, and the reader adds
// bookings until a rule loses against the best plan.
//
// After this, the reader can answer: how do I find out that a greedy rule is wrong, and why can
// nobody find such a day for earliest finish?
//
// The best plan is found by trying every choice. For the rule on show, the model names its first
// expensive pick: the one after which the best result is out of reach, and what it pushes out.
// Plain state + a pure step function, so it can be tested without a browser.

export const OPEN = 9, CELLS = 9, CLOSE = OPEN + CELLS, LIMIT = 8;
export const RULES = ["short", "start", "finish"] as const;
export type Rule = (typeof RULES)[number];
export type Goal = "count" | "hours";
export type Prediction = Rule | "none";
/** A request for the rig from hour s up to hour e. */
export interface Booking { id: number; s: number; e: number }

export const RULE_NAME: Record<Rule, string> = { short: "Shortest first", start: "Earliest start", finish: "Earliest finish" };
const KEY: Record<Rule, (b: Booking) => number> = { short: (b) => b.e - b.s, start: (b) => b.s, finish: (b) => b.e };

export const clash = (a: Booking, b: Booking) => a.s < b.e && b.s < a.e;
export const span = (b: Booking) => `${b.s}–${b.e}`;
export const worth = (plan: readonly Booking[], goal: Goal) => (goal === "count" ? plan.length : plan.reduce((n, b) => n + b.e - b.s, 0));

/** The greedy plan, in the order the rule picks. Ties go to the request that came first. */
export function greedy(day: readonly Booking[], rule: Rule): Booking[] {
  const plan: Booking[] = [];
  for (const b of [...day].sort((x, y) => KEY[rule](x) - KEY[rule](y))) if (!plan.some((p) => clash(p, b))) plan.push(b);
  return plan;
}
/** All plans that contain `must`. */
function plans(day: readonly Booking[], must: readonly Booking[] = []): Booking[][] {
  let all: Booking[][] = [[...must]];
  for (const b of day) if (!must.includes(b)) all = all.concat(all.filter((p) => !p.some((x) => clash(x, b))).map((p) => [...p, b]));
  return all;
}
const byStart = (p: Booking[]) => [...p].sort((a, b) => a.s - b.s);
export function best(day: readonly Booking[], goal: Goal, must: readonly Booking[] = []): Booking[] {
  return byStart(plans(day, must).reduce((a, p) => (worth(p, goal) > worth(a, goal) ? p : a)));
}

/**
 * The first pick after which the best result is out of reach, with the best plan that it disturbs
 * least and the bookings of that plan it pushes out. Null when the rule reaches the best result.
 */
export function expensivePick(day: readonly Booking[], rule: Rule, goal: Goal) {
  const picks = greedy(day, rule), top = worth(best(day, goal), goal);
  for (let k = 0; k < picks.length; k++) {
    if (worth(best(day, goal, picks.slice(0, k + 1)), goal) === top) continue;
    const pick = picks[k];
    const out = (p: Booking[]) => p.filter((b) => clash(b, pick));
    const plan = plans(day, picks.slice(0, k)).filter((p) => worth(p, goal) === top).reduce((a, p) => (worth(out(p), goal) < worth(out(a), goal) ? p : a));
    return { pick, plan: byStart(plan), out: byStart(out(plan)) };
  }
  return null;
}
export const loses = (day: readonly Booking[], rule: Rule, goal: Goal) => worth(greedy(day, rule), goal) < worth(best(day, goal), goal);

/** Drop bookings while the rule still loses, so what is left is a small counterexample. */
export function shrink(day: Booking[], rule: Rule, goal: Goal): Booking[] {
  for (const b of day) {
    const less = day.filter((x) => x !== b);
    if (loses(less, rule, goal)) return shrink(less, rule, goal);
  }
  return day;
}

export const DAYS = 1000;
export interface Trial { goal: Goal; lost: Record<Rule, number>; smallest: Partial<Record<Rule, Booking[]>> }
/** Plan 1,000 random days of six bookings with every rule. */
export function trial(goal: Goal, seed: number): { result: Trial; seed: number } {
  const rnd = (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
  const result: Trial = { goal, lost: { short: 0, start: 0, finish: 0 }, smallest: {} };
  for (let d = 0; d < DAYS; d++) {
    const day = Array.from({ length: 6 }, (_, i) => { const len = 1 + rnd(5), s = OPEN + rnd(CELLS - len + 1); return { id: i + 1, s, e: s + len }; });
    for (const r of RULES) {
      if (!loses(day, r, goal)) continue;
      result.lost[r]++;
      const small = shrink(day, r, goal);
      if (small.length < (result.smallest[r]?.length ?? 99)) result.smallest[r] = small;
    }
  }
  return { result, seed };
}

export interface State {
  day: Booking[];
  nextId: number;
  from: number | null; // the first hour of a booking being added
  rule: Rule;
  goal: Goal;
  broken: Partial<Record<Rule, { got: number; top: number; size: number }>>; // for the goal on show, by the reader's own day
  days: number; // days planned with all rules so far
  trial: Trial | null;
  seed: number;
  note: string;
  prediction: Prediction | null;
  revealed: boolean;
}
const START: readonly Booking[] = [{ id: 1, s: 10, e: 13 }, { id: 2, s: 13, e: 16 }, { id: 3, s: 16, e: 18 }];
export const init = (): State => ({
  day: [...START], nextId: 4, from: null, rule: "short", goal: "count", broken: {}, days: 1, trial: null, seed: 7,
  note: "Three requests, no clash. Every rule accepts all of them.", prediction: null, revealed: false,
});

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "hour"; h: number } // press the first hour, then the last hour
  | { type: "remove"; id: number }
  | { type: "rule"; rule: Rule }
  | { type: "goal"; goal: Goal }
  | { type: "random" }
  | { type: "load"; rule: Rule } // put the smallest losing day on the desk
  | { type: "restart" }
  | { type: "reset" };

/** Note every rule that the day on the desk breaks. */
function judge(s: State, note: string): State {
  const broken = { ...s.broken }, top = worth(best(s.day, s.goal), s.goal);
  for (const r of RULES) {
    const got = worth(greedy(s.day, r), s.goal);
    if (got < top && !(broken[r] && broken[r].size <= s.day.length)) broken[r] = { got, top, size: s.day.length };
  }
  const fresh = RULES.filter((r) => broken[r] && !s.broken[r]).map((r) => RULE_NAME[r]);
  return { ...s, broken, days: s.days + 1, revealed: s.revealed || fresh.length > 0, note: fresh.length ? `${note} You broke ${fresh.join(" and ")}.` : note };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "hour": {
      if (a.h < OPEN || a.h >= CLOSE) return s;
      if (s.from === null) return s.day.length >= LIMIT ? { ...s, note: `${LIMIT} requests are the limit. Press one to remove it.` } : { ...s, from: a.h, note: `Starts at ${a.h}. Now press its last hour.` };
      const b = { id: s.nextId, s: Math.min(s.from, a.h), e: Math.max(s.from, a.h) + 1 };
      return judge({ ...s, day: [...s.day, b], nextId: s.nextId + 1, from: null }, `Added ${span(b)}.`);
    }
    case "remove": {
      const b = s.day.find((x) => x.id === a.id);
      return b ? judge({ ...s, day: s.day.filter((x) => x !== b), from: null }, `Removed ${span(b)}.`) : s;
    }
    case "rule": return { ...s, rule: a.rule };
    case "goal": return a.goal === s.goal ? s : judge({ ...s, goal: a.goal, broken: {}, trial: null }, a.goal === "hours" ? "Now the best plan is the one that keeps the rig busy longest." : "Back to counting bookings.");
    case "random": {
      const { result, seed } = trial(s.goal, s.seed);
      return { ...s, trial: result, seed, days: s.days + DAYS, revealed: true, note: `Planned ${DAYS.toLocaleString("en-US")} random days of 6 requests. Each rule is compared with the best plan.` };
    }
    case "load": {
      const day = s.trial?.smallest[a.rule];
      return day ? judge({ ...s, day, nextId: 1 + Math.max(...day.map((b) => b.id)), from: null, rule: a.rule }, `A day with ${day.length} requests where ${RULE_NAME[a.rule].toLowerCase()} loses.`) : s;
    }
    case "restart": return { ...s, day: [...START], nextId: 4, from: null, note: init().note };
    case "reset": return init();
  }
}

const list = (p: readonly Booking[]) => p.map(span).join(" and ");
const amount = (n: number, goal: Goal) => (goal === "hours" ? `${n} ${n === 1 ? "hour" : "hours"}` : `${n} ${n === 1 ? "booking" : "bookings"}`);
/** Why the rule on show won or lost this day. */
export function verdict(s: State): string {
  const bad = expensivePick(s.day, s.rule, s.goal);
  if (!s.day.length) return "No requests yet.";
  if (!bad) return `${RULE_NAME[s.rule]} reaches the best result. No pick cost anything on this day.`;
  return s.goal === "count"
    ? `${span(bad.pick)} was the expensive pick. It brings in 1 booking and pushes out ${bad.out.length} of the best plan, ${list(bad.out)}.`
    : `${span(bad.pick)} was the expensive pick. It brings in ${amount(worth([bad.pick], "hours"), "hours")} and pushes out ${worth(bad.out, "hours")}, ${list(bad.out)}.`;
}

/** The closing sentence, from the reader's own days. */
export function summary(s: State): string {
  if (!s.revealed) return "";
  const parts: string[] = [];
  for (const r of ["short", "start", "finish"] as const) {
    const b = s.broken[r];
    if (b) parts.push(`${RULE_NAME[r]} lost a day of ${b.size} requests: it got ${amount(b.got, s.goal)}, and ${b.top} ${b.top === 1 ? "was" : "were"} possible.`);
  }
  if (s.goal === "hours") parts.push("When hours count, no swap argument protects any of the three rules. A booking that ends early may be worth less than the one it pushes out.");
  else parts.push(`Earliest finish has planned ${s.days.toLocaleString("en-US")} days here and never lost. Its pick ends before every other option, so it can push out at most one booking of a best plan, and it counts as one itself.`);
  return parts.join(" ");
}
