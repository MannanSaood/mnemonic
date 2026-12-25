// Purpose: after this, the reader can answer "what will the merge do with this line, and does a
// merge without conflicts mean that the result works?"
// Insight: the base tells who changed something. Git merges text and knows nothing about meaning.

export type Side = "ours" | "theirs";
export type Verdict = "same" | "ours" | "theirs" | "conflict" | "unknown";
export interface Setting { key: string; values: string[] }
export const SETTINGS: Setting[] = [
  { key: "timeout", values: ["5s", "8s", "20s"] },
  { key: "retries", values: ["3", "4", "0"] },
  { key: "region", values: ["eu", "us"] },
  { key: "log", values: ["info", "debug"] },
];

/** The rule for one part. Without a base, any difference is a question. */
export function decide<T>(base: T | undefined, ours: T, theirs: T): { verdict: Verdict; value: T | null } {
  if (ours === theirs) return { verdict: "same", value: ours };
  if (base === undefined) return { verdict: "unknown", value: null };
  if (ours === base) return { verdict: "theirs", value: theirs };
  if (theirs === base) return { verdict: "ours", value: ours };
  return { verdict: "conflict", value: null };
}

// ---------------------------------------------------------------- part two: a clean merge that breaks

/** Three blocks of a small program. "" means the block is not there. */
export const PROGRAM = {
  base: ["def fee(order): return order.total * 0.02", "invoice.fee = fee(order)", ""],
  ours: ["def service_fee(order): return order.total * 0.02", "invoice.fee = service_fee(order)", ""],
  theirs: ["def fee(order): return order.total * 0.02", "invoice.fee = fee(order)", "refund.fee = fee(order)"],
};
export const mergeProgram = () => PROGRAM.base.map((b, i) => decide(b, PROGRAM.ours[i], PROGRAM.theirs[i]));
/** Run it: every function that is called must be defined. */
export function runProgram(lines: string[]): { ok: boolean; line: number; error: string } {
  const defined = lines.flatMap((l) => l.match(/^def (\w+)\(/)?.[1] ?? []);
  const called = lines.map((l) => l.match(/= (\w+)\(/)?.[1]);
  const line = called.findIndex((f) => f !== undefined && !defined.includes(f));
  return line < 0 ? { ok: true, line, error: "" } : { ok: false, line, error: `NameError: name '${called[line]}' is not defined` };
}

export type Prediction = "ours" | "theirs" | "conflict";
export interface State {
  ours: number[]; theirs: number[]; // index into values; 0 is the base value
  useBase: boolean;
  merged: boolean;
  program: "apart" | "merged" | "ran" | "fixed";
  seenOneSided: boolean;
  prediction: Prediction | null;
}
export type Action =
  | { type: "change"; side: Side; at: number }
  | { type: "base" } | { type: "merge" }
  | { type: "mergeProgram" } | { type: "run" } | { type: "fix" }
  | { type: "predict"; value: Prediction } | { type: "reset" };

export const init = (): State => ({ ours: [0, 0, 0, 0], theirs: [0, 0, 0, 0], useBase: true, merged: false, program: "apart", seenOneSided: false, prediction: null });

export const rows = (s: State) => SETTINGS.map((x, i) => ({ key: x.key, base: x.values[0], ours: x.values[s.ours[i]], theirs: x.values[s.theirs[i]], ...decide(s.useBase ? x.values[0] : undefined, x.values[s.ours[i]], x.values[s.theirs[i]]) }));
export const counts = (s: State) => {
  const r = rows(s);
  return { changed: r.filter((x) => x.ours !== x.base || x.theirs !== x.base).length, asked: r.filter((x) => x.verdict === "conflict" || x.verdict === "unknown").length, oneSided: r.filter((x) => (x.ours === x.base) !== (x.theirs === x.base)).length };
};
export const programLines = (s: State): string[] => {
  const lines = mergeProgram().map((m) => m.value ?? "");
  return s.program === "fixed" ? lines.map((l, i) => (i === 2 ? l.replace("= fee(", "= service_fee(") : l)) : lines;
};

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "change": return { ...s, [a.side]: s[a.side].map((v, i) => (i === a.at ? (v + 1) % SETTINGS[i].values.length : v)) };
    case "base": return { ...s, useBase: !s.useBase };
    case "merge": return { ...s, merged: true, seenOneSided: s.seenOneSided || (s.useBase && rows(s).some((r) => r.verdict === "theirs")) };
    case "mergeProgram": return s.program === "apart" ? { ...s, program: "merged" } : s;
    case "run": return s.program === "merged" ? { ...s, program: "ran" } : s;
    case "fix": return s.program === "ran" ? { ...s, program: "fixed" } : s;
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
