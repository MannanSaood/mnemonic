// Purpose: after this, the reader can answer: "Why does my list show something twice in development,
// and which line is at fault?"
//
// One insight: React decides how often a component runs. A line that changes the input makes the
// number of calls visible. Copy first, and calls no longer matter.
//
// The four components below are real functions, and "bad" ones really change what they get. Strict
// Mode only makes its second call in development builds, so step() makes that call itself. step()
// is pure: it works on a copy of the world.

export interface Line { text: string; cents: number }
/** What exists outside the component: the array of the order page and one module variable. */
export interface World { lines: Line[]; next: number }
export interface Shown { title: string; rows: Line[] }

export const SHIPPING: Line = { text: "Shipping", cents: 490 };
export const ORDER: Line[] = [{ text: "USB cable", cents: 900 }, { text: "Desk lamp", cents: 4200 }, { text: "Batteries", cents: 650 }];
const bySize = (a: Line, b: Line) => b.cents - a.cents;
export const newWorld = (): World => ({ lines: [...ORDER], next: 1 });

export type Id = "push" | "sort" | "counter" | "local";
export interface Specimen {
  name: string;
  code: string[];
  /** Index of the line that changes something it does not own, or null when there is none. */
  guilty: number | null;
  repair: string | null;
  bad: (w: World) => Shown;
  good: (w: World, orderNo: number) => Shown;
  why: string;
}

export const SPECIMENS: Record<Id, Specimen> = {
  push: {
    name: "Adds the fee",
    code: ["function Invoice({ lines }) {", "  lines.push(SHIPPING);", "  return <Rows of={lines} />;", "}"],
    guilty: 1, repair: "  const rows = [...lines, SHIPPING];",
    bad: (w) => { w.lines.push(SHIPPING); return { title: "Invoice", rows: [...w.lines] }; },
    good: (w) => ({ title: "Invoice", rows: [...w.lines, SHIPPING] }),
    why: "push changes the array of the order page. Each call leaves one more fee in it.",
  },
  sort: {
    name: "Largest first",
    code: ["function Invoice({ lines }) {", "  lines.sort(bySize);", "  return <Rows of={lines} />;", "}"],
    guilty: 1, repair: "  const rows = lines.toSorted(bySize);",
    bad: (w) => { w.lines.sort(bySize); return { title: "Invoice", rows: [...w.lines] }; },
    good: (w) => ({ title: "Invoice", rows: [...w.lines].sort(bySize) }),
    why: "sort changes the order of the shared array. The invoice looks right, and the list next to it is wrong. A second call does not show this one.",
  },
  counter: {
    name: "Counts invoices",
    code: ["let next = 1;", "function Invoice({ lines }) {", "  const no = next++;", "  return <Rows title={`Invoice ${no}`} of={lines} />;", "}"],
    guilty: 2, repair: "  // no comes from the order: function Invoice({ lines, no })",
    bad: (w) => ({ title: `Invoice ${w.next++}`, rows: [...w.lines] }),
    good: (w, no) => ({ title: `Invoice ${no}`, rows: [...w.lines] }),
    why: "next lives outside the function. The number on the invoice says how often React called it.",
  },
  local: {
    name: "Builds its own list",
    code: ["function Invoice({ lines }) {", "  const rows = [];", "  for (const l of lines) rows.push(l);", "  rows.push(SHIPPING);", "  return <Rows of={rows} />;", "}"],
    guilty: null, repair: null,
    bad: (w) => { const rows: Line[] = []; for (const l of w.lines) rows.push(l); rows.push(SHIPPING); return { title: "Invoice", rows }; },
    good: (w) => ({ title: "Invoice", rows: [...w.lines, SHIPPING] }),
    why: "rows was created in this call, so nobody else can see the change. Nothing to repair.",
  },
};
export const IDS = Object.keys(SPECIMENS) as Id[];

/** What the invoice should show, however often it is called. */
export const wanted = (id: Id): Shown => SPECIMENS[id].good(newWorld(), 1);
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export type Predict = "one" | "two" | "none";
export const PREDICT_ANSWER: Predict = "two";
export type Pick = number | "none";

export interface State {
  id: Id;
  twice: boolean;
  world: World;
  renders: number;
  calls: number;
  shown: Shown | null;
  repaired: Id[];
  /** Components whose guilty line (or innocence) the reader has found. */
  solved: Id[];
  pick: Pick | null;
  /** Rows on the screen after each render of the current component. */
  history: number[];
  seenTwice: boolean;
  predict: Predict | null;
}
export type Action =
  | { type: "choose"; id: Id }
  | { type: "twice" }
  | { type: "render" }
  | { type: "pick"; line: Pick }
  | { type: "repair" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

const fresh = { renders: 0, calls: 0, shown: null, pick: null, history: [] as number[] };
export const init = (): State => ({ id: "push", twice: false, world: newWorld(), ...fresh, repaired: [], solved: [], seenTwice: false, predict: null });

export const outputWrong = (s: State) => s.shown !== null && !equal(s.shown, wanted(s.id));
export const inputChanged = (s: State) => !equal(s.world.lines, ORDER);
export const isGuilty = (id: Id, line: Pick) => (SPECIMENS[id].guilty ?? "none") === line;
export const total = (rows: Line[]) => rows.reduce((n, l) => n + l.cents, 0);
export const money = (cents: number) => (cents / 100).toFixed(2);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.seenTwice ? s : { ...s, predict: a.value };
    case "choose": return { ...s, id: a.id, world: newWorld(), ...fresh };
    case "twice": return { ...s, twice: !s.twice, world: newWorld(), ...fresh };
    case "render": {
      const world: World = { lines: [...s.world.lines], next: s.world.next };
      const { bad, good } = SPECIMENS[s.id];
      const component = s.repaired.includes(s.id) ? (w: World) => good(w, 1) : bad;
      if (s.twice) component(world); // the extra call of Strict Mode
      const shown = component(world);
      return {
        ...s, world, shown, renders: s.renders + 1, calls: s.calls + (s.twice ? 2 : 1), history: [...s.history, shown.rows.length].slice(-12),
        seenTwice: s.seenTwice || (s.id === "push" && s.twice && !s.repaired.includes("push")),
      };
    }
    case "pick": {
      const hit = isGuilty(s.id, a.line);
      return { ...s, pick: a.line, solved: hit && !s.solved.includes(s.id) ? [...s.solved, s.id] : s.solved };
    }
    case "repair": return s.solved.includes(s.id) && SPECIMENS[s.id].repair && !s.repaired.includes(s.id)
      ? { ...s, repaired: [...s.repaired, s.id], world: newWorld(), ...fresh } : s;
  }
}
