// After this, the reader can answer: why can 20 documents give worse answers than one, or even
// none, and what does the extra text cost?
// All rates and token counts are the published results of "Lost in the Middle" (arXiv 2307.03172,
// tables 1, 2, 3 and 5 to 7), a test from 2023. Nothing here is estimated.

export type ModelId = "a" | "b" | "c";
export type Docs = "0" | "1" | "10" | "20" | "30";
/** Measured places of the right document, counted from 1. */
export const PLACES: Record<Docs, number[]> = { "0": [], "1": [1], "10": [1, 5, 10], "20": [1, 5, 10, 15, 20], "30": [1, 5, 10, 15, 20, 25, 30] };
interface Recorded { name: string; none: number; only: number; rates: Record<"10" | "20" | "30", number[]>; tokens: Record<Docs, number> }
const SHARED = { "0": 15.3, "1": 156, "10": 1475.6, "20": 2946.2, "30": 4419.2 };
export const MODELS: Record<ModelId, Recorded> = {
  a: { name: "GPT-3.5-Turbo (16K)", none: 56, only: 88.6, rates: { "10": [76.9, 61, 62.5], "20": [75.7, 57.3, 54.1, 55.4, 63.1], "30": [73.4, 55.1, 50.5, 50.9, 51.8, 54.9, 63.7] }, tokens: SHARED },
  b: { name: "LongChat-13B (16K)", none: 35, only: 83.4, rates: { "10": [72.1, 58.9, 58.5], "20": [68.6, 57.4, 55.3, 52.5, 55], "30": [66.9, 54.8, 52.5, 52.9, 52.2, 51.3, 55.1] }, tokens: { "0": 55.6, "1": 219.7, "10": 1749.9, "20": 3464.6, "30": 5181.9 } },
  c: { name: "Claude-1.3", none: 48.3, only: 76.1, rates: { "10": [62.9, 58.3, 59.7], "20": [59.9, 55.9, 56.8, 57.2, 60.1], "30": [59.1, 55.1, 54.8, 55.7, 56.4, 56.2, 59.9] }, tokens: SHARED },
};
/** Share of right answers, in percent. */
export function rate(m: ModelId, docs: Docs, place: number): number {
  if (docs === "0") return MODELS[m].none;
  if (docs === "1") return MODELS[m].only;
  return MODELS[m].rates[docs][PLACES[docs].indexOf(place)];
}
/** Price of the input for a month, in the reader's currency. */
export const cost = (m: ModelId, docs: Docs, perDay: number, price: number) => MODELS[m].tokens[docs] * perDay * 30 * price / 1e6;

export interface State { model: ModelId; docs: Docs; place: number; asked: boolean; prediction: string | null; perDay: number; price: number }
export type Action = { type: "predict"; value: string } | { type: "ask" } | { type: "model"; model: ModelId } | { type: "docs"; docs: Docs } | { type: "place"; place: number } | { type: "num"; name: "perDay" | "price"; value: number } | { type: "reset" };
export const init = (): State => ({ model: "a", docs: "20", place: 10, asked: false, prediction: null, perDay: 10000, price: 1 });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.asked ? s : { ...s, prediction: a.value };
    case "ask": return { ...s, asked: true };
    case "model": return { ...s, model: a.model };
    case "docs": { const p = PLACES[a.docs]; return { ...s, docs: a.docs, place: p.includes(s.place) ? s.place : p[Math.floor(p.length / 2)] ?? 0 }; }
    case "place": return PLACES[s.docs].includes(a.place) ? { ...s, place: a.place } : s;
    case "num": return { ...s, [a.name]: Number.isFinite(a.value) ? Math.min(1e7, Math.max(0, a.value)) : 0 };
    case "reset": return init();
  }
}
