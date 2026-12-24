// Garbage collection playground: the objects of one automation script, and what is left of them
// when the script has ended.
//
// Purpose. After this, the reader can answer: "The program is done with this data, so why is it
// still in memory?" A collector cannot know what will be needed. It keeps what can be reached from
// the roots. One small entry in a global list is enough to hold a whole graph. Reference counting
// asks a weaker question, whether anything points here, and so it also keeps a cycle that nothing
// can reach.
//
// Two collectors run on the same graph. Counting frees at the moment a count reaches zero.
// Mark-sweep frees nothing until it runs, then visits everything the roots lead to.
// Plain state + a pure step function, so everything is tested without a browser.

export type Mode = "tracing" | "counting";
export type ObjId = "settings" | "template" | "entry" | "order" | "customer" | "invoice";
export type RootId = "g-settings" | "g-recent" | "stack";
export type EdgeId = "keeps-settings" | "keeps-entry" | "local" | "uses" | "entry-order" | "order-customer" | "order-invoice" | "customer-order";

export const OBJECTS: Record<ObjId, { label: string; kb: number }> = {
  settings: { label: "settings", kb: 20 },
  template: { label: "template", kb: 4000 },
  entry: { label: "log entry", kb: 1 },
  order: { label: "order", kb: 3 },
  customer: { label: "customer", kb: 2 },
  invoice: { label: "invoice PDF", kb: 40000 },
};
export const IDS = Object.keys(OBJECTS) as ObjId[];
export const ROOTS: Record<RootId, string> = { "g-settings": "global: settings", "g-recent": "global: recent", stack: "stack: order" };
export const EDGES: { id: EdgeId; from: ObjId | RootId; to: ObjId; label: string }[] = [
  { id: "keeps-settings", from: "g-settings", to: "settings", label: "settings" },
  { id: "keeps-entry", from: "g-recent", to: "entry", label: "recent[0]" },
  { id: "local", from: "stack", to: "order", label: "order (local variable)" },
  { id: "uses", from: "settings", to: "template", label: "settings.template" },
  { id: "entry-order", from: "entry", to: "order", label: "entry.order" },
  { id: "order-customer", from: "order", to: "customer", label: "order.customer" },
  { id: "order-invoice", from: "order", to: "invoice", label: "order.invoice" },
  { id: "customer-order", from: "customer", to: "order", label: "customer.lastOrder" },
];
/** References the reader may remove. The settings stay in use. */
export const CUTTABLE: EdgeId[] = ["entry-order", "keeps-entry", "customer-order", "order-customer", "order-invoice"];

export interface Heap { edges: EdgeId[]; live: ObjId[] }
const isRoot = (x: string): x is RootId => x in ROOTS;

/** References that exist: the reader left them, and the object they start from is still there. */
export const present = (h: Heap) => EDGES.filter((e) => h.edges.includes(e.id) && (isRoot(e.from) || h.live.includes(e.from)));
export const count = (h: Heap, id: ObjId) => present(h).filter((e) => e.to === id).length;

export function reachable(h: Heap, roots: RootId[] = Object.keys(ROOTS) as RootId[]): ObjId[] {
  const seen = new Set<ObjId>();
  const work: (ObjId | RootId)[] = [...roots];
  while (work.length) {
    const x = work.pop()!;
    for (const e of present(h)) if (e.from === x && h.live.includes(e.to) && !seen.has(e.to)) { seen.add(e.to); work.push(e.to); }
  }
  return IDS.filter((x) => seen.has(x));
}

/** What the program will really use again. Only we know this, because we know the script. */
export const needed = (h: Heap): ObjId[] => IDS.filter((x) => h.live.includes(x)
  && (["settings", "template", "entry"].includes(x) || (h.edges.includes("local") && reachable(h, ["stack"]).includes(x))));
export const kb = (ids: ObjId[]) => ids.reduce((n, x) => n + OBJECTS[x].kb, 0);

export type GoalId = "leak" | "cycle" | "clean" | "early";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "leak", text: "End the script, collect, and see 40 MB stay because of a 1 KB entry." },
  { id: "clean", text: "Cut one reference so that only what is needed is left." },
  { id: "cycle", text: "With counting, strand objects that no root can reach." },
  { id: "early", text: "Make the collector free something the running script still uses." },
];

export interface State {
  mode: Mode;
  heap: Heap;
  /** a collection in progress: marked objects, and those waiting to be looked into */
  mark: { done: ObjId[]; work: ObjId[] } | null;
  /** break-it: does marking start from the stack too? */
  scanStack: boolean;
  /** work done: count changes, or objects visited by marking */
  counts: number; visits: number; collections: number;
  freed: ObjId[];
  note: string;
  goals: Record<GoalId, boolean>;
  results: Partial<Record<Mode, { left: number; waste: number; cut: number }>>;
}
export type Action = { type: "mode"; mode: Mode } | { type: "end" } | { type: "cut"; edge: EdgeId } | { type: "scan" } | { type: "collect" } | { type: "stack" } | { type: "again" } | { type: "reset" };

export const running = (s: State) => s.heap.edges.includes("local");
const fresh = (mode: Mode): Omit<State, "goals" | "results"> => ({
  mode, heap: { edges: EDGES.map((e) => e.id), live: [...IDS] }, mark: null, scanStack: true, counts: 0, visits: 0, collections: 0, freed: [],
  note: "The script is running. Its local variable order is on the stack.",
});
export const init = (): State => ({ ...fresh("tracing"), goals: { leak: false, cycle: false, clean: false, early: false }, results: {} });

const list = (ids: ObjId[]) => ids.map((x) => OBJECTS[x].label).join(", ");

/** After every change: which goals does the memory now meet, and what is the result so far? */
function settle(s: State): State {
  const { heap } = s;
  const need = needed(heap), reach = reachable(heap);
  const waste = kb(heap.live) - kb(need);
  const over = !running(s);
  const worked = s.mode === "counting" || s.collections > 0;
  const goals = {
    leak: s.goals.leak || (s.mode === "tracing" && over && worked && !s.mark && heap.live.includes("invoice") && reach.includes("invoice")),
    cycle: s.goals.cycle || (s.mode === "counting" && heap.live.some((x) => !reach.includes(x))),
    clean: s.goals.clean || (over && worked && waste === 0),
    early: s.goals.early || broken(s),
  };
  const cut = CUTTABLE.filter((e) => !heap.edges.includes(e)).length;
  const results = over && worked && !s.mark ? { ...s.results, [s.mode]: { left: kb(heap.live), waste, cut } } : s.results;
  return { ...s, goals, results };
}

/** The script holds a reference to an object that has been freed. */
export const broken = (s: State) => running(s) && !s.heap.live.includes("order");

/** Remove a reference. Under counting, the count drops at once, and so may others behind it. */
function remove(s: State, edge: EdgeId, what: string): State {
  const target = EDGES.find((e) => e.id === edge)!.to;
  let heap: Heap = { ...s.heap, edges: s.heap.edges.filter((e) => e !== edge) };
  if (s.mode === "tracing") return { ...s, heap, note: `${what} Nothing is freed until the collector runs.` };
  let counts = s.counts + 1;
  const freed: ObjId[] = [], work = [target];
  while (work.length) {
    const x = work.shift()!;
    if (!heap.live.includes(x) || count(heap, x) > 0) continue;
    const out = present(heap).filter((e) => e.from === x);
    heap = { ...heap, live: heap.live.filter((y) => y !== x) };
    freed.push(x);
    counts += out.length;
    work.push(...out.map((e) => e.to));
  }
  const left = count(heap, target);
  return {
    ...s, heap, counts, freed: [...s.freed, ...freed],
    note: freed.length ? `${what} The count of ${OBJECTS[target].label} reaches 0. Freed at once: ${list(freed)}.` : `${what} The count of ${OBJECTS[target].label} drops to ${left}, so it stays.`,
  };
}

function begin(s: State): State {
  const roots = (Object.keys(ROOTS) as RootId[]).filter((r) => r !== "stack" || s.scanStack);
  const work = present(s.heap).filter((e) => (roots as string[]).includes(e.from) && s.heap.live.includes(e.to)).map((e) => e.to);
  return { ...s, mark: { done: [], work: [...new Set(work)] }, note: `Marking starts at the roots${s.scanStack ? "" : ", without the stack"}. Waiting: ${list([...new Set(work)])}.` };
}
function visit(s: State): State {
  const [x, ...rest] = s.mark!.work;
  const done = [...s.mark!.done, x];
  const found = present(s.heap).filter((e) => e.from === x && s.heap.live.includes(e.to) && !done.includes(e.to) && !rest.includes(e.to)).map((e) => e.to);
  return { ...s, visits: s.visits + 1, mark: { done, work: [...rest, ...found] }, note: `${OBJECTS[x].label} is reachable, so it is kept. ${found.length ? `It leads to ${list(found)}.` : "It leads to nothing new."}` };
}
function sweep(s: State): State {
  const gone = s.heap.live.filter((x) => !s.mark!.done.includes(x));
  const next: State = { ...s, heap: { ...s.heap, live: s.heap.live.filter((x) => s.mark!.done.includes(x)) }, mark: null, collections: s.collections + 1, freed: [...s.freed, ...gone] };
  return {
    ...next,
    note: broken(next) ? `Freed: ${list(gone)}. The script still holds a reference to order, and there is no order any more.`
      : gone.length ? `Freed what was never marked: ${list(gone)}.` : `Every object was marked, so nothing is freed.${running(s) ? "" : " The roots still lead to all of it."}`,
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "mode": return { ...fresh(a.mode), goals: s.goals, results: s.results };
    case "again": return { ...fresh(s.mode), goals: s.goals, results: s.results };
    case "reset": return init();
    case "stack": return s.mark || s.mode === "counting" ? s : { ...s, scanStack: !s.scanStack };
    case "end": return s.mark || !running(s) || broken(s) ? s : settle(remove(s, "local", "The script ends, and its local variable is gone."));
    case "cut": {
      if (s.mark || !CUTTABLE.includes(a.edge) || !present(s.heap).some((e) => e.id === a.edge)) return s;
      return settle(remove(s, a.edge, `${EDGES.find((e) => e.id === a.edge)!.label} is removed.`));
    }
    case "scan": {
      if (s.mode === "counting") return s;
      if (!s.mark) return begin(s);
      return settle(s.mark.work.length ? visit(s) : sweep(s));
    }
    case "collect": {
      if (s.mode === "counting") return s;
      let t = s.mark ? s : begin(s);
      while (t.mark!.work.length) t = visit(t);
      return settle(sweep(t));
    }
  }
}
