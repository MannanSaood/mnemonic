// Whose line is it? Two workers count in their own counters, and a cache line travels between them.
//
// After this, the reader can answer: why do two counters that nobody shares slow each other down,
// what does moving them to separate lines fix, and what does it not fix?
//
// The model is the textbook MESI protocol for three cores (two workers and a metrics reader):
//   a core may write a line only as its single owner (E or M), so a write first invalidates every
//   other copy; a read by another core turns the owner's copy into S.
// An access "waits" when the core cannot serve it from its own cache in the state it has.
// Values travel with the line, so the tests can check that every count survives.
// Simplifications: one access at a time, caches never run out of room, a write-back on a read also
// updates memory. "Taking turns" is the worst case; a real core often gets several counts in before
// it loses the line.
// Plain state + a pure step function, so it can be tested without a browser.

export type Mesi = "M" | "E" | "S" | "I";
export type Layout = "packed" | "padded" | "single" | "batched";
export const LAYOUTS: Layout[] = ["packed", "padded", "single", "batched"];
export const ROUNDS = 20;
export const BATCH = 10;
export const METRICS = 2;
export const CORES = ["Worker 1", "Worker 2", "Metrics page"];

export interface Copy { state: Mesi; data: number[] }
export interface Machine { memory: number[][]; caches: Copy[][] }

/** Which line and slot each worker's counter sits in. */
export function place(layout: Layout, worker: number): { line: number; slot: number } {
  if (layout === "padded") return { line: worker, slot: 0 };
  if (layout === "single") return { line: 0, slot: 0 };
  return { line: 0, slot: worker };
}
export const lineCount = (layout: Layout) => (layout === "padded" ? 2 : 1);

export const machine = (layout: Layout): Machine => {
  const n = lineCount(layout);
  return {
    memory: Array.from({ length: n }, () => [0, 0]),
    caches: CORES.map(() => Array.from({ length: n }, () => ({ state: "I" as Mesi, data: [0, 0] }))),
  };
};

export interface Result { machine: Machine; waited: boolean; text: string }

const clone = (m: Machine): Machine => ({
  memory: m.memory.map((l) => l.slice()),
  caches: m.caches.map((c) => c.map((l) => ({ state: l.state, data: l.data.slice() }))),
});
const others = (core: number) => CORES.map((_, i) => i).filter((i) => i !== core);

export function read(m0: Machine, core: number, line: number): Result {
  const m = clone(m0), mine = m.caches[core][line];
  if (mine.state !== "I") return { machine: m, waited: false, text: `${CORES[core]} reads its own copy. No waiting.` };
  const holders = others(core).filter((c) => m.caches[c][line].state !== "I");
  const owner = holders.find((c) => m.caches[c][line].state === "M");
  if (owner !== undefined) m.memory[line] = m.caches[owner][line].data.slice();
  for (const c of holders) m.caches[c][line].state = "S";
  mine.data = m.memory[line].slice();
  mine.state = holders.length ? "S" : "E";
  return {
    machine: m, waited: true,
    text: owner !== undefined
      ? `${CORES[core]} waits: the newest copy is with ${CORES[owner]}. Now both have it, and neither may write without asking.`
      : `${CORES[core]} waits while the line is fetched.`,
  };
}

export function add(m0: Machine, core: number, line: number, slot: number, by: number): Result {
  const m = clone(m0), mine = m.caches[core][line];
  let waited = false, text = `${CORES[core]} already owns the line. No waiting.`;
  if (mine.state === "I" || mine.state === "S") {
    waited = true;
    const holders = others(core).filter((c) => m.caches[c][line].state !== "I");
    const owner = holders.find((c) => m.caches[c][line].state === "M");
    if (mine.state === "I") mine.data = (owner !== undefined ? m.caches[owner][line].data : m.memory[line]).slice();
    for (const c of holders) m.caches[c][line].state = "I";
    const names = holders.map((c) => CORES[c]).join(" and ");
    text = holders.length
      ? `${CORES[core]} waits: it takes the line, and ${names} ${holders.length > 1 ? "lose their copies" : "loses its copy"}.`
      : `${CORES[core]} waits while the line is fetched. Now it owns it.`;
  }
  mine.data[slot] += by;
  mine.state = "M";
  return { machine: m, waited, text };
}

/** The value a core would see now: the owner's copy if there is one, otherwise memory. */
export function current(m: Machine, line: number): number[] {
  return m.caches.map((c) => c[line]).find((c) => c.state === "M")?.data ?? m.memory[line];
}

export interface Tally { counts: number; waits: number }
export interface State {
  layout: Layout;
  machine: Machine;
  /** Counts a worker still keeps to itself (batched layout only). */
  pending: number[];
  counts: number;
  waits: number;
  prediction: string | null;
  last: string | null;
  results: Partial<Record<Layout, Tally>>;
}
export type Action =
  | { type: "layout"; value: Layout }
  | { type: "count"; worker: number }
  | { type: "metrics" }
  | { type: "run" }
  | { type: "predict"; value: string }
  | { type: "reset" };

const fresh = (layout: Layout) => ({ layout, machine: machine(layout), pending: [0, 0], counts: 0, waits: 0, last: null });
export const init = (): State => ({ ...fresh("packed"), prediction: null, results: {} });

function count(st: State, w: number): State {
  const { line, slot } = place(st.layout, w);
  let by = 1;
  const pending = st.pending.slice();
  if (st.layout === "batched") {
    pending[w]++;
    if (pending[w] < BATCH) {
      return { ...st, pending, counts: st.counts + 1, last: `${CORES[w]} counts in a register. The line is not involved.` };
    }
    by = pending[w];
    pending[w] = 0;
  }
  const r = add(st.machine, w, line, slot, by);
  return { ...st, pending, machine: r.machine, counts: st.counts + 1, waits: st.waits + (r.waited ? 1 : 0), last: r.text };
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "layout": return { ...st, ...fresh(a.value) };
    case "count": return count(st, a.worker);
    case "metrics": {
      let s = st;
      for (let line = 0; line < lineCount(st.layout); line++) {
        const r = read(s.machine, METRICS, line);
        s = { ...s, machine: r.machine, last: r.text };
      }
      return s;
    }
    case "run": {
      let s: State = { ...st, ...fresh(st.layout) };
      for (let i = 0; i < ROUNDS; i++) s = count(count(s, 0), 1);
      return { ...s, results: { ...st.results, [st.layout]: { counts: s.counts, waits: s.waits } } };
    }
    case "predict": return { ...st, prediction: a.value };
    case "reset": return init();
  }
}

/** Published totals per worker (for "single", one shared total). */
export function published(st: State): number[] {
  if (st.layout === "single") return [current(st.machine, 0)[0]];
  return [0, 1].map((w) => { const p = place(st.layout, w); return current(st.machine, p.line)[p.slot]; });
}
