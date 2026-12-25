// After this, the reader can answer: what does one lock() cost, and which locks slow each other down?
// Insight: a lock is a few bytes in a cache line. Taking it is cheap if the line is already here, dearer if
// another core has it, and very dear if you must sleep. Two locks in one line share the second price,
// although nobody ever waits for the other's lock.

export type Layout = "packed" | "padded";
export type Tenants = "same" | "next" | "far";
export type Hold = "short" | "long";
export type Prediction = "no" | "twice" | "sleep";

/** What the model charges, in nanoseconds. Round numbers in the usual order of size. */
export const COST = { here: 20, fetch: 100, wake: 5000 };
export const HOLD: Record<Hold, number> = { short: 30, long: 20_000 };
/** A waiter looks again for this long before it asks the kernel to put it to sleep. */
export const PATIENCE = 2000;
export const USES = 1000;
/** Bytes of a Mutex<u64> on 64-bit Linux and Windows, and of a cache line. */
export const LOCK = 16, LINE = 64;

export interface Config { layout: Layout; tenants: Tenants; hold: Hold }
export interface Result { here: number; fetch: number; spin: number; sleep: number; perUse: number; calls: number }

export const slots = (t: Tenants): [number, number] => (t === "same" ? [0, 0] : t === "next" ? [0, 1] : [0, 4]);
export const lineOf = (slot: number, l: Layout) => (l === "padded" ? slot : Math.floor((slot * LOCK) / LINE));

/** Two workers, each taking its tenant's lock USES times. Every access to a line needs the line for itself. */
export function simulate(c: Config, workers = 2): Result {
  const slot = slots(c.tenants);
  const owner = new Map<number, number>(), lineFree = new Map<number, number>(), lockFree = new Map<number, number>();
  const clock = [0, 0], left = [workers > 0 ? USES : 0, workers > 1 ? USES : 0];
  const out: Result = { here: 0, fetch: 0, spin: 0, sleep: 0, perUse: 0, calls: 0 };
  /** Worker w touches a line at its clock; returns whether the line had to be fetched. */
  const touch = (w: number, line: number): boolean => {
    const away = owner.has(line) && owner.get(line) !== w;
    const from = Math.max(clock[w], lineFree.get(line) ?? 0);
    clock[w] = from + (away ? COST.fetch : COST.here);
    lineFree.set(line, clock[w]);
    owner.set(line, w);
    return away;
  };
  while (left[0] || left[1]) {
    const w = !left[1] || (left[0] && clock[0] <= clock[1]) ? 0 : 1;
    const line = lineOf(slot[w], c.layout);
    const away = touch(w, line);
    const wait = (lockFree.get(slot[w]) ?? 0) - clock[w];
    if (wait > PATIENCE) { clock[w] += wait + COST.wake; out.sleep++; out.calls += 2; owner.set(line, w); }
    else if (wait > 0) { clock[w] += wait + COST.fetch; out.spin++; owner.set(line, w); }
    else if (away) out.fetch++; else out.here++;
    clock[w] += HOLD[c.hold]; // the work under the lock, then the store that lets go
    lockFree.set(slot[w], clock[w]);
    clock[w] += COST.here;
    left[w]--;
  }
  const uses = USES * workers;
  out.perUse = Math.round((clock[0] + clock[1] - uses * HOLD[c.hold]) / uses);
  return out;
}

export interface State { config: Config; prediction: Prediction | null; result: (Result & { config: Config }) | null; runs: (Result & { config: Config })[]; revealed: boolean }
export type Action =
  | { type: "predict"; value: Prediction } | { type: "set"; value: Partial<Config> } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ config: { layout: "packed", tenants: "next", hold: "short" }, prediction: null, result: null, runs: [], revealed: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "set": return { ...s, config: { ...s.config, ...a.value }, result: null };
    case "run": {
      const result = { ...simulate(s.config), config: s.config };
      const key = (c: Config) => `${c.layout}${c.tenants}${c.hold}`;
      return { ...s, result, runs: [...s.runs.filter((r) => key(r.config) !== key(s.config)), result],
        revealed: s.revealed || (s.config.tenants === "next" && s.config.layout === "packed" && s.config.hold === "short") };
    }
    case "reset": return init();
  }
}
