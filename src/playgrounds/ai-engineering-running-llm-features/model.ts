// After this, the reader can answer: why does a green dashboard say nothing about the answers,
// why grade by topic, and which gate would have stopped the bad release?
// Five topics with made-up quality before and after a model change. A sample shows the rounded
// expected number of good answers, so there is no luck in it.

export interface Topic { id: string; name: string; share: number; old: number; next: number }
export const TOPICS: Topic[] = [
  { id: "delivery", name: "Delivery", share: 0.40, old: 0.95, next: 0.97 },
  { id: "returns", name: "Returns", share: 0.25, old: 0.93, next: 0.95 },
  { id: "invoices", name: "Invoices", share: 0.15, old: 0.92, next: 0.94 },
  { id: "hours", name: "Opening hours", share: 0.12, old: 0.96, next: 0.98 },
  { id: "warranty", name: "Warranty", share: 0.08, old: 0.90, next: 0.55 },
];
export const total = (which: "old" | "next") => TOPICS.reduce((n, t) => n + t.share * t[which], 0);
export const ENOUGH = 20;
export interface Row { topic: Topic; n: number; old: number; next: number; enough: boolean; fell: boolean }
/** Grades of `size` answers from each release, spread by traffic or evenly over the topics. */
export function grade(size: number, even: boolean): Row[] {
  return TOPICS.map((topic) => {
    const n = Math.max(1, Math.round(size * (even ? 1 / TOPICS.length : topic.share)));
    const old = Math.round(n * topic.old), next = Math.round(n * topic.next);
    return { topic, n, old, next, enough: n >= ENOUGH, fell: (old - next) / n > 0.1 };
  });
}
export type Gate = "none" | "average" | "topic";
export const DROP = 0.03;
/** Does release 12 get through? The gate runs on a large, even set of test cases. */
export function passes(g: Gate): { ok: boolean; why: string } {
  if (g === "none") return { ok: true, why: "Nobody asked. The new model was live in a minute." };
  if (g === "average") return { ok: total("old") - total("next") <= DROP, why: `The total fell by ${((total("old") - total("next")) * 100).toFixed(1)} points. ${DROP * 100} are allowed.` };
  const bad = TOPICS.filter((t) => t.old - t.next > DROP);
  return { ok: bad.length === 0, why: `${bad.map((t) => t.name).join(", ")} fell by ${Math.round((bad[0].old - bad[0].next) * 100)} points. ${DROP * 100} are allowed.` };
}
/** Extra wrong answers a day in the topics that fell. */
export const harm = (perDay: number) => TOPICS.reduce((n, t) => n + Math.max(0, t.old - t.next) * t.share * perDay, 0);

export interface State { live: 11 | 12; graded: boolean; size: number; even: boolean; pick: string | null; gate: Gate; perDay: number; days: number; prediction: string | null }
export type Action = { type: "predict"; value: string } | { type: "switch" } | { type: "grade" } | { type: "size" | "perDay" | "days"; value: number } | { type: "even"; on: boolean } | { type: "pick"; id: string } | { type: "gate"; value: Gate } | { type: "reset" };
export const init = (): State => ({ live: 11, graded: false, size: 50, even: false, pick: null, gate: "none", perDay: 2000, days: 14, prediction: null });
const clamp = (v: number, lo: number, hi: number) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.graded ? s : { ...s, prediction: a.value };
    case "switch": return { ...s, live: 12 };
    case "grade": return s.live === 12 ? { ...s, graded: true } : s;
    case "size": return { ...s, size: clamp(a.value, 20, 500) };
    case "perDay": return { ...s, perDay: clamp(a.value, 0, 10_000_000) };
    case "days": return { ...s, days: clamp(a.value, 0, 365) };
    case "even": return { ...s, even: a.on };
    case "pick": return { ...s, pick: a.id };
    case "gate": return { ...s, gate: a.value };
    case "reset": return init();
  }
}
