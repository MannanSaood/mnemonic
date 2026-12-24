// Which table first: walk the foreign keys of a database depth first and note each table on the
// way in and on the way out.
//
// After this, the reader can answer: why is the order in which a depth-first walk leaves the
// tables, reversed, a safe load order, why is the order of first sight not, and why does meeting a
// table that is still in progress mean that no order exists?
//
// The reader is the walk. A table can be left only once, and nothing stops the reader from leaving
// it before the tables below it are done. Both lists come from the same walk and both are loaded.
// Plain state + a pure step function, so it can be tested without a browser.

export interface Table { id: string; x: number; y: number }
export const TABLES: readonly Table[] = [
  { id: "customers", x: 30, y: 7 },
  { id: "products", x: 82, y: 7 },
  { id: "orders", x: 50, y: 30 },
  { id: "cards", x: 12, y: 34 },
  { id: "invoices", x: 32, y: 54 },
  { id: "shipments", x: 58, y: 54 },
  { id: "order_lines", x: 85, y: 54 },
  { id: "payments", x: 18, y: 76 },
  { id: "refunds", x: 52, y: 94 },
];
export interface Key { from: string; to: string }
/** An arrow leads from a table to a table that refers to it, so `from` must be loaded first. */
const KEYS: readonly Key[] = [
  { from: "customers", to: "orders" }, { from: "customers", to: "cards" },
  { from: "orders", to: "invoices" }, { from: "orders", to: "shipments" }, { from: "orders", to: "order_lines" },
  { from: "products", to: "order_lines" },
  { from: "invoices", to: "payments" }, { from: "cards", to: "payments" },
  { from: "payments", to: "refunds" }, { from: "order_lines", to: "refunds" },
];
/** orders.latest_invoice_id: orders now refers to invoices, which already refers to orders. */
export const LOOP_KEY: Key = { from: "invoices", to: "orders" };

export type Prediction = "in" | "out" | "reversed";
export type Mark = "untouched" | "progress" | "finished";
export interface State {
  loop: boolean;
  path: string[]; // tables in progress, the start first
  entered: string[]; // in the order first reached
  left: string[]; // in the order left
  early: { table: string; missed: string[] }[]; // tables left before the ones below them were seen
  cycle: string[] | null;
  note: string;
  prediction: Prediction | null;
  revealed: boolean;
}
const fresh = () => ({
  path: [] as string[], entered: [] as string[], left: [] as string[], early: [] as State["early"], cycle: null,
  note: "Press any table to start the walk there.",
});
export const init = (): State => ({ loop: false, ...fresh(), prediction: null, revealed: false });

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "enter"; id: string }
  | { type: "leave" }
  | { type: "next" } // one move of a proper depth-first walk
  | { type: "finish" }
  | { type: "loop"; on: boolean }
  | { type: "restart" }
  | { type: "reset" };

export const keys = (s: State): readonly Key[] => (s.loop ? [...KEYS, LOOP_KEY] : KEYS);
export const childrenOf = (s: State, id: string) => keys(s).filter((k) => k.from === id).map((k) => k.to);
export const parentsOf = (s: State, id: string) => keys(s).filter((k) => k.to === id).map((k) => k.from);
export const markOf = (s: State, id: string): Mark => (s.path.includes(id) ? "progress" : s.left.includes(id) ? "finished" : "untouched");
export const here = (s: State) => s.path.at(-1);
export const done = (s: State) => s.left.length === TABLES.length;
/** Tables the reader may go into now: untouched children, or any untouched table between walks. */
export function open(s: State): string[] {
  if (s.cycle) return [];
  const at = here(s);
  return (at ? childrenOf(s, at) : TABLES.map((t) => t.id)).filter((id) => markOf(s, id) === "untouched");
}
export const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

function enter(s: State, id: string): State {
  if (!open(s).includes(id)) return s;
  const t: State = { ...s, path: [...s.path, id], entered: [...s.entered, id] };
  const back = childrenOf(t, id).find((c) => t.path.includes(c));
  if (back) {
    const cycle = [...t.path.slice(t.path.indexOf(back)), back];
    return { ...t, cycle, revealed: true, note: `${id} leads to ${back}, and ${back} is still in progress. The path from ${back} came all the way round: ${cycle.join(" → ")}. Each of these tables has to wait for the others, so no load order exists.` };
  }
  const below = childrenOf(t, id), todo = open(t), seen = below.filter((c) => !todo.includes(c));
  return {
    ...t, note: !below.length ? `In ${id}. No table refers to it, so you can leave it.`
      : !todo.length ? `In ${id}. ${list(seen)} ${seen.length === 1 ? "is" : "are"} finished already, so you can leave.`
      : `In ${id}. Below it: ${list(todo)}${seen.length ? `. Already finished: ${list(seen)}` : ""}.`,
  };
}
function leave(s: State): State {
  const id = here(s);
  if (!id || s.cycle) return s;
  const missed = open(s), up = s.path.at(-2);
  const t: State = { ...s, path: s.path.slice(0, -1), left: [...s.left, id], early: missed.length ? [...s.early, { table: id, missed }] : s.early };
  const end = done(t);
  return {
    ...t, revealed: s.revealed || end,
    note: (missed.length ? `You left ${id} while ${list(missed)} below it ${missed.length === 1 ? "was" : "were"} untouched.` : `Left ${id}. Everything below it was finished before it.`)
      + (end ? " The walk is over. Compare the two lists." : up ? ` Back in ${up}.` : " Start again at any untouched table."),
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "enter": return enter(s, a.id);
    case "leave": return leave(s);
    case "next": {
      const o = open(s);
      return o.length ? enter(s, o[0]) : leave(s);
    }
    case "finish": {
      let t = s;
      while (!done(t) && !t.cycle) t = step(t, { type: "next" });
      return t;
    }
    case "loop": return { ...s, loop: a.on, ...fresh() };
    case "restart": return { ...s, ...fresh() };
    case "reset": return init();
  }
}

export interface Load { table: string; ok: boolean; missing: string[] }
/** Load the tables in this order. A table is rejected when one it refers to is not there. */
export function load(s: State, order: string[]): Load[] {
  const there = new Set<string>();
  return order.map((table) => {
    const missing = parentsOf(s, table).filter((p) => !there.has(p));
    if (!missing.length) there.add(table);
    return { table, ok: !missing.length, missing };
  });
}
export const onSight = (s: State) => load(s, s.entered);
export const reversed = (s: State) => load(s, [...s.left].reverse());
export const rejected = (l: Load[]) => l.filter((x) => !x.ok);

/** The closing sentence, from the reader's own walk. */
export function summary(s: State): string {
  if (s.cycle) return `You met ${s.cycle[0]} while it was in progress, after ${s.entered.length} of ${TABLES.length} tables. The path you were on is the error message: ${s.cycle.join(" → ")}. Load orders without latest_invoice_id and fill that column in afterwards, and the loop is gone.`;
  if (!done(s)) return "";
  const a = rejected(onSight(s)), b = rejected(reversed(s)), n = TABLES.length;
  if (b.length) {
    const slip = s.early[0];
    return slip
      ? `The reversed list loses ${b.length} of ${n} tables: ${list(b.map((x) => x.table))}. You left ${slip.table} before ${list(slip.missed)}. Leaving a table is a promise that everything below it is finished, and the order is only as good as that promise.`
      : `The reversed list loses ${b.length} of ${n} tables.`;
  }
  const first = `Reversed, the order in which you left the tables loads all ${n}.`;
  const sight = a.length ? ` The order in which you first saw them loses ${a.length}: ${list(a.map((x) => x.table))}. ${a[0].table} was seen before ${list(a[0].missing)}.` : " The order of first sight loaded everything too, which was luck with your route.";
  return s.early.length
    ? `${first}${sight} You also left ${s.early[0].table} early and got away with it. Leaving only finished tables is what makes it certain.`
    : `${first}${sight} You left a table only when everything below it was finished, so backwards every table comes before the ones that refer to it.`;
}
