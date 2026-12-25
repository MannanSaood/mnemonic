// Relations playground: which charges are "the same" one?
//
// After this, the reader can answer: "Can I group records by this rule and get the same groups
// every time?"
// Core insight: only an equivalence relation gives groups. "Within 5 seconds of each other" is not
// transitive: A matches B, B matches C, A does not match C. So the job refunds one charge or two,
// depending on the order in which the charges arrive. Grouping by a key cannot do that, because
// equal keys are transitive. The key must still exist for every charge (total), and two different
// purchases must not share one (injective on purchases).
//
// Four charges on one card, all for the same amount. The job keeps the first charge of each group
// it finds and refunds the rest. Pure and deterministic; all 24 arrival orders are played.

export const IDS = ["A", "B", "C", "D"] as const;
export type Id = (typeof IDS)[number];
export const WINDOW = 5, B_MIN = 0, B_MAX = 12;
export type Rule = "window" | "slot" | "chain" | "attempt";
export interface Setup {
  rule: Rule;
  /** When charge B was made, in seconds. The others are fixed. */
  b: number;
  /** Charges C and D come from an old app that sends no attempt id. */
  missing: boolean;
  /** Give a charge without an attempt id a key of its own. */
  own: boolean;
}
/** A and B are one click sent twice. C and D are separate purchases. Only B should be refunded. */
export const PURCHASE: Record<Id, string> = { A: "p1", B: "p1", C: "p2", D: "p3" };
export const at = (id: Id, s: Pick<Setup, "b">) => (id === "A" ? 0 : id === "B" ? s.b : id === "C" ? 8 : 20);
export const attempt = (id: Id, s: Pick<Setup, "missing">) => (s.missing && (id === "C" || id === "D") ? "" : PURCHASE[id]);

const near = (x: Id, y: Id, s: Setup) => Math.abs(at(x, s) - at(y, s)) <= WINDOW;
/** The key of a charge under a rule that has one. */
export function key(id: Id, s: Setup): string | null {
  if (s.rule === "slot") return `slot ${Math.floor(at(id, s) / WINDOW)}`;
  if (s.rule !== "attempt") return null;
  const a = attempt(id, s);
  return a === "" && s.own ? `charge ${id}` : a === "" ? "(empty)" : `attempt ${a}`;
}
/** Does the rule call x and y the same? */
export function same(x: Id, y: Id, s: Setup): boolean {
  if (s.rule === "window") return near(x, y, s);
  if (s.rule !== "chain") return key(x, s) === key(y, s);
  const reached = new Set<Id>([x]);
  for (const r of reached) for (const o of IDS) if (near(r, o, s)) reached.add(o);
  return reached.has(y);
}

/** The job: compare each charge with those already kept; refund it if one of them is the same. */
export function refunds(order: readonly Id[], s: Setup): Id[] {
  const kept: Id[] = [], out: Id[] = [];
  for (const c of order) (kept.some((k) => same(k, c, s)) ? out : kept).push(c);
  return out;
}

export const ORDERS: Id[][] = (function perms(rest: readonly Id[]): Id[][] {
  return rest.length ? rest.flatMap((x) => perms(rest.filter((y) => y !== x)).map((p) => [x, ...p])) : [[]];
})(IDS);
/** How many refunds the job makes, over all arrival orders. */
export function counts(s: Setup): { min: number; max: number } {
  const n = ORDERS.map((o) => refunds(o, s).length);
  return { min: Math.min(...n), max: Math.max(...n) };
}
/** Three charges on which the rule is not transitive, or null. */
export function gap(s: Setup): [Id, Id, Id] | null {
  for (const x of IDS) for (const y of IDS) for (const z of IDS)
    if (same(x, y, s) && same(y, z, s) && !same(x, z, s)) return [x, y, z];
  return null;
}
/** Pairs the rule gets wrong: two purchases merged, or one purchase split. */
export function mistakes(s: Setup): { merged: [Id, Id][]; split: [Id, Id][] } {
  const merged: [Id, Id][] = [], split: [Id, Id][] = [];
  IDS.forEach((x, i) => IDS.slice(i + 1).forEach((y) => {
    const truth = PURCHASE[x] === PURCHASE[y];
    if (same(x, y, s) && !truth) merged.push([x, y]);
    if (!same(x, y, s) && truth) split.push([x, y]);
  }));
  return { merged, split };
}

export const CHALLENGES = [
  { id: "both", text: "With the 5 second rule, get one refund and then two from the same four charges." },
  { id: "split", text: "Move B so that the 5 second slot refunds the wrong charge." },
  { id: "empty", text: "Use the attempt id and make the job treat two unrelated purchases as one." },
  { id: "right", text: "Leave the ids missing, and still refund exactly one charge in every order." },
] as const;
type Done = Record<(typeof CHALLENGES)[number]["id"], boolean>;

export type Prediction = "one" | "two" | "depends";
export interface State extends Setup {
  order: Id[];
  prediction: Prediction | null;
  revealed: boolean;
  /** Refund counts seen under the 5 second rule with B at 4 seconds. */
  seen: number[];
  done: Done;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "feed"; id: Id }
  | { type: "order"; value: readonly Id[] }
  | { type: "clear" }
  | { type: "rule"; value: Rule }
  | { type: "b"; value: number }
  | { type: "missing" }
  | { type: "own" }
  | { type: "reset" };

export const init = (): State => ({
  rule: "window", b: 4, missing: false, own: false, order: [], prediction: null, revealed: false, seen: [],
  done: { both: false, split: false, empty: false, right: false },
});

function score(s: State): State {
  const full = s.order.length === IDS.length, n = refunds(s.order, s).length, m = mistakes(s), c = counts(s);
  const seen = full && s.rule === "window" && s.b === 4 && !s.seen.includes(n) ? [...s.seen, n] : s.seen;
  return {
    ...s, seen, revealed: s.revealed || seen.length === 2,
    done: {
      both: s.done.both || seen.length === 2,
      split: s.done.split || (s.rule === "slot" && m.merged.length > 0),
      empty: s.done.empty || (s.rule === "attempt" && m.merged.length > 0),
      right: s.done.right || (s.rule === "attempt" && s.missing && s.own && c.min === 1 && c.max === 1),
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "feed": return s.order.includes(a.id) ? s : score({ ...s, order: [...s.order, a.id] });
    case "order": return score({ ...s, order: [...a.value] });
    case "clear": return { ...s, order: [] };
    case "rule": return score({ ...s, rule: a.value });
    case "b": return score({ ...s, b: Math.max(B_MIN, Math.min(B_MAX, Math.round(a.value))) });
    case "missing": return score({ ...s, missing: !s.missing });
    case "own": return score({ ...s, own: !s.own });
    case "reset": return init();
  }
}
