// Go generics: one piece of code for several types. The reader picks what the code does, how it is
// written and which types use it, and sees what people maintain, what callers write and which
// functions the compiler builds.
//
// After this, the reader can answer: when is a type parameter worth it, and how many versions of my
// generic function does Go build? (When the caller should get its own type back. One version per GC
// shape: all pointers share one, other types share one if their underlying type is the same. Each
// type has a small dictionary with the details.)
//
// Shapes and dictionaries were read from a binary built with Go 1.25 (go tool nm).
// Plain state + a pure step function, so it can be tested without a browser.

export type Job = "return" | "call";
export type Way = "copy" | "iface" | "param";
export type TypeId = "session" | "template" | "plan" | "rate" | "fee" | "cents" | "token";
export interface T { name: string; def: string; shape: string }
const PTR = "go.shape.*uint8", PAIR = "go.shape.struct { Num, Den int64 }";
export const TYPES: Record<TypeId, T> = {
  session: { name: "*Session", def: "pointer", shape: PTR },
  template: { name: "*Template", def: "pointer", shape: PTR },
  plan: { name: "*Plan", def: "pointer", shape: PTR },
  rate: { name: "Rate", def: "struct{ Num, Den int64 }", shape: PAIR },
  fee: { name: "Fee", def: "struct{ Num, Den int64 }", shape: PAIR },
  cents: { name: "Cents", def: "int64", shape: "go.shape.int64" },
  token: { name: "Token", def: "string", shape: "go.shape.string" },
};
export const IDS = Object.keys(TYPES) as TypeId[];

export interface State {
  job: Job;
  way: Way;
  types: TypeId[];
  /** The reader stored a value of the wrong type. */
  wrong: boolean;
  found: { share: boolean; pair: boolean; panic: boolean; enough: boolean };
}
export type Action =
  | { type: "job"; job: Job }
  | { type: "way"; way: Way }
  | { type: "use"; id: TypeId }
  | { type: "wrong" }
  | { type: "reset" };

export interface Fn { name: string; for: TypeId[] }
/** The compiled functions, and which types run them. */
export function compiled(s: State): Fn[] {
  const base = s.job === "return" ? "Get" : "Audit";
  const used = IDS.filter((i) => s.types.includes(i));
  if (used.length === 0) return [];
  if (s.way === "iface") return [{ name: base, for: used }];
  if (s.way === "copy") return used.map((i) => ({ name: base + TYPES[i].name.replace("*", ""), for: [i] }));
  return [...new Set(used.map((i) => TYPES[i].shape))].map((shape) => ({ name: `${base}[${shape}]`, for: used.filter((i) => TYPES[i].shape === shape) }));
}
/** Versions that somebody writes and keeps up to date. */
export const written = (s: State) => (s.way === "copy" ? s.types.length : 1);
/** Places where a caller must turn an any back into its type. */
export const assertions = (s: State) => (s.way === "iface" && s.job === "return" ? s.types.length : 0);
export const dictionaries = (s: State) => (s.way === "param" ? s.types.length : 0);
/** What a compiler that builds one version per type would make, as rustc does. */
export const perType = (s: State) => s.types.length;

export type Fit = "good" | "costly";
/** Does the way fit the job? One written version and no assertions; and nothing generic where an interface is enough. */
export function fit(s: State): Fit {
  if (s.way === "copy") return s.types.length > 1 ? "costly" : "good";
  if (s.way === "iface") return s.job === "return" ? "costly" : "good";
  return s.job === "return" ? "good" : "costly";
}
export type WrongResult = "compile" | "panic" | null;
export const wrongResult = (s: State): WrongResult => (!s.wrong || s.job !== "return" ? null : s.way === "iface" ? "panic" : "compile");

const none = { share: false, pair: false, panic: false, enough: false };
export const init = (): State => ({ job: "return", way: "copy", types: ["session"], wrong: false, found: none });

function judge(s: State): State {
  const f = s.found, has = (...x: TypeId[]) => x.every((i) => s.types.includes(i));
  return {
    ...s, found: {
      share: f.share || (s.way === "param" && has("session", "template", "plan")),
      pair: f.pair || (s.way === "param" && has("rate", "fee")),
      panic: f.panic || wrongResult(s) === "panic",
      enough: f.enough || (s.way === "iface" && s.job === "call" && s.types.length >= 3),
    },
  };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "job": return judge({ ...s, job: a.job, wrong: false });
    case "way": return judge({ ...s, way: a.way, wrong: false });
    case "use": {
      const on = s.types.includes(a.id);
      if (on && s.types.length === 1) return s;
      return judge({ ...s, types: on ? s.types.filter((x) => x !== a.id) : [...s.types, a.id] });
    }
    case "wrong": return s.job === "return" ? judge({ ...s, wrong: true }) : s;
    case "reset": return init();
  }
}
