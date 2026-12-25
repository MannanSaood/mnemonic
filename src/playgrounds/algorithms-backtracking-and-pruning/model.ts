// Cut it high: six deploys, three slots, and a search that places one deploy per row of the tree.
//
// After this, the reader can answer: why does the order of the decisions change the work of a search
// by a factor of ten when the plans that it finds stay the same?
//
// The search is really run. Every try is one cell of a tree that is drawn row by row. A cell that
// breaks a rule is a dead end, and nothing below it is ever built. The higher the dead end, the more
// of the tree is missing. Plain state + a pure step function, so it can be tested without a browser.

export const SLOTS = ["20:00", "21:00", "22:00"] as const;
export const DEPLOYS = ["Search", "Reports", "Gateway", "Ledger", "Billing", "Auth"] as const;
/** Pairs that share a database and must not run in the same slot. */
export const CLASHES: readonly (readonly [number, number])[] = [[0, 4], [0, 5], [1, 3], [1, 5], [2, 5], [3, 4], [3, 5], [4, 5]];
export const ONLY: Readonly<Record<number, number>> = { 4: 2 }; // Billing may run at 22:00 only
export type When = "end" | "each";
export type Prediction = "same" | "third" | "tenth";

export interface Cell { depth: number; at: number; dead: boolean } // at: position among 3^(depth+1) cells
export interface Run { cells: Cell[]; tries: number; plans: number }

const partners = DEPLOYS.map((_, i) => CLASHES.filter((c) => c.includes(i)).map(([a, b]) => (a === i ? b : a)));
export const rulesOf = (i: number) => partners[i].length + (i in ONLY ? 1 : 0);
export const clashNames = (i: number) => partners[i].map((j) => DEPLOYS[j]);
const fits = (slot: readonly number[], i: number, s: number) => (ONLY[i] ?? s) === s && partners[i].every((j) => slot[j] !== s);

/** Run the search and keep every try. */
export function search(order: readonly number[], when: When): Run {
  const cells: Cell[] = [], slot = DEPLOYS.map(() => -1);
  let plans = 0;
  const place = (depth: number, at: number) => {
    if (depth === order.length) { plans++; return; }
    const i = order[depth];
    for (let s = 0; s < SLOTS.length; s++) {
      const here = at * SLOTS.length + s, last = depth === order.length - 1;
      slot[i] = -1;
      let ok = true;
      if (when === "each") ok = fits(slot, i, s);
      slot[i] = s;
      if (when === "end" && last) ok = order.every((d) => { const v = slot[d]; slot[d] = -1; const good = fits(slot, d, v); slot[d] = v; return good; });
      cells.push({ depth, at: here, dead: !ok });
      if (ok) place(depth + 1, here);
      slot[i] = -1;
    }
  };
  place(0, 0);
  return { cells, tries: cells.length, plans };
}

export interface State { order: number[]; when: When; moved: boolean; best: number | null; prediction: Prediction | null }
export const LISTED = DEPLOYS.map((_, i) => i);
export const init = (): State => ({ order: [...LISTED], when: "end", moved: false, best: null, prediction: null });
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "when"; when: When }
  | { type: "up"; at: number }
  | { type: "tightest" }
  | { type: "reset" };

const settle = (s: State): State => {
  if (!s.moved || s.when !== "each") return s;
  const tries = search(s.order, "each").tries;
  return { ...s, best: Math.min(s.best ?? Infinity, tries) };
};
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.moved ? s : { ...s, prediction: a.value };
    case "when": return settle({ ...s, when: a.when });
    case "up": {
      if (a.at < 1 || a.at >= s.order.length) return s;
      const order = [...s.order];
      [order[a.at - 1], order[a.at]] = [order[a.at], order[a.at - 1]];
      return settle({ ...s, order, when: "each", moved: true });
    }
    case "tightest": return settle({ ...s, when: "each", moved: true, order: tightestFirst() });
    case "reset": return init();
  }
}

/** Most restricted first: at each row take the deploy that the ones above leave the least room. */
export function tightestFirst(): number[] {
  const order: number[] = [], left = [...LISTED];
  while (left.length) {
    const score = (i: number) => (i in ONLY ? 10 : 0) + 3 * partners[i].filter((j) => order.includes(j)).length + partners[i].length / 10;
    left.sort((x, y) => score(y) - score(x) || x - y);
    order.push(left.shift()!);
  }
  return order;
}

export const ALL = search(LISTED, "end").tries;
export const LISTED_TRIES = search(LISTED, "each").tries;
export const num = (n: number) => n.toLocaleString("en");

/** The dead end that leaves out the most work, as a sentence. */
export function why(s: State): string {
  if (s.when === "end") return "Every plan is written out to the last deploy before anybody looks at the rules. Nothing is left out.";
  const dead = search(s.order, "each").cells.filter((c) => c.dead);
  const top = Math.min(...dead.map((c) => c.depth)), n = dead.filter((c) => c.depth === top).length;
  let below = 0;
  for (let d = 1; d < DEPLOYS.length - top; d++) below += SLOTS.length ** d;
  if (!below) return "Every dead end is in the last row, so none of them saves anything.";
  return `The first dead ends are in row ${top + 1}, where ${DEPLOYS[s.order[top]]} is placed. ${n === 1 ? "It leaves" : `There are ${n}, and each leaves`} out ${num(below)} tries below it.`;
}

export function summary(s: State): string {
  const r = search(s.order, s.when);
  if (s.when === "end") return "";
  if (!s.moved) return `Checking after every step cut the search from ${num(ALL)} to ${num(r.tries)} tries. Now change the order.`;
  const best = s.best ?? r.tries, x = LISTED_TRIES / best;
  return `Your best order finds the same ${r.plans} plans with ${num(best)} tries. The order from the list needs ${num(LISTED_TRIES)}${x >= 1.5 ? `, ${x.toFixed(1)} times as many` : ""}, and checking only at the end needs ${num(ALL)}. Decide the most restricted thing first, because a dead end near the top removes everything below it.`;
}
