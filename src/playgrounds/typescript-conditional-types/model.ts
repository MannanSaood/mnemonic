// Purpose: after this, the reader can answer: "What does a conditional type give for a union, and
// why does [T] extends [X] give something else?"
//
// One insight: T extends X ? A : B with a bare T runs once for each member and joins the results.
// That is the whole trick behind Exclude. Put T in brackets and it runs once for the union as a
// whole, all or nothing. infer names the part that matched, once per run.
//
// The tests build every combination as real source and let the TypeScript compiler compare the
// result shown here with the type it computes.

export type Member = "invoice" | "pInvoice" | "pRefund" | "null";
export type Recipe = "drop" | "unwrap" | "list" | "ask";

export const MEMBERS: Member[] = ["invoice", "pInvoice", "pRefund", "null"];
export const RECIPES: Recipe[] = ["drop", "unwrap", "list", "ask"];

export const NAME: Record<Member, string> = {
  invoice: "Invoice", pInvoice: "Promise<Invoice>", pRefund: "Promise<Refund>", null: "null",
};
const INNER: Partial<Record<Member, string>> = { pInvoice: "Invoice", pRefund: "Refund" };

export const RECIPE: Record<Recipe, { title: string; test: string; yes: string; no: string }> = {
  drop: { title: "Drop null", test: "null", yes: "never", no: "T" },
  unwrap: { title: "Unwrap promises", test: "Promise<infer V>", yes: "V", no: "T" },
  list: { title: "Make a list", test: "unknown", yes: "T[]", no: "never" },
  ask: { title: "Is it null?", test: "null", yes: '"empty"', no: '"value"' },
};

export interface Setup { recipe: Recipe; wrapped: boolean; members: Member[] }

export function recipeText(s: Pick<Setup, "recipe" | "wrapped">): string {
  const r = RECIPE[s.recipe];
  return s.wrapped ? `[T] extends [${r.test}] ? ${r.yes} : ${r.no}` : `T extends ${r.test} ? ${r.yes} : ${r.no}`;
}

/** A union written out. No members is never. */
export const union = (parts: string[]): string => ([...new Set(parts)].join(" | ") || "never");
const array = (parts: string[]): string => (parts.length > 1 ? `(${union(parts)})[]` : `${union(parts)}[]`);

function fits(recipe: Recipe, m: Member): boolean {
  if (recipe === "unwrap") return m in INNER;
  return recipe === "list" ? true : m === "null";
}

/** One evaluation of the condition: what stood in for T, which branch it took, what came out. */
export interface Run { input: string; fits: boolean; infer: string | null; output: string }

function evaluate(recipe: Recipe, ms: Member[]): Run {
  const names = ms.map((m) => NAME[m]);
  const input = union(names);
  const yes = ms.every((m) => fits(recipe, m)); // an empty union fits everything
  const run = (output: string, infer: string | null = null): Run => ({ input, fits: yes, infer, output });
  switch (recipe) {
    case "drop": return run(yes ? "never" : input);
    case "ask": return run(yes ? '"empty"' : '"value"');
    case "list": return run(array(names));
    case "unwrap": {
      if (!yes) return run(input);
      const v = ms.length ? union(ms.map((m) => INNER[m]!)) : "unknown"; // nothing to infer V from
      return run(v, v);
    }
  }
}

export const runs = (s: Setup): Run[] => (s.wrapped ? [evaluate(s.recipe, s.members)] : s.members.map((m) => evaluate(s.recipe, [m])));

/** The type that comes out: the results of all runs, joined. never adds nothing to a union. */
export const result = (s: Setup): string => union(runs(s).map((r) => r.output).filter((o) => o !== "never"));

export const inputText = (s: Setup): string => union(s.members.map((m) => NAME[m]));

/** Real source that compiles only if `result` is exactly the compiler's type. */
export function source(s: Setup): string {
  return [
    "type Invoice = { id: string; cents: number };",
    "type Refund = { id: string; invoiceId: string };",
    "type Same<A, B> = (<X>() => X extends A ? 1 : 2) extends (<X>() => X extends B ? 1 : 2) ? true : false;",
    `type Recipe<T> = ${recipeText(s)};`,
    `const same: Same<Recipe<${inputText(s)}>, ${result(s)}> = true;`,
    "export {};",
  ].join("\n");
}

/* ---------------- playground state ---------------- */

export type Predict = "invoice" | "same" | "never";
export const PREDICT_ANSWER: Predict = "same";
export type ChallengeId = "remove" | "both" | "whole" | "empty";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "remove", text: "Remove null from a union and keep everything else." },
  { id: "both", text: "Unwrap two different promises and leave a third member as it is." },
  { id: "whole", text: "Make the check on the whole union unwrap both promises at once." },
  { id: "empty", text: "Take every member out and get never from Is it null?" },
];

export interface State extends Setup { predict: Predict | null; revealed: boolean; done: ChallengeId[] }
export type Action =
  | { type: "recipe"; value: Recipe }
  | { type: "wrapped"; value: boolean }
  | { type: "toggle"; id: Member }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

function reached(s: Setup): ChallengeId[] {
  const has = (m: Member) => s.members.includes(m);
  const out: ChallengeId[] = [];
  if (s.recipe === "drop" && !s.wrapped && has("null") && s.members.length > 1) out.push("remove");
  if (s.recipe === "unwrap" && has("pInvoice") && has("pRefund")) {
    if (!s.wrapped && s.members.length > 2) out.push("both");
    if (s.wrapped && s.members.length === 2) out.push("whole");
  }
  if (s.recipe === "ask" && !s.wrapped && s.members.length === 0) out.push("empty");
  return out;
}

export const init = (): State => ({ recipe: "drop", wrapped: false, members: ["invoice", "null"], predict: null, revealed: false, done: [] });

export function step(s: State, a: Action): State {
  let n: State = s;
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "recipe": n = { ...s, recipe: a.value }; break;
    case "wrapped": n = { ...s, wrapped: a.value }; break;
    case "toggle": n = { ...s, members: MEMBERS.filter((m) => (m === a.id ? !s.members.includes(m) : s.members.includes(m))) }; break;
  }
  const revealed = n.revealed || (n.wrapped && n.recipe === "drop" && n.members.includes("null") && n.members.length > 1);
  return { ...n, revealed, done: [...new Set([...n.done, ...reached(n)])] };
}
