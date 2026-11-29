// State machine playground: a card payment for a $100 order, modelled as states and transitions,
// checked against an invariant by happy-path tests and by exhaustive breadth-first exploration.
//
// After this, the reader can answer: "My tests pass. Does that mean no run of this machine can reach
// a bad state, and if not, what does?"
// Core insight: tests check the few paths someone wrote down. Safety is a claim about every reachable
// state. Exploring every reachable state (a model checker), or proving that the start state is safe
// and every transition keeps the invariant (the invariant principle), covers every run, including
// the four-event retry that refunds $100 on a $50 capture. The shipped payment service passes all
// four lifecycle tests while two guards break "refunded never exceeds captured".
//
// Pure and deterministic: a tiny finite model, amounts in steps of $50.

export type Status = "created" | "authorised" | "captured" | "cancelled";
export const STATUSES: Status[] = ["created", "authorised", "captured", "cancelled"];
export interface Pay { status: Status; captured: number; refunded: number }
export const START: Pay = { status: "created", captured: 0, refunded: 0 };
/** The order total, which is also the authorised amount. */
export const ORDER = 100;
/** Exploration stops after this many events, in case the machine keeps producing new states. */
export const MAX_DEPTH = 8;
/** Amounts the "all states" universe ranges over, used by the one-step (inductive) check. */
export const AMOUNTS = [0, 50, 100, 150, 200];

export type EventId = "authorise" | "capture50" | "capture100" | "refund50" | "refund100" | "cancel";
export const EVENTS: { id: EventId; label: string }[] = [
  { id: "authorise", label: "authorise $100" },
  { id: "capture50", label: "capture $50" },
  { id: "capture100", label: "capture $100" },
  { id: "refund50", label: "refund $50" },
  { id: "refund100", label: "refund $100" },
  { id: "cancel", label: "cancel order" },
];
export const eventLabel = (e: EventId) => EVENTS.find((x) => x.id === e)!.label;

/** Two lines of the service the reader can switch between the shipped and the fixed version. */
export type Version = "shipped" | "fixed";
export interface Guards { refund: Version; cancel: Version }
export const SHIPPED: Guards = { refund: "shipped", cancel: "shipped" };
export const FIXED: Guards = { refund: "fixed", cancel: "fixed" };

/** One transition. Returns null when the guard refuses the event in this state. */
export function apply(g: Guards, s: Pay, e: EventId): Pay | null {
  switch (e) {
    case "authorise":
      return s.status === "created" ? { ...s, status: "authorised" } : null;
    case "capture50":
    case "capture100": {
      const amt = e === "capture50" ? 50 : 100;
      if (s.status !== "authorised" && s.status !== "captured") return null;
      if (s.captured + amt > ORDER) return null;
      return { ...s, status: "captured", captured: s.captured + amt };
    }
    case "refund50":
    case "refund100": {
      const amt = e === "refund50" ? 50 : 100;
      if (s.status !== "captured") return null;
      // shipped: each refund is checked on its own; fixed: against what is left to refund.
      const ok = g.refund === "shipped" ? amt <= s.captured : s.refunded + amt <= s.captured;
      return ok ? { ...s, refunded: s.refunded + amt } : null;
    }
    case "cancel": {
      if (s.status !== "authorised" && s.status !== "captured") return null;
      // shipped: refunds everything captured; fixed: refunds only what is not refunded yet.
      const back = g.cancel === "shipped" ? s.captured : Math.max(0, s.captured - s.refunded);
      return { ...s, status: "cancelled", refunded: s.refunded + back };
    }
  }
}

export type InvId = "money" | "cap" | "total" | "strong";
export const INVARIANTS: { id: InvId; text: string; note: string }[] = [
  { id: "money", text: "refunded ≤ captured", note: "We never give back more than we took." },
  { id: "cap", text: "captured ≤ $100", note: "We never take more than the customer authorised." },
  { id: "total", text: "refunded ≤ $100", note: "Refunds never exceed the order total." },
  { id: "strong", text: "refunded ≤ captured ≤ $100", note: "The first two together." },
];
export const invText = (i: InvId) => INVARIANTS.find((x) => x.id === i)!.text;

export function holds(inv: InvId, s: Pay): boolean {
  switch (inv) {
    case "money": return s.refunded <= s.captured;
    case "cap": return s.captured <= ORDER;
    case "total": return s.refunded <= ORDER;
    case "strong": return s.refunded <= s.captured && s.captured <= ORDER;
  }
}

export const key = (s: Pay) => `${s.status}:${s.captured}:${s.refunded}`;

/** The four lifecycle tests the team wrote: the happy paths from the product spec. */
export const TESTS: { name: string; events: EventId[] }[] = [
  { name: "Ship and refund in full", events: ["authorise", "capture100", "refund100"] },
  { name: "Split shipment, one item returned", events: ["authorise", "capture50", "capture50", "refund50"] },
  { name: "Cancel before shipping", events: ["authorise", "cancel"] },
  { name: "Cancel after shipping", events: ["authorise", "capture100", "cancel"] },
];

export interface TestRun { name: string; passed: boolean; end: Pay }
/** Run the scripted tests; check the invariant after every event. */
export function runTests(g: Guards, inv: InvId) {
  const visited = new Set<string>([key(START)]);
  let transitions = 0;
  const runs: TestRun[] = TESTS.map((t) => {
    let s = START, passed = holds(inv, s);
    for (const e of t.events) {
      const n = apply(g, s, e);
      if (!n) { passed = false; break; }
      transitions++;
      s = n;
      visited.add(key(s));
      if (!holds(inv, s)) passed = false;
    }
    return { name: t.name, passed, end: s };
  });
  return { runs, visited, transitions, passed: runs.filter((r) => r.passed).length };
}

export interface Node { s: Pay; depth: number; parent: string | null; via: EventId | null; bad: boolean }
export interface Exploration {
  nodes: Map<string, Node>;
  layers: string[][]; // keys by depth, in discovery order
  transitions: number[]; // cumulative enabled transitions checked after finishing each layer
  violation: { key: string; path: { event: EventId; s: Pay }[] } | null;
  bounded: boolean; // stopped at MAX_DEPTH with states still unexplored
}

/** Breadth-first search over reachable states. Stops at the first state that breaks `inv` (pass null to explore everything). */
export function explore(g: Guards, inv: InvId | null): Exploration {
  const nodes = new Map<string, Node>();
  const startBad = inv ? !holds(inv, START) : false;
  nodes.set(key(START), { s: START, depth: 0, parent: null, via: null, bad: startBad });
  const layers: string[][] = [[key(START)]];
  const transitions: number[] = [0];
  let count = 0;
  let violation: Exploration["violation"] = startBad ? { key: key(START), path: [] } : null;
  let bounded = false;
  let frontier = [key(START)];
  while (frontier.length && !violation) {
    const depth = layers.length;
    if (depth > MAX_DEPTH) { bounded = true; break; }
    const next: string[] = [];
    outer: for (const k of frontier) {
      const cur = nodes.get(k)!;
      for (const { id } of EVENTS) {
        const n = apply(g, cur.s, id);
        if (!n) continue;
        count++;
        const nk = key(n);
        if (nodes.has(nk)) continue;
        const bad = inv ? !holds(inv, n) : false;
        nodes.set(nk, { s: n, depth, parent: k, via: id, bad });
        next.push(nk);
        if (bad) { violation = { key: nk, path: pathTo(nodes, nk) }; break outer; }
      }
    }
    if (next.length) { layers.push(next); transitions.push(count); }
    else transitions[transitions.length - 1] = count;
    frontier = next;
  }
  return { nodes, layers, transitions, violation, bounded };
}

function pathTo(nodes: Map<string, Node>, k: string) {
  const out: { event: EventId; s: Pay }[] = [];
  let cur = nodes.get(k)!;
  while (cur.parent !== null) {
    out.unshift({ event: cur.via!, s: cur.s });
    cur = nodes.get(cur.parent)!;
  }
  return out;
}

/** Every state you can write down with these amounts, reachable or not. */
export function universe(): Pay[] {
  const out: Pay[] = [];
  for (const status of STATUSES) for (const captured of AMOUNTS) for (const refunded of AMOUNTS) out.push({ status, captured, refunded });
  return out;
}

export interface StepCheck {
  base: boolean; // the invariant holds in the start state
  pairs: number; // (state where it holds, enabled event) pairs checked
  fail: { from: Pay; event: EventId; to: Pay; reachable: boolean } | null;
}

/**
 * The invariant principle, checked directly: does the start state satisfy the invariant, and does
 * every transition from every state that satisfies it lead to a state that still satisfies it?
 * Reachable failures are reported before unreachable ones.
 */
export function inductive(g: Guards, inv: InvId): StepCheck {
  const reach = explore(g, null).nodes;
  const states = universe().sort((a, b) => Number(reach.has(key(b))) - Number(reach.has(key(a))));
  let pairs = 0;
  for (const s of states) {
    if (!holds(inv, s)) continue;
    for (const { id } of EVENTS) {
      const n = apply(g, s, id);
      if (!n) continue;
      pairs++;
      if (!holds(inv, n)) return { base: holds(inv, START), pairs, fail: { from: s, event: id, to: n, reachable: reach.has(key(s)) } };
    }
  }
  return { base: holds(inv, START), pairs, fail: null };
}

export const CHALLENGES = [
  { id: "tests", text: "Run the four lifecycle tests." },
  { id: "findRun", text: "Find a run the tests missed that refunds more than was captured." },
  { id: "second", text: "Fix the refund guard, explore again and find the second bug." },
  { id: "prove", text: "Explore every reachable state of a version where none is bad." },
  { id: "notInductive", text: "Find an invariant that holds in every reachable state but that one transition can still break." },
] as const;
export type ChallengeId = (typeof CHALLENGES)[number]["id"];

export interface State {
  g: Guards;
  inv: InvId;
  ranTests: boolean;
  shown: number; // layers of the exploration revealed; 0 = not run
  prediction: string | null;
  sawViolation: boolean; // revealed the shipped counterexample for "refunded ≤ captured"
  done: Record<ChallengeId, boolean>;
}

export type Action =
  | { type: "tests" }
  | { type: "layer" }
  | { type: "all" }
  | { type: "toggle"; line: "refund" | "cancel" }
  | { type: "inv"; inv: InvId }
  | { type: "predict"; value: string }
  | { type: "reset" };

export function init(): State {
  return {
    g: SHIPPED, inv: "money", ranTests: false, shown: 0, prediction: null, sawViolation: false,
    done: { tests: false, findRun: false, second: false, prove: false, notInductive: false },
  };
}

/** The exploration has been revealed to its end (violation found, frontier empty or bound hit). */
export const finished = (s: State) => s.shown > 0 && s.shown >= explore(s.g, s.inv).layers.length;

function score(s: State): State {
  const d = { ...s.done };
  let saw = s.sawViolation;
  if (s.ranTests) d.tests = true;
  if (finished(s)) {
    const x = explore(s.g, s.inv);
    if (x.violation) {
      const last = x.violation.path[x.violation.path.length - 1]?.event;
      if (s.g.refund === "shipped" && (last === "refund50" || last === "refund100")) { d.findRun = true; if (s.inv === "money") saw = true; }
      if (s.g.refund === "fixed" && s.g.cancel === "shipped" && last === "cancel") d.second = true;
    } else if (!x.bounded) {
      d.prove = true;
      const ind = inductive(s.g, s.inv);
      if (ind.fail && !ind.fail.reachable) d.notInductive = true;
    }
  }
  return { ...s, sawViolation: saw, done: d };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "predict":
      return s.prediction ? s : { ...s, prediction: a.value };
    case "tests":
      return score({ ...s, ranTests: true });
    case "layer":
      return score({ ...s, shown: Math.min(s.shown + 1, explore(s.g, s.inv).layers.length) });
    case "all":
      return score({ ...s, shown: explore(s.g, s.inv).layers.length });
    case "toggle": {
      const g = { ...s.g, [a.line]: s.g[a.line] === "shipped" ? "fixed" : "shipped" };
      return score({ ...s, g, shown: 0 });
    }
    case "inv":
      return score({ ...s, inv: a.inv, shown: 0 });
  }
}
