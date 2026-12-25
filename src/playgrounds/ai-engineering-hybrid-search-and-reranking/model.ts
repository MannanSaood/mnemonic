// After this, the reader can answer: why merge two rankings by place and not by score, and what
// does a reranker add that merging cannot?
// The two rankings were written by hand for 10 passages. Merging and reranking are really computed.

export interface Item { id: string; title: string; /** what a slower model that reads question and passage would say */ fit: number }
export const QUESTION = "My card was declined with E-4012, what now?";
export const ITEMS: Item[] = [
  { id: "A", title: "E-4012: ask your bank to allow online payments", fit: 0.97 },
  { id: "B", title: "List of all error codes, E-4000 to E-4099", fit: 0.35 },
  { id: "C", title: "Your payment did not go through", fit: 0.62 },
  { id: "D", title: "Add or change a card", fit: 0.55 },
  { id: "E", title: "Why banks decline cards", fit: 0.71 },
  { id: "F", title: "Release notes: fixed a crash after E-4012", fit: 0.12 },
  { id: "G", title: "Declined returns", fit: 0.05 },
  { id: "H", title: "Pay by invoice", fit: 0.4 },
  { id: "I", title: "Now shipping to more countries", fit: 0.03 },
  { id: "J", title: "Lost or stolen card", fit: 0.2 },
];
export interface Hit { id: string; score: number }
/** Word search: scores have no upper limit. */
export const WORDS: Hit[] = [["B", 14.2], ["F", 13.8], ["A", 11.9], ["G", 6.1], ["I", 3.2], ["E", 2.9], ["D", 1.4]].map(([id, score]) => ({ id: id as string, score: score as number }));
/** Search by meaning: cosines lie close together. */
export const MEANING: Hit[] = [["E", 0.71], ["C", 0.69], ["D", 0.66], ["A", 0.65], ["J", 0.61], ["H", 0.58], ["G", 0.44]].map(([id, score]) => ({ id: id as string, score: score as number }));
export const BEST = "A";

export type Merge = "words" | "meaning" | "sum" | "places";
const sorted = (m: Map<string, number>): Hit[] => [...m].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
/** Reciprocal rank fusion: each list gives 1 / (k + place). */
export function places(lists: Hit[][], k: number): Hit[] {
  const m = new Map<string, number>();
  for (const l of lists) l.forEach((h, i) => m.set(h.id, (m.get(h.id) ?? 0) + 1 / (k + i + 1)));
  return sorted(m);
}
export function sum(lists: Hit[][]): Hit[] {
  const m = new Map<string, number>();
  for (const l of lists) for (const h of l) m.set(h.id, (m.get(h.id) ?? 0) + h.score);
  return sorted(m);
}
export const DEPTHS = [0, 3, 5, 9] as const;
export interface Setup { merge: Merge; k: number; depth: number }
export function merged(s: Setup): Hit[] {
  return s.merge === "words" ? WORDS : s.merge === "meaning" ? MEANING : s.merge === "sum" ? sum([WORDS, MEANING]) : places([WORDS, MEANING], s.k);
}
/** The slow model orders the first `depth` hits again. The rest keeps its order. */
export function final(s: Setup): Hit[] {
  const m = merged(s), fit = (h: Hit) => ITEMS.find((x) => x.id === h.id)!.fit;
  return [...m.slice(0, s.depth).sort((a, b) => fit(b) - fit(a)), ...m.slice(s.depth)];
}
export const placeOf = (hits: Hit[], id = BEST) => hits.findIndex((h) => h.id === id) + 1;

export interface State extends Setup { merged: boolean; prediction: string | null; ms: number }
export type Action = { type: "predict"; value: string } | { type: "merge"; merge: Merge } | { type: "k"; k: number } | { type: "depth"; depth: number } | { type: "ms"; ms: number } | { type: "reset" };
export const init = (): State => ({ merge: "words", k: 60, depth: 0, merged: false, prediction: null, ms: 8 });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.merged ? s : { ...s, prediction: a.value };
    case "merge": return { ...s, merge: a.merge, merged: s.merged || a.merge === "places" };
    case "k": return { ...s, k: a.k };
    case "depth": return { ...s, depth: a.depth };
    case "ms": return { ...s, ms: Number.isFinite(a.ms) ? Math.min(500, Math.max(0, a.ms)) : s.ms };
    case "reset": return init();
  }
}
