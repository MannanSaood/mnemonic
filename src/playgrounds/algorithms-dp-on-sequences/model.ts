// Walk the edit grid: turn a live list of firewall rules into the wanted list with the fewest calls.
//
// After this, the reader can answer: why does comparing two lists position by position report so many
// changes, how does a grid cover every way to line the lists up, and what is lost when the table is not kept?
//
// Cell (i, j) stands for "the first i live rules are handled and the first j wanted rules are in place".
// A step down deletes a live rule, a step right inserts a wanted one, and a diagonal step pairs two
// rules: free when they are equal, a replacement when they are not. Every way to turn one list into the
// other is a path from the top left to the bottom right, and each cell's lowest cost comes from the
// three cells before it.
// Plain state + a pure step function, so it can be tested without a browser.

export const LIVE = ["443", "80", "22", "5432", "9090", "6379"] as const;
export const PRESETS = {
  top: { label: "One rule new at the top, one gone", want: ["25", "443", "80", "22", "5432", "6379"] },
  port: { label: "One port changed", want: ["443", "80", "2222", "5432", "9090", "6379"] },
} as const;
export type Preset = keyof typeof PRESETS;
export type Cell = readonly [i: number, j: number];
export type ReplaceCost = 1 | 2;
export type Prediction = "1" | "2" | "5";

export interface State {
  want: string[];
  replace: ReplaceCost;
  path: Cell[]; // the reader's own walk, from [0, 0]
  filled: boolean;
  focus: Cell | null; // the cell being explained once the table is filled
  twoRows: boolean;
  prediction: Prediction | null;
  revealed: boolean;
}
export const init = (): State => ({ want: [...PRESETS.top.want], replace: 1, path: [[0, 0]], filled: false, focus: null, twoRows: false, prediction: null, revealed: false });

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "cell"; i: number; j: number } // walk there, step back to it, or explain it
  | { type: "fill" }
  | { type: "clear" }
  | { type: "preset"; preset: Preset }
  | { type: "front"; rule: string } // move a wanted rule to the top
  | { type: "replace"; cost: ReplaceCost }
  | { type: "twoRows"; on: boolean }
  | { type: "reset" };

/** cost[i][j]: the fewest calls from the first i live rules to the first j wanted ones. */
export function table(live: readonly string[], want: readonly string[], replace: number): number[][] {
  const cost: number[][] = [];
  for (let i = 0; i <= live.length; i++) {
    cost.push([]);
    for (let j = 0; j <= want.length; j++) {
      cost[i][j] = i === 0 || j === 0 ? i + j
        : live[i - 1] === want[j - 1] ? cost[i - 1][j - 1]
        : Math.min(replace + cost[i - 1][j - 1], 1 + cost[i - 1][j], 1 + cost[i][j - 1]);
    }
  }
  return cost;
}

export type Move = "keep" | "replace" | "delete" | "insert";
/** What the step from one cell to the next means, or null when it is not a step. */
export function moveOf(want: readonly string[], a: Cell, b: Cell): Move | null {
  const di = b[0] - a[0], dj = b[1] - a[1];
  if (di === 1 && dj === 1) return LIVE[b[0] - 1] === want[b[1] - 1] ? "keep" : "replace";
  if (di === 1 && dj === 0) return "delete";
  if (di === 0 && dj === 1) return "insert";
  return null;
}
export const price = (m: Move, replace: number) => (m === "keep" ? 0 : m === "replace" ? replace : 1);

export function pathCost(s: Pick<State, "want" | "replace">, path: Cell[]): number {
  let sum = 0;
  for (let k = 1; k < path.length; k++) sum += price(moveOf(s.want, path[k - 1], path[k])!, s.replace);
  return sum;
}

/** A cheapest path, read back from the bottom right. `rows` limits it to the rows still in memory. */
export function traceback(s: Pick<State, "want" | "replace">, rows = LIVE.length + 1): Cell[] {
  const cost = table(LIVE, s.want, s.replace), lowest = LIVE.length + 1 - rows;
  let i: number = LIVE.length, j = s.want.length;
  const path: Cell[] = [[i, j]];
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && LIVE[i - 1] === s.want[j - 1]) { i--; j--; }
    else if (i > 0 && j > 0 && cost[i][j] === s.replace + cost[i - 1][j - 1]) { i--; j--; }
    else if (i > 0 && cost[i][j] === 1 + cost[i - 1][j]) i--;
    else j--;
    if (i < lowest) break; // this row is no longer there
    path.unshift([i, j]);
  }
  return path;
}

/** The path of the position-by-position comparison: diagonal all the way (the lists here have equal length). */
export const straight = (): Cell[] => LIVE.map((_, k) => [k + 1, k + 1] as Cell).reduce<Cell[]>((p, c) => [...p, c], [[0, 0]]);

const same = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1];
export const last = (s: State) => s.path[s.path.length - 1];
export const atEnd = (s: State) => same(last(s), [LIVE.length, s.want.length]);
export const canGo = (s: State, c: Cell) => !s.filled && moveOf(s.want, last(s), c) !== null;
export const best = (s: State) => table(LIVE, s.want, s.replace)[LIVE.length][s.want.length];
/** Is this cell's number still in memory? */
export const inMemory = (s: State, i: number) => !s.twoRows || i >= LIVE.length - 1;

export function step(s: State, a: Action): State {
  const fresh = (x: Partial<State>): State => ({ ...s, path: [[0, 0]], focus: null, ...x });
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "cell": {
      const c: Cell = [a.i, a.j];
      if (s.filled) return inMemory(s, a.i) ? { ...s, focus: c } : s;
      const back = s.path.findIndex((p) => same(p, c));
      if (back >= 0) return { ...s, path: s.path.slice(0, back + 1) };
      return canGo(s, c) ? { ...s, path: [...s.path, c] } : s;
    }
    case "fill": return { ...s, filled: true, focus: [LIVE.length, s.want.length], revealed: true };
    case "clear": return fresh({ filled: false, twoRows: false });
    case "preset": return fresh({ want: [...PRESETS[a.preset].want] });
    case "front": return s.want.includes(a.rule) ? fresh({ want: [a.rule, ...s.want.filter((r) => r !== a.rule)] }) : s;
    case "replace": return a.cost === s.replace ? s : { ...s, replace: a.cost };
    case "twoRows": return { ...s, twoRows: a.on, focus: s.focus && a.on ? [LIVE.length, s.want.length] : s.focus };
    case "reset": return init();
  }
}

/** The calls a path stands for, in words. */
export function edits(want: readonly string[], path: Cell[]): string[] {
  const out: string[] = [];
  for (let k = 1; k < path.length; k++) {
    const b = path[k], m = moveOf(want, path[k - 1], b);
    if (m === "delete") out.push(`delete ${LIVE[b[0] - 1]}`);
    if (m === "insert") out.push(`insert ${want[b[1] - 1]}`);
    if (m === "replace") out.push(`replace ${LIVE[b[0] - 1]} with ${want[b[1] - 1]}`);
  }
  return out;
}

/** Where a filled cell's number comes from. */
export function explain(s: State, [i, j]: Cell): string {
  const t = table(LIVE, s.want, s.replace);
  if (i === 0 && j === 0) return "Nothing to turn into nothing. That takes 0 calls.";
  if (i === 0) return `No live rules and ${j} wanted. The only way is ${j} ${j === 1 ? "insert" : "inserts"}.`;
  if (j === 0) return `${i} live ${i === 1 ? "rule" : "rules"} and none wanted. The only way is ${i} ${i === 1 ? "delete" : "deletes"}.`;
  const a = LIVE[i - 1], b = s.want[j - 1];
  if (a === b) return `Both lists have ${a} here. Keep it and take over the ${t[i - 1][j - 1]} from the upper left.`;
  return `${a} and ${b} differ. Replace: ${t[i - 1][j - 1]} + ${s.replace}. Delete ${a}: ${t[i - 1][j]} + 1. Insert ${b}: ${t[i][j - 1]} + 1. The lowest is ${t[i][j]}.`;
}

const calls = (n: number) => `${n} ${n === 1 ? "call" : "calls"}`;
/** The closing sentence, from the reader's own path. */
export function summary(s: State): string {
  const low = best(s), pos = pathCost(s, straight()), mine = atEnd(s) ? pathCost(s, s.path) : null;
  if (!s.filled) {
    if (mine === null) return "";
    return `Your path makes ${calls(mine)}. Comparing position by position makes ${pos}. Is there a cheaper path? Fill the table to find out.`;
  }
  const you = mine === null ? "" : mine === low ? `Your path made ${calls(mine)}, and nothing beats it. ` : `Your path made ${calls(mine)}. `;
  if (s.twoRows) return `${you}The table still says that ${calls(low)} are enough. Which calls they are is gone, because the way back leads through rows that were overwritten. Two rows are enough for the number, and the plan needs the whole table.`;
  return `${you}The table found ${low}, and position by position needs ${pos}. ${pos > low ? "One added or removed rule shifts everything below it, and only a path that can step sideways gets back in line." : "Nothing was shifted here, so the simple comparison is just as good."} It took ${LIVE.length + 1} × ${s.want.length + 1} = ${(LIVE.length + 1) * (s.want.length + 1)} cells to compare every possible path.`;
}
