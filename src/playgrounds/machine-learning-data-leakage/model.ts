// After this, the reader can answer: why is the score great in the test and poor in production, and
// how do I find the columns to blame? (Some columns are written after the event they predict. In old
// data they are filled, on the day of the forecast they are empty. Ask of each: is it known then?)
//
// Invented customers from a fixed seed. The model is a real one: it counts how often each column is
// "yes" among leavers and stayers, and ranks customers by what that says (naive Bayes).

export interface Column { id: string; label: string; when: string; leaver: number; stayer: number; live?: [number, number] }
/** Share of "yes" among leavers and stayers in old data. `live`: the same on the day of the forecast. */
export const COLUMNS: Column[] = [
  { id: "monthly", label: "pays monthly", when: "in the contract from day one", leaver: 0.65, stayer: 0.35 },
  { id: "reason", label: "cancel reason filled in", when: "written when the customer cancels", leaver: 0.93, stayer: 0, live: [0, 0] },
  { id: "young", label: "customer for under 6 months", when: "known every day", leaver: 0.5, stayer: 0.25 },
  { id: "invoice", label: "final invoice sent", when: "sent after the last day", leaver: 0.97, stayer: 0.01, live: [0.01, 0.01] },
  { id: "failed", label: "payment failed last month", when: "known on the 1st of each month", leaver: 0.3, stayer: 0.08 },
  { id: "tickets", label: "2 or more support tickets", when: "counted up to the day of the forecast", leaver: 0.35, stayer: 0.14 },
  { id: "logins", label: "no login in the last 30 days", when: "counted today, long after the leavers had gone", leaver: 0.95, stayer: 0.1, live: [0.18, 0.1] },
  { id: "single", label: "uses one feature only", when: "known every day", leaver: 0.5, stayer: 0.3 },
  { id: "offer", label: "got a stay-with-us offer", when: "made in reply to the cancellation", leaver: 0.5, stayer: 0.01, live: [0, 0] },
  { id: "discount", label: "discount ends next month", when: "in the contract", leaver: 0.35, stayer: 0.12 },
];
export const LATE = COLUMNS.filter((c) => c.live).map((c) => c.id);
export const TOP = 100, LEAVERS = 100, GROUP = 1000;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export interface Customer { left: boolean; yes: boolean[] }
/** 1,000 customers of whom 100 leave. `live` fills the columns as they look before anybody has left. */
export function customers(seed: number, live: boolean): Customer[] {
  const next = rng(seed);
  return Array.from({ length: GROUP }, (_, i) => {
    const left = i % (GROUP / LEAVERS) === 3;
    return { left, yes: COLUMNS.map((c) => { const [l, s] = (live && c.live) || [c.leaver, c.stayer]; return next() < (left ? l : s); }) };
  });
}
const TRAIN = [...customers(1, false), ...customers(2, false), ...customers(3, false)];
export const TEST = customers(4, false), LIVE = customers(5, true);

/** For each column, how much a "yes" and a "no" speak for leaving. */
export function learn(used: string[]): { on: number; off: number }[] {
  const bad = TRAIN.filter((c) => c.left), good = TRAIN.filter((c) => !c.left);
  return COLUMNS.map((c, i) => {
    if (!used.includes(c.id)) return { on: 0, off: 0 };
    const b = (bad.filter((x) => x.yes[i]).length + 1) / (bad.length + 2), g = (good.filter((x) => x.yes[i]).length + 1) / (good.length + 2);
    return { on: Math.log(b / g), off: Math.log((1 - b) / (1 - g)) };
  });
}
/** Of the 100 customers with the highest score, how many leave? */
export function hits(used: string[], group: Customer[]): number {
  const w = learn(used);
  return group.map((c) => ({ left: c.left, score: c.yes.reduce((s, y, i) => s + (y ? w[i].on : w[i].off), 0) }))
    .sort((a, b) => b.score - a.score).slice(0, TOP).filter((c) => c.left).length;
}

export interface Try { used: string[]; test: number; live: number }
export interface State { used: string[]; guess: string | null; tries: Try[] }
export type Action = { type: "guess"; value: string } | { type: "toggle"; id: string } | { type: "launch" } | { type: "reset" };
export const init = (): State => ({ used: COLUMNS.map((c) => c.id), guess: null, tries: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.tries.length ? s : { ...s, guess: a.value };
    case "toggle": return { ...s, used: s.used.includes(a.id) ? s.used.filter((x) => x !== a.id) : COLUMNS.map((c) => c.id).filter((x) => x === a.id || s.used.includes(x)) };
    case "launch": return s.used.length ? { ...s, tries: [...s.tries, { used: s.used, test: hits(s.used, TEST), live: hits(s.used, LIVE) }].slice(-5) } : s;
    case "reset": return init();
  }
}
