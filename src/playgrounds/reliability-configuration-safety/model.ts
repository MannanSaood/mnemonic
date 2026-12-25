// After this, the reader can answer: which mistakes in a configuration change can a check stop,
// and what decides how far the others get? (A check stops what can be seen in the file or in
// old traffic. The rest is limited by the rollout, and only if each wait is longer than the time
// it takes for the damage to happen and be noticed.)
//
// Simplified: six regions with equal traffic, one change at a time, a fixed time to notice a
// failure and a fixed time to undo the change everywhere.

export const REGIONS = ["Dublin", "Frankfurt", "Virginia", "São Paulo", "Mumbai", "Tokyo"] as const;
export const PER_REGION = 500; // payments per minute in each region
export const UNDO_MIN = 2;
export const WAITS = [1, 5, 15, 30] as const;

export type MistakeId = "key" | "unit" | "bank" | "settle";
export interface Mistake {
  id: MistakeId; name: string; old: string; next: string; story: string;
  /** Share of payments that fail where the change is live. */
  share: number;
  /** Regions the change can hurt, by index. */
  hurts: number[];
  /** Minute on the clock at which the value is first used. */
  usedAt: number;
  caughtBy: "schema" | "replay" | null;
  refusal: string;
}
const ALL = REGIONS.map((_, i) => i);
export const MISTAKES: Mistake[] = [
  { id: "key", name: "Misspelt key", old: '"per_minute": 20000', next: '"per_minuet": 30000', story: "The server ignores the key it does not know, and the missing limit becomes 0. Every payment is refused.", share: 1, hurts: ALL, usedAt: 0, caughtBy: "schema", refusal: "unknown key “per_minuet”" },
  { id: "unit", name: "Wrong unit", old: '"per_minute": 20000', next: '"per_minute": 500', story: "The author meant 500 a second, which is 30000 a minute. 70% of payments are now over the limit.", share: 0.7, hurts: ALL, usedAt: 0, caughtBy: "replay", refusal: "would refuse 70% of yesterday’s payments" },
  { id: "bank", name: "Short timeout", old: '"bank_timeout_ms": 3000', next: '"bank_timeout_ms": 800', story: "Fine in four regions. Banks in São Paulo and Mumbai often take longer than 800 ms, so 30% of payments there fail.", share: 0.3, hurts: [3, 4], usedAt: 0, caughtBy: null, refusal: "" },
  { id: "settle", name: "Used on the hour", old: '"settle_batch": 500', next: '"settle_batch": 50000', story: "Nothing reads this value until the settlement job starts, 20 minutes after the push. Then the job locks the payments table and 40% of payments fail.", share: 0.4, hurts: ALL, usedAt: 20, caughtBy: null, refusal: "" },
];
export const mistake = (id: MistakeId) => MISTAKES.find((m) => m.id === id)!;

export type Shape = "all" | "first" | "each";
export const SHAPE_NAME: Record<Shape, string> = { all: "All at once", first: "One, then the rest", each: "One by one" };
export interface Guards { schema: boolean; replay: boolean; shape: Shape; wait: number; noticeMin: number }

/** Minute at which region i would get the change if nothing goes wrong. */
export const startOf = (g: Guards, i: number) => (g.shape === "all" ? 0 : g.shape === "first" ? (i === 0 ? 0 : g.wait) : i * g.wait);
/** Minutes until a change without a mistake is live everywhere. */
export const goodChangeMin = (g: Guards) => startOf(g, REGIONS.length - 1);

export interface Lane { region: string; start: number | null; failFrom: number | null; end: number; failed: number }
export interface Outcome { stoppedBy: "schema" | "replay" | null; lanes: Lane[]; firstFail: number | null; noticed: number | null; undone: number | null; reached: number; hit: number; failed: number }

export function push(g: Guards, id: MistakeId): Outcome {
  const m = mistake(id);
  if ((m.caughtBy === "schema" && g.schema) || (m.caughtBy === "replay" && g.replay)) {
    return { stoppedBy: m.caughtBy, lanes: REGIONS.map((region) => ({ region, start: null, failFrom: null, end: 0, failed: 0 })), firstFail: null, noticed: null, undone: null, reached: 0, hit: 0, failed: 0 };
  }
  const firstFail = Math.min(...m.hurts.map((i) => Math.max(startOf(g, i), m.usedAt)));
  const noticed = firstFail + g.noticeMin;
  const undone = noticed + UNDO_MIN;
  const lanes = REGIONS.map((region, i): Lane => {
    const s = startOf(g, i);
    if (s >= noticed) return { region, start: null, failFrom: null, end: undone, failed: 0 };
    const failFrom = m.hurts.includes(i) ? Math.max(s, m.usedAt) : null;
    return { region, start: s, failFrom, end: undone, failed: failFrom === null ? 0 : Math.round(PER_REGION * m.share * (undone - failFrom)) };
  });
  return {
    stoppedBy: null, lanes, firstFail, noticed, undone,
    reached: lanes.filter((l) => l.start !== null).length,
    hit: lanes.filter((l) => l.failFrom !== null).length,
    failed: lanes.reduce((n, l) => n + l.failed, 0),
  };
}

export interface State { guards: Guards; mistake: MistakeId; pushed: boolean; prediction: string | null; seen: { guards: Guards; mistake: MistakeId }[] }
export type Action =
  | { type: "predict"; value: string }
  | { type: "push" }
  | { type: "mistake"; id: MistakeId }
  | { type: "set"; patch: Partial<Guards> }
  | { type: "reset" };

export const init = (): State => ({
  guards: { schema: true, replay: false, shape: "each", wait: 1, noticeMin: 3 },
  mistake: "unit", pushed: false, prediction: null, seen: [],
});
const see = (s: State): State => (s.pushed ? { ...s, seen: [...s.seen, { guards: s.guards, mistake: s.mistake }] } : s);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.pushed ? s : { ...s, prediction: a.value };
    case "push": return see({ ...s, pushed: true });
    case "mistake": return see({ ...s, mistake: a.id });
    case "set": return see({ ...s, guards: { ...s.guards, ...a.patch } });
    case "reset": return init();
  }
}

export const LOSS_LIMIT = 2000;
export const TIME_LIMIT = 30;
export const CHALLENGES = [
  { id: "stop", text: "Stop the wrong unit before any region gets it." },
  { id: "slow", text: "Roll out in steps, and still have a mistake fail payments in five or more regions." },
  { id: "all", text: `Keep every one of the four mistakes under ${LOSS_LIMIT.toLocaleString("en")} failed payments, with a good change live everywhere within ${TIME_LIMIT} minutes.` },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  return s.seen.some(({ guards: g, mistake: m }) => {
    const o = push(g, m);
    if (id === "stop") return m === "unit" && o.stoppedBy !== null;
    if (id === "slow") return g.shape !== "all" && o.hit >= 5;
    return goodChangeMin(g) <= TIME_LIMIT && MISTAKES.every((x) => push(g, x.id).failed < LOSS_LIMIT);
  });
}
