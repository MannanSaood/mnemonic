// Boundaries playground: cut a billing system into services and send last quarter's changes through.
//
// After this, the reader can answer: "Where should the lines between services go, and how do I know?"
// Core insight: a line is good when changes do not cross it. Features run from the page down to the
// table, so lines between pages, rules and data are crossed by nearly every change. Lines between
// business areas are crossed by few. The list of past changes tells which, and it can change.
//
// The system is a grid. Columns are business areas, rows are technical layers, and a service is a
// block between the cuts. Invented changes, real counting. Pure and deterministic.

export const AREAS = ["Plans", "Invoices", "Payments", "Messages"] as const;
export const LAYERS = ["Pages", "Rules", "Data"] as const;
export type Cell = readonly [area: number, layer: number];
export interface Change { text: string; cells: Cell[] }
const all = (a: number): Cell[] => [[a, 0], [a, 1], [a, 2]];

export type Quarter = "last" | "next";
export const CHANGES: Record<Quarter, Change[]> = {
  last: [
    { text: "Yearly plans", cells: [...all(0), [1, 1], [1, 2]] },
    { text: "Tax number on invoices", cells: all(1) },
    { text: "Refund part of a payment", cells: all(2) },
    { text: "Discount codes", cells: [...all(0), ...all(1)] },
    { text: "New footer on the invoice", cells: [[1, 0]] },
    { text: "Reminders in the customer's language", cells: [[3, 1], [3, 2]] },
    { text: "Pay by direct debit", cells: all(2) },
    { text: "Price by usage", cells: [...all(0), [1, 1], [1, 2]] },
    { text: "Try a failed card again", cells: [[2, 1], [2, 2]] },
    { text: "Turn off some messages", cells: all(3) },
    { text: "Credit notes", cells: all(1) },
    { text: "Warn before a card expires", cells: [[2, 1], [2, 2], [3, 0], [3, 1]] },
  ],
  // The company now tries out prices every week, and invoices have settled.
  next: [
    { text: "Trial of 14 days", cells: all(0) },
    { text: "Trial of 30 days", cells: [[0, 1], [0, 2]] },
    { text: "Prices by country", cells: all(0) },
    { text: "Compare plans side by side", cells: [[0, 0], [0, 1]] },
    { text: "Pause a plan", cells: all(0) },
    { text: "Free plan for schools", cells: all(0) },
    { text: "Plan with a minimum term", cells: [...all(0), [1, 1]] },
    { text: "Invoice as a data file", cells: all(1) },
    { text: "Pay from a phone wallet", cells: all(2) },
    { text: "Chargebacks", cells: all(2) },
    { text: "Messages by SMS", cells: all(3) },
    { text: "Quiet hours for messages", cells: [[3, 1], [3, 2]] },
  ],
};

export interface Cuts {
  /** a line between area i and area i + 1 */
  down: boolean[];
  /** a line between layer i and layer i + 1 */
  across: boolean[];
}
const block = (cuts: boolean[], i: number) => cuts.slice(0, i).filter(Boolean).length;
/** The number of the service that a cell belongs to. */
export const serviceOf = (c: Cuts, [area, layer]: Cell) => block(c.across, layer) * (c.down.filter(Boolean).length + 1) + block(c.down, area);
export const services = (c: Cuts) => (c.down.filter(Boolean).length + 1) * (c.across.filter(Boolean).length + 1);
export const touched = (c: Cuts, change: Change) => [...new Set(change.cells.map((cell) => serviceOf(c, cell)))].sort((a, b) => a - b);

export interface Score {
  /** changes that needed one release of one service */
  alone: number;
  /** the most changes that went through one service */
  busiest: number;
  releases: number;
}
export function score(c: Cuts, q: Quarter): Score {
  const hits = CHANGES[q].map((ch) => touched(c, ch));
  const per = Array.from({ length: services(c) }, (_, s) => hits.filter((h) => h.includes(s)).length);
  return { alone: hits.filter((h) => h.length === 1).length, busiest: Math.max(...per), releases: hits.flat().length };
}

export type Preset = "one" | "layers" | "areas";
export const PRESETS: Record<Preset, Cuts> = {
  one: { down: [false, false, false], across: [false, false] },
  layers: { down: [false, false, false], across: [true, true] },
  areas: { down: [true, true, true], across: [false, false] },
};
export const presetOf = (c: Cuts): Preset | null => (Object.keys(PRESETS) as Preset[]).find((p) => JSON.stringify(PRESETS[p]) === JSON.stringify(c)) ?? null;
export function describe(c: Cuts): string {
  const p = presetOf(c);
  return p === "one" ? "One service" : p === "layers" ? "One service per layer" : p === "areas" ? "One service per area" : `Your ${services(c)} services`;
}

/** The lines that changes cross, with how many cross each. */
export function crossings(q: Quarter): { down: number[]; across: number[] } {
  const spans = (pick: 0 | 1, i: number) => CHANGES[q].filter((ch) => ch.cells.some((c) => c[pick] <= i) && ch.cells.some((c) => c[pick] > i)).length;
  return { down: [0, 1, 2].map((i) => spans(0, i)), across: [0, 1].map((i) => spans(1, i)) };
}

export interface State { cuts: Cuts; quarter: Quarter; picked: number | null; revealed: boolean; prediction: string | null }
export type Action =
  | { type: "preset"; preset: Preset }
  | { type: "down" | "across"; at: number }
  | { type: "pick"; change: number }
  | { type: "quarter"; quarter: Quarter }
  | { type: "predict"; value: string }
  | { type: "reset" };
export const init = (): State => ({ cuts: PRESETS.one, quarter: "last", picked: null, revealed: false, prediction: null });

const cut = (s: State, cuts: Cuts): State => ({ ...s, cuts, revealed: s.revealed || presetOf(cuts) === "layers" });
const flip = (list: boolean[], at: number) => list.map((v, i) => (i === at ? !v : v));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "preset": return cut(s, PRESETS[a.preset]);
    case "down": return cut(s, { ...s.cuts, down: flip(s.cuts.down, a.at) });
    case "across": return cut(s, { ...s.cuts, across: flip(s.cuts.across, a.at) });
    case "pick": return { ...s, picked: s.picked === a.change ? null : a.change };
    case "quarter": return { ...s, quarter: a.quarter, picked: null };
  }
}
