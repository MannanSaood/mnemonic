// One change at a time: a settlement report takes 45 minutes and must take 10.
//
// After this, the reader can answer: what do I change first in a slow program, and why do I measure
// after each single change?
//
// The report has five parts. A change makes one part faster or slower, by an amount that the reader
// learns only by measuring. Changes made together are measured together, so the reader sees only the
// sum. Every change that is kept leaves lines in the code. Minutes are made up for this exercise.
// Plain state + a pure step function, so it can be tested without a browser.

export const PARTS = [
  { id: "names", name: "Read the merchant of each payment", min: 27 },
  { id: "fees", name: "Search the fee contract", min: 11.5 },
  { id: "write", name: "Write the file", min: 4 },
  { id: "round", name: "Round amounts", min: 1.5 },
  { id: "sort", name: "Sort the payments", min: 1 },
] as const;
export type Part = (typeof PARTS)[number]["id"];
export const START = PARTS.reduce((s, p) => s + p.min, 0), TARGET = 10;

export interface Change { id: string; name: string; part: Part; factor: number; lines: number; found: string }
// factor: new time of the part / old time
export const CHANGES: Change[] = [
  { id: "bits", name: "Round with bit tricks", part: "round", factor: 0.2, lines: 25, found: "The part is five times faster, and it was small." },
  { id: "batch", name: "Read all merchants in one query", part: "names", factor: 0.05, lines: 6, found: "One query instead of one for each payment." },
  { id: "cache", name: "Keep each payment in a cache", part: "names", factor: 1.15, lines: 40, found: "Slower. No payment is read twice, so the cache never helps." },
  { id: "map", name: "Find contracts in a map", part: "fees", factor: 0.04, lines: 3, found: "One step for each payment instead of a search through the list." },
  { id: "sortown", name: "Write our own sort", part: "sort", factor: 0.9, lines: 60, found: "The library was nearly as fast." },
  { id: "buffer", name: "Write the file in larger pieces", part: "write", factor: 0.6, lines: 4, found: "Fewer and larger writes." },
];
export const change = (id: string) => CHANGES.find((c) => c.id === id)!;

export interface Run { ids: string[]; before: number; after: number } // one measurement
export type Prediction = "44" | "30" | "5";
export interface State { kept: string[]; trial: string[]; measured: boolean; runs: Run[]; prediction: Prediction | null; profile: boolean }
export const init = (): State => ({ kept: [], trial: [], measured: false, runs: [], prediction: null, profile: false });
export type Action =
  | { type: "predict"; value: Prediction } | { type: "profile" } | { type: "toggle"; id: string }
  | { type: "measure" } | { type: "keep" } | { type: "revert" } | { type: "reset" };

export function partTime(part: Part, on: string[]): number {
  return CHANGES.filter((c) => c.part === part && on.includes(c.id)).reduce<number>((t, c) => t * c.factor, PARTS.find((p) => p.id === part)!.min);
}
export const total = (on: string[]) => PARTS.reduce((s, p) => s + partTime(p.id, on), 0);
export const lines = (on: string[]) => on.reduce((s, id) => s + change(id).lines, 0);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.profile ? s : { ...s, prediction: a.value };
    case "profile": return { ...s, profile: true };
    case "toggle":
      if (s.measured || s.kept.includes(a.id) || !CHANGES.some((c) => c.id === a.id)) return s;
      return { ...s, trial: s.trial.includes(a.id) ? s.trial.filter((x) => x !== a.id) : [...s.trial, a.id] };
    case "measure":
      if (!s.trial.length || s.measured) return s;
      return { ...s, measured: true, runs: [...s.runs, { ids: s.trial, before: total(s.kept), after: total([...s.kept, ...s.trial]) }] };
    case "keep": return s.measured ? { ...s, kept: [...s.kept, ...s.trial], trial: [], measured: false } : s;
    case "revert": return s.measured ? { ...s, trial: [], measured: false } : s;
    case "reset": return init();
  }
}

export const min = (m: number) => `${m.toFixed(1)} min`;
/** What a measurement tells you. */
export function verdict(r: Run): string {
  const d = r.before - r.after;
  const diff = d >= 0 ? `${min(d)} less` : `${min(-d)} more`;
  if (r.ids.length > 1) return `${diff} for ${r.ids.length} changes together. Which of them did it? You cannot tell from this run.`;
  return `${diff}. ${change(r.ids[0]).found}`;
}
export function summary(s: State): string {
  if (!s.runs.length) return "";
  const t = total(s.kept), n = s.kept.length;
  const head = `After ${s.runs.length} ${s.runs.length === 1 ? "run" : "runs"} your report takes ${min(t)}, from ${min(START)}, with ${n} ${n === 1 ? "change" : "changes"} and ${lines(s.kept)} more lines to maintain. `;
  if (s.measured) return `${head}Decide whether to keep the last change.`;
  const useless = s.kept.filter((id) => total(s.kept.filter((x) => x !== id)) - t < 1.3);
  if (t <= TARGET) {
    return useless.length
      ? `${head}The target of ${TARGET} is met. ${useless.length === 1 ? "One change" : `${useless.length} changes`} that you kept ${useless.length === 1 ? "brings" : "bring"} less than 1.3 minutes each and ${lines(useless)} lines in all. Would you miss ${useless.length === 1 ? "it" : "them"}?`
      : `${head}The target of ${TARGET} is met, so stop here. The other changes would add code and save little.`;
  }
  const big = PARTS.map((p) => ({ p, t: partTime(p.id, s.kept) })).reduce((a, b) => (b.t > a.t ? b : a));
  return `${head}The largest part is now "${big.p.name.toLowerCase()}" with ${min(big.t)}. Look there next.`;
}
