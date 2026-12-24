// Purpose: after this, the reader can answer: "I add a field to a type. Which of the types made
// from it change, and where does the compiler ask me to do something?"
//
// One insight: a mapped type is a loop over the keys of another type. A new key is in every
// result at once. A version that requires the field points at the code that has to supply it,
// and an optional version stays quiet. The loop covers one level unless it calls itself.
//
// The tests build every recipe as real source, and the TypeScript compiler checks each result
// and each verdict shown here.

export type Mod = "keep" | "add" | "remove";
export interface Recipe { ro: Mod; opt: Mod; val: "same" | "string"; deep: boolean }
export type PresetId = "patch" | "view" | "form";
export const PRESETS: { id: PresetId; label: string; recipe: Recipe }[] = [
  { id: "patch", label: "Patch", recipe: { ro: "keep", opt: "add", val: "same", deep: false } },
  { id: "view", label: "View", recipe: { ro: "add", opt: "keep", val: "same", deep: false } },
  { id: "form", label: "Form", recipe: { ro: "keep", opt: "keep", val: "string", deep: false } },
];

export interface Prop { key: string; ro: boolean; opt: boolean; type: string | Prop[]; fresh?: boolean }
const leaf = (key: string, type: string, extra: Partial<Prop> = {}): Prop => ({ key, ro: false, opt: false, type, ...extra });

/** The source type, before and after the new field. */
export const source = (added: boolean): Prop[] => [
  leaf("id", "string", { ro: true }),
  leaf("url", "string"),
  leaf("note", "string", { opt: true }),
  { key: "retry", ro: false, opt: false, type: [leaf("attempts", "number"), leaf("backoffMs", "number")] },
  ...(added ? [leaf("timeoutMs", "number", { fresh: true })] : []),
];

const apply = (m: Mod, was: boolean): boolean => (m === "keep" ? was : m === "add");

/** The loop: one step for each key. */
export function derive(r: Recipe, props: Prop[]): Prop[] {
  return props.map((p) => {
    const nested = typeof p.type !== "string";
    const type = nested && r.deep ? derive(r, p.type as Prop[]) : r.val === "string" ? "string" : p.type;
    return { ...p, ro: apply(r.ro, p.ro), opt: apply(r.opt, p.opt), type };
  });
}

/** Properties written as TypeScript, one per entry. */
export const propText = (p: Prop): string =>
  `${p.ro ? "readonly " : ""}${p.key}${p.opt ? "?" : ""}: ${typeof p.type === "string" ? p.type : `{ ${p.type.map(propText).join("; ")} }`}`;
export const objectText = (props: Prop[]): string => `{ ${props.map(propText).join("; ")} }`;

const PRE: Record<Mod, string> = { keep: "", add: "readonly ", remove: "-readonly " };
const POST: Record<Mod, string> = { keep: "", add: "?", remove: "-?" };
export function recipeText(r: Recipe): string {
  const flat = r.val === "string" ? "string" : "T[K]";
  return `{ ${PRE[r.ro]}[K in keyof T]${POST[r.opt]}: ${r.deep ? `T[K] extends object ? Out<T[K]> : ${flat}` : flat} }`;
}

/* ---------------- lines of code that use the type ---------------- */

export type LineId = "old" | "one" | "write" | "nestedWrite" | "nestedPatch";
export const LINES: { id: LineId; code: string; says: string }[] = [
  { id: "old", code: "const o: Result = builtBefore;", says: "Use an object built before the field existed" },
  { id: "one", code: 'const o: Result = { url: "https://a.example" };', says: "Send one field only" },
  { id: "write", code: 'result.url = "https://b.example";', says: "Overwrite a property" },
  { id: "nestedWrite", code: "result.retry.attempts = 9;", says: "Overwrite a property inside retry" },
  { id: "nestedPatch", code: "const o: Result = { retry: { attempts: 5 } };", says: "Send one field inside retry" },
];

export interface Verdict { ok: boolean; why: string }
const ok = (why: string): Verdict => ({ ok: true, why });
const no = (why: string): Verdict => ({ ok: false, why });

export function verdict(line: LineId, r: Recipe, added: boolean): Verdict {
  const out = derive(r, source(added));
  const get = (k: string) => out.find((p) => p.key === k)!;
  const needed = (given: string[]) => out.filter((p) => !p.opt && !given.includes(p.key)).map((p) => p.key);
  switch (line) {
    case "old": {
      const miss = needed(["id", "url", "retry", ...(r.opt === "remove" ? ["note"] : [])]);
      if (miss.length) return no(`${miss.join(", ")} is required and missing.`);
      return ok(added ? "timeoutMs is optional here, so nothing asks for it." : "It has every field the type asks for.");
    }
    case "one": {
      const miss = needed(["url"]);
      return miss.length ? no(`${miss.join(", ")} ${miss.length > 1 ? "are" : "is"} required.`) : ok("Every other field is optional.");
    }
    case "write": return get("url").ro ? no("url is read-only.") : ok("url is not read-only.");
    case "nestedWrite": {
      const retry = get("retry");
      if (typeof retry.type === "string") return no("retry is a string now and has no attempts.");
      if (retry.opt) return no("retry may be undefined.");
      const a = retry.type[0];
      if (a.ro) return no("attempts is read-only too.");
      if (a.type === "string") return no("attempts is a string now.");
      return ok(retry.ro ? "Only the property retry is read-only. The object inside is not." : "Nothing is read-only here.");
    }
    case "nestedPatch": {
      const miss = needed(["retry"]);
      if (miss.length) return no(`${miss.join(", ")} ${miss.length > 1 ? "are" : "is"} required.`);
      const t = get("retry").type;
      if (typeof t === "string") return no("retry is a string now.");
      if (t[0].type === "string") return no("attempts is a string now.");
      return t[1].opt ? ok("backoffMs is optional too.") : no("backoffMs is required. The loop stopped at retry.");
    }
  }
}

/** Real source for a recipe. The first line fails to compile unless `derive` is exact. */
export function program(r: Recipe, added: boolean): { head: string; lines: Record<LineId, string> } {
  const old = objectText(derive(r, source(false)));
  return {
    head: [
      `type Endpoint = ${objectText(source(added))};`,
      `type Out<T> = ${recipeText(r)};`,
      "type Result = Out<Endpoint>;",
      "type Same<A, B> = (<X>() => X extends A ? 1 : 2) extends (<X>() => X extends B ? 1 : 2) ? true : false;",
      "type Flat<T> = T extends object ? { [K in keyof T]: Flat<T[K]> } : T;",
      `const same: Same<Flat<Result>, Flat<${objectText(derive(r, source(added)))}>> = true;`,
      `declare const result: Result; declare const builtBefore: ${old};`,
      "export {};",
    ].join("\n"),
    lines: Object.fromEntries(LINES.map((l) => [l.id, `{ ${l.code} }`])) as Record<LineId, string>,
  };
}

/* ---------------- playground state ---------------- */

export type Predict = "none" | "form" | "both";
export const PREDICT_ANSWER: Predict = "form";
export type ChallengeId = "reach" | "asks" | "shallow" | "deep";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "reach", text: "Add timeoutMs and compare your type with the copy written by hand." },
  { id: "asks", text: "Find a version in which the compiler asks for timeoutMs." },
  { id: "shallow", text: "Make every property read-only and still overwrite retry.attempts." },
  { id: "deep", text: "Build a patch that accepts one field inside retry." },
];

export interface State { recipe: Recipe; added: boolean; predict: Predict | null; revealed: boolean; done: ChallengeId[] }
export type Action =
  | { type: "preset"; id: PresetId }
  | { type: "part"; part: Partial<Recipe> }
  | { type: "add"; value: boolean }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const presetOf = (r: Recipe): PresetId | null =>
  PRESETS.find((p) => (Object.keys(r) as (keyof Recipe)[]).every((k) => p.recipe[k] === r[k]))?.id ?? null;

export const init = (): State => ({ recipe: PRESETS[0].recipe, added: false, predict: null, revealed: false, done: [] });

function reached(s: State): ChallengeId[] {
  const out: ChallengeId[] = [];
  if (s.added) out.push("reach");
  if (s.added && !verdict("old", s.recipe, true).ok) out.push("asks");
  if (s.recipe.ro === "add" && verdict("nestedWrite", s.recipe, s.added).ok) out.push("shallow");
  if (verdict("nestedPatch", s.recipe, s.added).ok) out.push("deep");
  return out;
}

export function step(s: State, a: Action): State {
  let n = s;
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "preset": n = { ...s, recipe: PRESETS.find((p) => p.id === a.id)!.recipe }; break;
    case "part": n = { ...s, recipe: { ...s.recipe, ...a.part } }; break;
    case "add": n = { ...s, added: a.value }; break;
  }
  const revealed = n.revealed || (n.added && !verdict("old", n.recipe, true).ok);
  return { ...n, revealed, done: [...new Set([...n.done, ...reached(n)])] };
}
