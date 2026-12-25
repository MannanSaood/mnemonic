// Purpose: after this, the reader can answer "why is this flex item as wide as it is, and when do I need grid?"
// Insight: flex starts from each item's own size and shares only what is left. Grid starts from tracks
// that belong to the container, so all rows line up.
//
// The rows on the page are real. The model repeats the browser's sums (items may shrink to zero), and the
// view shows both numbers side by side.

export const GAP = 8;
export interface Item { name: string; own: number; grow: number; shrink: number }
export type Basis = "own" | "zero";
export interface Sum { width: number; gaps: number; started: number; free: number; parts: number[]; sizes: number[] }

/** The flex sums, with items that hit zero frozen there and the rest shared again. */
export function flex(width: number, items: { basis: number; grow: number; shrink: number }[]): Sum {
  const gaps = GAP * (items.length - 1), started = items.reduce((s, i) => s + i.basis, 0);
  const free = width - gaps - started;
  const weight = (i: number) => (free > 0 ? items[i].grow : items[i].shrink * items[i].basis);
  const frozen = new Set<number>();
  let sizes = items.map((i) => i.basis);
  for (let round = 0; round < items.length; round++) {
    const open = items.map((_, i) => i).filter((i) => !frozen.has(i) && weight(i) > 0);
    const total = open.reduce((s, i) => s + weight(i), 0);
    if (!total) break;
    const left = width - gaps - items.reduce((s, it, i) => s + (frozen.has(i) ? 0 : it.basis), 0);
    sizes = items.map((it, i) => (frozen.has(i) ? 0 : open.includes(i) ? it.basis + (left * weight(i)) / total : it.basis));
    const below = open.filter((i) => sizes[i] < 0);
    if (!below.length) break;
    below.forEach((i) => { frozen.add(i); sizes[i] = 0; });
  }
  return { width, gaps, started, free, parts: sizes.map((x, i) => x - items[i].basis), sizes };
}

/** Columns of repeat(auto-fill, minmax(least, 1fr)). */
export function columns(width: number, least: number): { n: number; each: number } {
  const n = Math.max(1, Math.floor((width + GAP) / (least + GAP)));
  return { n, each: (width - GAP * (n - 1)) / n };
}

/** How many different left edges the cards have: the fewer, the better they line up. */
export const edges = (lefts: number[]): number => {
  const seen: number[] = [];
  for (const x of lefts) if (!seen.some((y) => Math.abs(x - y) < 2)) seen.push(x);
  return seen.length;
};

export type Prediction = "equal" | "own" | "big";
export interface State {
  width: number;
  items: Item[];
  basis: Basis;
  board: "flex" | "grid";
  boardWidth: number;
  /** what the reader has seen on the dashboard: different left edges for each way */
  seen: { flex: number | null; grid: number | null };
  prediction: Prediction | null;
  revealed: boolean;
}
export const init = (): State => ({
  width: 276,
  items: [{ name: "Stock", own: 40, grow: 0, shrink: 1 }, { name: "Sales", own: 100, grow: 0, shrink: 1 }, { name: "Orders", own: 60, grow: 0, shrink: 1 }],
  basis: "own", board: "flex", boardWidth: 290, seen: { flex: null, grid: null }, prediction: null, revealed: false,
});
export const sum = (s: State, width = s.width) => flex(width, s.items.map((i) => ({ basis: s.basis === "own" ? i.own : 0, grow: i.grow, shrink: i.shrink })));

export type Action =
  | { type: "width"; width: number }
  | { type: "grow"; i: number; by: -1 | 1 }
  | { type: "shrink"; i: number; by: -1 | 1 }
  | { type: "growAll" }
  | { type: "basis"; basis: Basis }
  | { type: "board"; board: "flex" | "grid" }
  | { type: "boardWidth"; width: number }
  | { type: "seen"; edges: number }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  const items = (i: number, key: "grow" | "shrink", by: number) => s.items.map((it, j) => (j === i ? { ...it, [key]: Math.min(4, Math.max(0, it[key] + by)) } : it));
  switch (a.type) {
    case "width": return { ...s, width: Math.min(640, Math.max(100, Math.round(a.width))) };
    case "grow": return { ...s, items: items(a.i, "grow", a.by), revealed: true };
    case "shrink": return { ...s, items: items(a.i, "shrink", a.by) };
    case "growAll": return { ...s, items: s.items.map((it) => ({ ...it, grow: 1 })), revealed: true };
    case "basis": return { ...s, basis: a.basis };
    case "board": return { ...s, board: a.board };
    case "boardWidth": return { ...s, boardWidth: Math.min(640, Math.max(200, Math.round(a.width))), seen: { flex: null, grid: null } };
    case "seen": return s.seen[s.board] === a.edges ? s : { ...s, seen: { ...s.seen, [s.board]: a.edges } };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
