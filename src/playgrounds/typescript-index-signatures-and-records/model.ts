// Purpose: after this, the reader can answer: "What does my table say about a key it does not
// have, and which type would have told me?"
//
// One insight: Record<string, number> promises a number for every key, so a missing rate becomes
// NaN on an invoice. noUncheckedIndexedAccess and Map admit that a key may be missing. A union of
// known keys goes further and stops the build when a value is missing. Inherited names such as
// "constructor" get past everything that is a plain object with open keys.
//
// The lookups below are real code. The tests also compile and run each version as TypeScript.

export type TableId = "record" | "flag" | "union" | "map";
export interface World { offered: boolean; rated: boolean }
export type Answer = { kind: "total"; total: number } | { kind: "nan" } | { kind: "refused" } | { kind: "build" };

export const NET = 100;
export const TABLES: { id: TableId; type: string; note: string }[] = [
  { id: "record", type: "Record<string, number>", note: "the usual strict settings" },
  { id: "flag", type: "Record<string, number>", note: "with noUncheckedIndexedAccess" },
  { id: "union", type: "Record<Country, number>", note: "the keys are known" },
  { id: "map", type: "Map<string, number>", note: "the keys can be anything" },
];
/** What the compiler says about the shortest version, without any check. */
export const FIRST_TRY: Record<TableId, string | null> = {
  record: null,
  flag: "Object is possibly 'undefined'.",
  union: "Element implicitly has an 'any' type because expression of type 'string' can't be used to index type",
  map: "Object is possibly 'undefined'.",
};
export const MISSING_RATE = "Property 'AT' is missing in type";

const rates = (w: World): Record<string, number> => ({ DE: 0.19, FR: 0.2, ...(w.rated ? { AT: 0.2 } : {}) });
const countries = (w: World): string[] => ["DE", "FR", ...(w.offered ? ["AT"] : [])];
export const EXTRA_RATE = "Object literal may only specify known properties, and 'AT' does not exist in type";
/** The table with known keys compiles only while the rates and the countries are the same. */
export const builds = (id: TableId, w: World): boolean => id !== "union" || w.offered === w.rated;
export const buildError = (w: World): string => (w.offered ? MISSING_RATE : EXTRA_RATE);

export function ask(id: TableId, code: string, w: World): Answer {
  if (!builds(id, w)) return { kind: "build" };
  const table = rates(w);
  let rate: number | undefined;
  if (id === "map") rate = new Map(Object.entries(table)).get(code);
  else if (id === "union") rate = countries(w).includes(code) ? table[code] : undefined;
  else rate = table[code];
  if (id !== "record" && rate === undefined) return { kind: "refused" };
  const total = Math.round(NET * (1 + (rate as number)));
  return Number.isNaN(total) ? { kind: "nan" } : { kind: "total", total };
}

export function useText(id: TableId): string {
  switch (id) {
    case "record": return "return Math.round(net * (1 + VAT[code]));";
    case "flag": return "const rate = VAT[code];\nif (rate === undefined) return null;\nreturn Math.round(net * (1 + rate));";
    case "union": return "if (!isCountry(code)) return null;\nreturn Math.round(net * (1 + VAT[code]));";
    case "map": return "const rate = VAT.get(code);\nif (rate === undefined) return null;\nreturn Math.round(net * (1 + rate));";
  }
}

/** Real source. `naive` is the version without a check, the one FIRST_TRY talks about. */
export function program(id: TableId, w: World, naive = false): string {
  const entries = ["DE: 0.19", "FR: 0.2", ...(w.rated ? ["AT: 0.2"] : [])];
  const list = countries(w).map((c) => `"${c}"`).join(", ");
  const decl = id === "map" ? `const VAT = new Map<string, number>(Object.entries({ ${entries.join(", ")} }));`
    : id === "union" ? `const VAT: Record<Country, number> = { ${entries.join(", ")} };`
    : `const VAT: Record<string, number> = { ${entries.join(", ")} };`;
  const body = naive ? `return Math.round(net * (1 + ${id === "map" ? "VAT.get(code)" : "VAT[code]"}));` : useText(id);
  return [
    `const COUNTRIES = [${list}] as const;`,
    "type Country = (typeof COUNTRIES)[number];",
    "function isCountry(code: string): code is Country { return (COUNTRIES as readonly string[]).includes(code); }",
    decl,
    "function total(net: number, code: string): number | null {",
    ...body.split("\n"),
    "}",
  ].join("\n");
}

export function why(id: TableId, code: string, w: World): string {
  const a = ask(id, code, w);
  if (a.kind === "build") return w.offered ? "The build stops, because AT has no rate." : "The build stops, because AT is not one of the countries.";
  if (a.kind === "total") return "The rate is there.";
  if (a.kind === "refused") return id === "union" ? "It is not one of the countries." : "There is no rate, and the check says so.";
  return code in {} ? "Every plain object has something under this name. It is not a rate." : "undefined went into the sum, and nobody asked.";
}

/* ---------------- playground state ---------------- */

export type Predict = "compile" | "throws" | "nan";
export const PREDICT_ANSWER: Predict = "nan";
export const PRESETS = ["DE", "AT", "de", "constructor"];
export type ChallengeId = "nan" | "build" | "past" | "open";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "nan", text: "Send a customer an invoice over NaN." },
  { id: "build", text: "Open Austria in a way that makes one of the four builds fail." },
  { id: "past", text: "Find a key that gets past the check for undefined." },
  { id: "open", text: "Get 120 for Austria from all four tables." },
];

export interface State extends World { asked: string[]; draft: string; predict: Predict | null; revealed: boolean; done: ChallengeId[] }
export type Action =
  | { type: "draft"; value: string }
  | { type: "ask"; code: string }
  | { type: "offer" }
  | { type: "rate" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const MAX_KEY = 16;
const MAX_ASKED = 5;
export const init = (): State => ({ offered: false, rated: false, asked: [], draft: "", predict: null, revealed: false, done: [] });

export const nans = (id: TableId, s: State): number => s.asked.filter((c) => ask(id, c, s).kind === "nan").length;

function reached(s: State): ChallengeId[] {
  const out: ChallengeId[] = [];
  if (nans("record", s) > 0) out.push("nan");
  if (TABLES.some((t) => !builds(t.id, s))) out.push("build");
  if (nans("flag", s) > 0) out.push("past");
  if (s.asked.includes("AT") && TABLES.every((t) => { const a = ask(t.id, "AT", s); return a.kind === "total" && a.total === 120; })) out.push("open");
  return out;
}

export function step(s: State, a: Action): State {
  let n = s;
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "draft": return { ...s, draft: a.value.slice(0, MAX_KEY) };
    case "ask": {
      const code = a.code.trim().slice(0, MAX_KEY);
      if (!code) return s;
      n = { ...s, draft: "", asked: [code, ...s.asked.filter((c) => c !== code)].slice(0, MAX_ASKED) };
      break;
    }
    case "offer": n = { ...s, offered: !s.offered }; break;
    case "rate": n = { ...s, rated: !s.rated }; break;
  }
  const revealed = n.revealed || nans("record", n) > 0;
  return { ...n, revealed, done: [...new Set([...n.done, ...reached(n)])] };
}
