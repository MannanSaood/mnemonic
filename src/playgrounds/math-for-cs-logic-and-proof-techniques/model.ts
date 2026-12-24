// Logic playground: a guard on a data export, checked against the access rule it should enforce.
//
// After this, the reader can answer: "I have a rule for who may pass. How do I write the guard
// that refuses everyone else, and how do I know it is right?"
// Core insight: negating a condition flips every part AND swaps && with ||. Keep the && and the
// guard refuses almost nobody. One request that gets the wrong answer disproves the guard; only
// checking every kind of user (here 8) proves it.
//
// Pure and deterministic.

export const VARS = ["staff", "mfa", "suspended"] as const;
export type Var = (typeof VARS)[number];
export type Op = "&&" | "||";
export interface Term { v: Var; neg: boolean }
/** Refuse when the terms are true. `whole` wraps them in !( ... ). */
export interface Guard { terms: Term[]; ops: Op[]; whole: boolean }
export type User = Record<Var, boolean>;

/** All 8 kinds of user, the one the rule allows first. */
export const USERS: User[] = Array.from({ length: 8 }, (_, i) => ({ staff: !(i & 4), mfa: !(i & 2), suspended: !!(i & 1) }));
export const describe = (u: User) => `${u.staff ? "staff" : "customer"}, ${u.mfa ? "MFA" : "no MFA"}, ${u.suspended ? "suspended" : "active"}`;

/** The access rule: staff, with MFA, not suspended. */
export const RULE = "staff && mfa && !suspended";
export const allowed = (u: User) => u.staff && u.mfa && !u.suspended;

/** Evaluate the guard as every language here does: && binds tighter than ||. */
export function refuses(g: Guard, u: User): boolean {
  const vals = g.terms.map((t) => u[t.v] !== t.neg);
  let any = false, run = vals[0];
  g.ops.forEach((op, i) => {
    if (op === "&&") run = run && vals[i + 1];
    else { any = any || run; run = vals[i + 1]; }
  });
  return (any || run) !== g.whole;
}

export function text(g: Guard): string {
  const body = g.terms.map((t, i) => (i ? ` ${g.ops[i - 1]} ` : "") + (t.neg ? "!" : "") + t.v).join("");
  return g.whole ? `!(${body})` : body;
}

export type Outcome = "ok" | "leak" | "lockout";
export function judge(g: Guard, u: User): Outcome {
  const passes = !refuses(g, u);
  return passes === allowed(u) ? "ok" : passes ? "leak" : "lockout";
}
export const count = (g: Guard, o: Outcome) => USERS.filter((u) => judge(g, u) === o).length;
export const wrong = (g: Guard) => count(g, "leak") + count(g, "lockout");

export const mixed = (g: Guard) => g.ops[0] !== g.ops[1];
/** De Morgan: flip every term, swap every joiner, flip the outer !. The meaning does not change. */
export function twin(g: Guard): Guard {
  return {
    terms: g.terms.map((t) => ({ ...t, neg: !t.neg })),
    ops: g.ops.map((o) => (o === "&&" ? "||" : "&&")),
    whole: !g.whole,
  };
}

/** Claims of the form "if P then Q" about the guard. A counterexample has P true and Q false. */
export const CLAIMS = [
  { id: "claim", text: "If the guard lets them in, they have MFA", kind: "the claim", p: (g: Guard, u: User) => !refuses(g, u), q: (_: Guard, u: User) => u.mfa },
  { id: "contra", text: "If they have no MFA, the guard refuses them", kind: "contrapositive", p: (_: Guard, u: User) => !u.mfa, q: (g: Guard, u: User) => refuses(g, u) },
  { id: "converse", text: "If they have MFA, the guard lets them in", kind: "converse", p: (_: Guard, u: User) => u.mfa, q: (g: Guard, u: User) => !refuses(g, u) },
] as const;
export const counterexamples = (id: string, g: Guard) => {
  const c = CLAIMS.find((x) => x.id === id)!;
  return USERS.filter((u) => c.p(g, u) && !c.q(g, u));
};

export type Prediction = "none" | "one" | "six";
export interface State {
  guard: Guard;
  /** Indexes into USERS sent since the guard last changed, in order. */
  sent: number[];
  prediction: Prediction | null;
  /** The starting guard has been checked against all 8. */
  revealed: boolean;
  /** Requests it took to find the first wrong answer, for the latest guard that had one. */
  disprovedIn: number | null;
  /** The first guard proved correct, as text. */
  proof: string | null;
  done: { one: boolean; fix: boolean; twin: boolean };
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "neg"; i: number }
  | { type: "op"; i: number }
  | { type: "whole" }
  | { type: "twin" }
  | { type: "send"; i: number }
  | { type: "all" }
  | { type: "reset" };

/** What the change request produced: the new condition added in the same style. */
export const START: Guard = {
  terms: [{ v: "staff", neg: true }, { v: "mfa", neg: true }, { v: "suspended", neg: false }],
  ops: ["&&", "&&"],
  whole: false,
};
export const init = (): State => ({ guard: START, sent: [], prediction: null, revealed: false, disprovedIn: null, proof: null, done: { one: false, fix: false, twin: false } });

export const CHALLENGES = [
  { id: "one", text: "Disprove a wrong guard with a single request." },
  { id: "fix", text: "Fix the guard, then prove it: all 8 answers match the rule." },
  { id: "twin", text: "Prove a second correct guard that looks different (try De Morgan)." },
] as const;

const same = (a: Guard, b: Guard) => text(a) === text(b);

function sendMany(s: State, ids: number[]): State {
  const fresh = ids.filter((i) => !s.sent.includes(i));
  if (!fresh.length) return s;
  const sent = [...s.sent, ...fresh];
  const first = sent.findIndex((i) => judge(s.guard, USERS[i]) !== "ok");
  const proved = sent.length === USERS.length && first === -1;
  return {
    ...s, sent,
    disprovedIn: first === -1 ? s.disprovedIn : first + 1,
    revealed: s.revealed || (sent.length === USERS.length && same(s.guard, START)),
    proof: s.proof ?? (proved ? text(s.guard) : null),
    done: {
      one: s.done.one || (sent.length === 1 && first === 0),
      fix: s.done.fix || proved,
      twin: s.done.twin || (proved && s.proof !== null && s.proof !== text(s.guard)),
    },
  };
}

export function step(s: State, a: Action): State {
  const edit = (guard: Guard): State => ({ ...s, guard, sent: [] });
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "neg": return edit({ ...s.guard, terms: s.guard.terms.map((t, i) => (i === a.i ? { ...t, neg: !t.neg } : t)) });
    case "op": return edit({ ...s.guard, ops: s.guard.ops.map((o, i) => (i === a.i ? (o === "&&" ? "||" : "&&") : o)) });
    case "whole": return edit({ ...s.guard, whole: !s.guard.whole });
    // Without extra parentheses the swap is only safe when both joiners are the same.
    case "twin": return mixed(s.guard) ? s : edit(twin(s.guard));
    case "send": return sendMany(s, [a.i]);
    case "all": return sendMany(s, USERS.map((_, i) => i));
    case "reset": return init();
  }
}
