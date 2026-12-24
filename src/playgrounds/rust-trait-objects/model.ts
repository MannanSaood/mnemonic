// Trait object playground: a shop's list of payment checks, stored three ways.
//
// Purpose. After this, the reader can answer: "How can one list hold values of different types
// and sizes, and how does a call find the right method?" Every slot is the same pair of
// pointers: one to the value, one to the method table of its type. That needs a table to
// exist, so a method that has no single address (a generic one) rules the trait out.
//
// Sizes were measured with rustc 1.90 on a 64-bit machine, table layout included. The layout of
// the table is a detail of the compiler, not a promise of the language.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Kind = "amount" | "country" | "velocity" | "risk";
export type Mode = "one" | "dyn" | "enum";
export type Method = "none" | "plain" | "generic" | "sized";
export type PaymentId = "fine" | "big" | "country" | "tries" | "risky";
export type Guess = "own" | "largest" | "pair";
export const ANSWER: Guess = "pair";
export const SLOT = 16;
export const ENUM_SLOT = 32;
export const MAX_CHECKS = 6;
export const WORD = 8;

export interface Payment { cents: number; country: string; tries: number; risk: number }
export const PAYMENTS: Record<PaymentId, Payment> = {
  fine: { cents: 12_000, country: "DE", tries: 1, risk: 0.1 },
  big: { cents: 90_000, country: "DE", tries: 1, risk: 0.1 },
  country: { cents: 12_000, country: "XX", tries: 1, risk: 0.1 },
  tries: { cents: 12_000, country: "DE", tries: 7, risk: 0.1 },
  risky: { cents: 12_000, country: "DE", tries: 1, risk: 0.9 },
};
export interface Type { name: string; label: string; size: number; hasDrop: boolean; ours: boolean; rule: string; passes: (p: Payment) => boolean }
export const TYPES: Record<Kind, Type> = {
  amount: { name: "AmountLimit", label: "amount", size: 8, hasDrop: false, ours: true, rule: "at most €500", passes: (p) => p.cents <= 50_000 },
  country: { name: "BlockedCountry", label: "country", size: 24, hasDrop: true, ours: true, rule: "not from XX", passes: (p) => p.country !== "XX" },
  velocity: { name: "VelocityLimit", label: "velocity", size: 24, hasDrop: false, ours: true, rule: "at most 3 tries", passes: (p) => p.tries <= 3 },
  risk: { name: "RiskScore", label: "risk", size: 8, hasDrop: false, ours: false, rule: "risk under 0.5", passes: (p) => p.risk < 0.5 },
};

export interface Check { id: number; kind: Kind }
export interface Problem { code: string | null; text: string; why: string }
export interface Hop { slot: number; kind: Kind; method: "passes" | "name"; how: string; blocks: boolean }
export interface Run { hops: Hop[]; lookups: number; blockedBy: Kind | null; skipped: number }
export interface State {
  mode: Mode;
  list: Check[];
  nextId: number;
  method: Method;
  payment: PaymentId;
  guess: Guess | null;
  revealed: boolean;
  run: Run | null;
  runs: number;
  lookups: number;
  done: string[];
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "mode"; mode: Mode }
  | { type: "add"; kind: Kind }
  | { type: "remove"; id: number }
  | { type: "method"; method: Method }
  | { type: "payment"; payment: PaymentId }
  | { type: "run" }
  | { type: "reset" };

export const kinds = (s: Pick<State, "list">): Kind[] => [...new Set(s.list.map((c) => c.kind))];

export function listType(s: Pick<State, "mode" | "list">): string {
  if (s.mode === "dyn") return "Vec<Box<dyn Check>>";
  if (s.mode === "enum") return "Vec<Rule>";
  return `Vec<${s.list.length ? TYPES[s.list[0].kind].name : "_"}>`;
}

/** What the compiler says about this list, or null if it is fine. */
export function problem(s: Pick<State, "mode" | "list" | "method">): Problem | null {
  if (s.mode === "one") {
    const odd = s.list.find((c) => c.kind !== s.list[0].kind);
    if (odd) return { code: "E0308", text: `mismatched types: expected \`${TYPES[s.list[0].kind].name}\`, found \`${TYPES[odd.kind].name}\``, why: "The first element fixes the type of the list. All slots have its size, and all calls go to its method." };
  }
  if (s.mode === "enum" && s.list.some((c) => !TYPES[c.kind].ours))
    return { code: null, text: "Rule has no variant for RiskScore", why: "RiskScore comes from another crate. An enum lists its variants in one place, so you would have to edit Rule and every match on it." };
  if (s.mode === "dyn" && s.method === "generic")
    return { code: "E0038", text: "the trait `Check` is not dyn compatible", why: "because method `record` has generic type parameters. A table has room for one address per method, and record would need one for every type of sink." };
  return null;
}

export const slotSize = (s: Pick<State, "mode" | "list">): number =>
  s.mode === "dyn" ? SLOT : s.mode === "enum" ? ENUM_SLOT : s.list.length ? TYPES[s.list[0].kind].size : 0;

/** The words of one method table, in the order today's compiler lays them out. */
export function table(kind: Kind, method: Method): { word: string; value: string }[] {
  const t = TYPES[kind];
  const rows = [
    { word: "drop", value: t.hasDrop ? "frees its list" : "nothing to do" },
    { word: "size", value: String(t.size) },
    { word: "align", value: "8" },
    { word: "name", value: `${t.name}::name` },
    { word: "passes", value: `${t.name}::passes` },
  ];
  if (method === "plain") rows.push({ word: "describe", value: `${t.name}::describe` });
  return rows;
}

export function trace(s: Pick<State, "mode" | "list" | "payment">): Run {
  const p = PAYMENTS[s.payment];
  const hops: Hop[] = [];
  const how = (kind: Kind, m: string) => s.mode === "dyn" ? `${TYPES[kind].name}'s table, then ${TYPES[kind].name}::${m}`
    : s.mode === "enum" ? `match on the tag, then ${TYPES[kind].name}::${m}` : `straight to ${TYPES[kind].name}::${m}`;
  let blockedBy: Kind | null = null;
  for (let i = 0; i < s.list.length && !blockedBy; i++) {
    const kind = s.list[i].kind;
    const blocks = !TYPES[kind].passes(p);
    hops.push({ slot: i, kind, method: "passes", how: how(kind, "passes"), blocks });
    if (blocks) { blockedBy = kind; hops.push({ slot: i, kind, method: "name", how: how(kind, "name"), blocks }); }
  }
  const visited = hops.filter((h) => h.method === "passes").length;
  return { hops, lookups: s.mode === "dyn" ? hops.length : 0, blockedBy, skipped: s.list.length - visited };
}

export const CHALLENGES = [
  { id: "refused", text: "Put two types in a list of one type and read the error." },
  { id: "mixed", text: "Run a payment through 3 types in one list." },
  { id: "share", text: "Get 4 checks to work with only 2 tables." },
  { id: "open", text: "Use a check that another crate wrote." },
  { id: "method", text: "Break the list by adding a method to the trait, then keep the method and fix it." },
];

export const init = (): State => ({
  mode: "one", list: [{ id: 1, kind: "amount" }, { id: 2, kind: "amount" }], nextId: 3, method: "none", payment: "fine",
  guess: null, revealed: false, run: null, runs: 0, lookups: 0, done: [],
});

function settle(s: State, broke = s.done.includes("broke")): State {
  const p = problem(s);
  const won = [
    p?.code === "E0308" && "refused",
    p?.code === "E0038" && "broke",
    broke && s.mode === "dyn" && s.method === "sized" && !p && "method",
  ].filter((x): x is string => !!x);
  return { ...s, run: null, done: [...new Set([...s.done, ...won])] };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "mode": return settle({ ...s, mode: a.mode });
    case "add": return s.list.length >= MAX_CHECKS ? s : settle({ ...s, list: [...s.list, { id: s.nextId, kind: a.kind }], nextId: s.nextId + 1 });
    case "remove": return settle({ ...s, list: s.list.filter((c) => c.id !== a.id) });
    case "method": return settle({ ...s, method: a.method });
    case "payment": return { ...s, payment: a.payment, run: null };
    case "run": {
      if (s.list.length === 0 || problem(s)) return s;
      const run = trace(s);
      const types = kinds(s).length;
      const won = [
        types >= 3 && "mixed",
        s.mode === "dyn" && s.list.length >= 4 && types === 2 && "share",
        s.mode === "dyn" && s.list.some((c) => !TYPES[c.kind].ours) && "open",
      ].filter((x): x is string => !!x);
      return { ...s, run, runs: s.runs + 1, lookups: s.lookups + run.lookups, revealed: s.revealed || (s.mode === "dyn" && types >= 2), done: [...new Set([...s.done, ...won])] };
    }
    case "reset": return init();
  }
}
