// Overlap playground: three incident lists, twelve customers.
//
// After this, the reader can answer: "Three lists hold more names than I have customers. What do I
// know without comparing them, and how do I get the exact number of customers from the counts?"
// Core insight: more names than customers forces repeats, however the lists are filled. Adding the
// lists counts a customer once per list, so subtract each pair and add back the ones in all three.
//
// Pure and deterministic.

export const CUSTOMERS = 12;
export const LISTS = [
  { id: "api", label: "API", start: 7 },
  { id: "webhooks", label: "Webhooks", start: 6 },
  { id: "exports", label: "Exports", start: 5 },
] as const;
export const OUTAGE: number[][] = [[0, 1, 2, 3, 4, 5, 6], [4, 5, 6, 7, 8, 9], [3, 4, 5, 9, 10]];

export type Term = "lists" | "pairs" | "all";
export const TERMS: { id: Term; label: string }[] = [
  { id: "lists", label: "+ each list" }, { id: "pairs", label: "− each pair of lists" }, { id: "all", label: "+ all three" },
];

export const CHALLENGES = [
  { id: "spread", text: "Place every name with as few repeats as the numbers allow." },
  { id: "short", text: "On yesterday's outage, stop after the pairs and see who is missing." },
  { id: "once", text: "Make every customer who is on a list count exactly once, with someone on all three." },
  { id: "free", text: "Change the list sizes until no repeat is forced." },
] as const;

export type Prediction = "yes" | "six" | "depends";
export interface State {
  sizes: number[];
  /** Customers on each list, in the order they were placed. */
  lists: number[][];
  terms: Record<Term, boolean>;
  prediction: Prediction | null;
  revealed: boolean;
  done: Record<(typeof CHALLENGES)[number]["id"], boolean>;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "toggle"; list: number; customer: number }
  | { type: "size"; list: number; by: 1 | -1 }
  | { type: "fill"; how: "spread" | "outage" | "clear" }
  | { type: "term"; id: Term }
  | { type: "reset" };

export const init = (): State => ({
  sizes: LISTS.map((l) => l.start), lists: [[], [], []], terms: { lists: true, pairs: false, all: false },
  prediction: null, revealed: false, done: { spread: false, short: false, once: false, free: false },
});

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const listsOf = (s: Pick<State, "lists">, c: number) => s.lists.filter((l) => l.includes(c)).length;
export const loads = (s: Pick<State, "lists">) => Array.from({ length: CUSTOMERS }, (_, c) => listsOf(s, c));
/** Names on the lists, customers reached, and names that are repeats. */
export function totals(s: Pick<State, "sizes" | "lists">) {
  const names = sum(s.sizes), placed = sum(s.lists.map((l) => l.length)), reached = loads(s).filter((n) => n > 0).length;
  return { names, placed, reached, repeats: placed - reached, forced: Math.max(0, names - CUSTOMERS), full: placed === names };
}
/** The three terms of the formula, from the overlaps alone. */
export function counts(s: Pick<State, "lists">) {
  const [a, b, c] = s.lists, both = (x: number[], y: number[]) => x.filter((i) => y.includes(i)).length;
  return { lists: a.length + b.length + c.length, pairs: both(a, b) + both(a, c) + both(b, c), all: a.filter((i) => b.includes(i) && c.includes(i)).length };
}
/** How often the chosen terms count one customer: k lists, then k(k-1)/2 pairs, then all three. */
export function tally(k: number, t: Record<Term, boolean>): number {
  return (t.lists ? k : 0) - (t.pairs ? (k * (k - 1)) / 2 : 0) + (t.all && k === 3 ? 1 : 0);
}
export const total = (s: Pick<State, "lists" | "terms">) => sum(loads(s).map((k) => tally(k, s.terms)));

/** Put every name on the customer who has the fewest so far. */
export function spread(sizes: number[]): number[][] {
  const load = new Array<number>(CUSTOMERS).fill(0);
  return sizes.map((n) => {
    const pick = load.map((l, c) => [l, c]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).slice(0, n).map(([, c]) => c).sort((x, y) => x - y);
    for (const c of pick) load[c]++;
    return pick;
  });
}

function score(s: State): State {
  const t = totals(s), triple = counts(s).all > 0, right = loads(s).every((k) => tally(k, s.terms) === (k > 0 ? 1 : 0));
  return {
    ...s,
    revealed: s.revealed || t.full,
    done: {
      spread: s.done.spread || (t.full && t.forced > 0 && t.repeats === t.forced),
      short: s.done.short || (t.full && triple && s.terms.lists && s.terms.pairs && !s.terms.all),
      once: s.done.once || (t.full && triple && right),
      free: s.done.free || t.forced === 0,
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "toggle": {
      const lists = s.lists.map((l, i) => {
        if (i !== a.list) return l;
        if (l.includes(a.customer)) return l.filter((c) => c !== a.customer);
        // a full list keeps its size: the name placed first moves to the new customer
        return [...(l.length >= s.sizes[i] ? l.slice(l.length - s.sizes[i] + 1) : l), a.customer].slice(0, s.sizes[i]);
      });
      return score({ ...s, lists });
    }
    case "size": {
      const sizes = s.sizes.map((n, i) => (i === a.list ? Math.max(1, Math.min(CUSTOMERS, n + a.by)) : n));
      return score({ ...s, sizes, lists: s.lists.map((l, i) => l.slice(0, sizes[i])) });
    }
    case "fill": {
      if (a.how === "clear") return score({ ...s, lists: [[], [], []] });
      if (a.how === "outage") return score({ ...s, sizes: OUTAGE.map((l) => l.length), lists: OUTAGE.map((l) => [...l]) });
      return score({ ...s, lists: spread(s.sizes) });
    }
    case "term": return score({ ...s, terms: { ...s.terms, [a.id]: !s.terms[a.id] } });
    case "reset": return init();
  }
}
