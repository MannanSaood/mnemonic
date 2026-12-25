// Three controllers each keep a fleet of machines, and all three get the same trouble.
//
// After this, the reader can answer: why can a controller that compares what should be with what
// is forget everything it did? (Its work can be read from the outside. That needs two things: the
// list must include machines that are still booting, and a repeated order must be harmless.)
//
//   ready    every minute, counts the READY machines and orders (or deletes) the difference
//   memory   keeps a count in memory, changed by "machine stopped" messages; counts the ready
//            machines once, when it starts
//   compare  every minute, compares the wanted names with all listed names, booting ones too
//
// A machine takes BOOT minutes to become ready. Deleting is immediate. The provider refuses to
// create a name that exists. With the late list on, List answers with the state of LAG minutes
// ago. Pure state + step.

export const BOOT = 4, START = 6, MAX_WANT = 8, LAG = 2, MAX_MINUTE = 60, MAX_MACHINES = 24;

export type Kind = "ready" | "memory" | "compare";
export const KINDS: Kind[] = ["ready", "memory", "compare"];

export interface Machine { name: string; readyAt: number }
export interface Fleet {
  machines: Machine[];
  past: Machine[][];   // past[m]: the machines at the end of minute m
  ordered: number; deleted: number; refused: number; peak: number;
  count: number;       // used by "memory" only: how many it believes it has
  serial: number;      // for names that are never used twice
}
export type Goal = "swing" | "short" | "extra" | "refused" | "steady";
export interface State {
  minute: number; want: number;
  fleets: Record<Kind, Fleet>;
  messages: boolean; late: boolean;
  killed: number; lost: number; restarts: number; quiet: number; // quiet: minutes since the last disturbance
  last: string; done: Goal[];
}
export type Action =
  | { type: "kill"; n: number }
  | { type: "run"; minutes: number }
  | { type: "restart" }
  | { type: "want"; n: number }
  | { type: "messages" }
  | { type: "late" }
  | { type: "reset" };

export const isReady = (m: Machine, now: number) => m.readyAt <= now;
export const readyOf = (s: State, k: Kind) => s.fleets[k].machines.filter((m) => isReady(m, s.minute)).length;
export const bootingOf = (s: State, k: Kind) => s.fleets[k].machines.length - readyOf(s, k);

export function init(): State {
  const fleet = (): Fleet => {
    const machines = Array.from({ length: START }, (_, i) => ({ name: `render-${i}`, readyAt: 0 }));
    return { machines, past: [machines], ordered: 0, deleted: 0, refused: 0, peak: START, count: START, serial: 0 };
  };
  return {
    minute: 0, want: START, fleets: { ready: fleet(), memory: fleet(), compare: fleet() },
    messages: true, late: false, killed: 0, lost: 0, restarts: 0, quiet: 0, last: "", done: [],
  };
}

/** What the provider's List call answers, and the minute that the answer describes. */
function listed(s: State, f: Fleet): { machines: Machine[]; at: number } {
  if (!s.late) return { machines: f.machines, at: s.minute };
  const at = Math.max(0, s.minute - LAG);
  return { machines: f.past[at], at };
}

function create(f: Fleet, name: string, now: number): Fleet {
  if (f.machines.some((m) => m.name === name)) return { ...f, refused: f.refused + 1 };
  if (f.machines.length >= MAX_MACHINES) return f;
  return { ...f, machines: [...f.machines, { name, readyAt: now + BOOT }], ordered: f.ordered + 1 };
}
const fresh = (f: Fleet, now: number): Fleet => create({ ...f, serial: f.serial + 1 }, `x${f.serial + 1}`, now);
function remove(f: Fleet, name: string): Fleet {
  const machines = f.machines.filter((m) => m.name !== name);
  return machines.length === f.machines.length ? f : { ...f, machines, deleted: f.deleted + 1 };
}

/** One pass of one controller. */
function pass(s: State, k: Kind): Fleet {
  let f = s.fleets[k];
  const now = s.minute;
  if (k === "ready") {
    const list = listed(s, f), up = list.machines.filter((m) => isReady(m, list.at));
    for (let i = up.length; i < s.want; i++) f = fresh(f, now);
    for (const m of up.slice(s.want)) f = remove(f, m.name);
  } else if (k === "memory") {
    for (; f.count < s.want; f = { ...f, count: f.count + 1 }) f = fresh(f, now);
    for (; f.count > s.want; f = { ...f, count: f.count - 1 }) if (f.machines.length) f = remove(f, f.machines[f.machines.length - 1].name);
  } else {
    const names = listed(s, f).machines.map((m) => m.name);
    const want = Array.from({ length: s.want }, (_, i) => `render-${i}`);
    for (const n of want) if (!names.includes(n)) f = create(f, n, now);
    for (const n of names) if (!want.includes(n)) f = remove(f, n);
  }
  return { ...f, peak: Math.max(f.peak, f.machines.length) };
}

const map = (s: State, fn: (f: Fleet, k: Kind) => Fleet): Record<Kind, Fleet> =>
  ({ ready: fn(s.fleets.ready, "ready"), memory: fn(s.fleets.memory, "memory"), compare: fn(s.fleets.compare, "compare") });

function tick(s: State): State {
  const t: State = { ...s, minute: s.minute + 1, quiet: s.quiet + 1 };
  t.fleets = map(t, (_, k) => { const f = pass(t, k); return { ...f, past: [...f.past, f.machines] }; });
  return goals(t);
}

/** The memory controller believes all is well and nothing is booting, but the number is wrong. */
export const stuck = (s: State): number =>
  s.fleets.memory.count === s.want && bootingOf(s, "memory") === 0 ? s.fleets.memory.machines.length - s.want : 0;

function goals(s: State): State {
  const got = new Set(s.done), { ready, compare } = s.fleets;
  if (s.killed > 0 && ready.ordered > s.killed + MAX_WANT - START && ready.deleted > 0) got.add("swing");
  if (s.quiet > BOOT && stuck(s) < 0) got.add("short");
  if (s.quiet > BOOT && stuck(s) > 0) got.add("extra");
  if (compare.refused > 0) got.add("refused");
  if (s.killed > 0 && s.lost > 0 && s.restarts > 0 && s.quiet > BOOT && readyOf(s, "compare") === s.want && compare.machines.length === s.want) got.add("steady");
  return got.size === s.done.length ? s : { ...s, done: [...got] };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "kill": {
      const n = Math.min(a.n, ...KINDS.map((k) => s.fleets[k].machines.length));
      if (n < 1) return s;
      // each provider stops its oldest machines, so all three fleets lose the same number
      const fleets = map(s, (f) => ({ ...f, machines: f.machines.slice(n), count: s.messages ? f.count - n : f.count }));
      return {
        ...s, fleets, killed: s.killed + n, lost: s.lost + (s.messages ? 0 : n), quiet: 0,
        last: `${n === 1 ? "One machine" : `${n} machines`} stopped in every fleet. ${s.messages ? "The message arrives." : "The message is lost."}`,
      };
    }
    case "run": {
      let t = s;
      for (let i = 0; i < a.minutes && t.minute < MAX_MINUTE; i++) t = tick(t);
      if (t === s) return s;
      const w = KINDS.map((k) => t.fleets[k].ordered - s.fleets[k].ordered);
      return { ...t, last: `Minute ${t.minute}. ${w.some((x) => x) ? `New orders: ${w[0]} by the first, ${w[1]} by the second, ${w[2]} by the third.` : "Nobody ordered anything."}` };
    }
    case "restart": {
      const f = s.fleets.memory, list = listed(s, f);
      const count = list.machines.filter((m) => isReady(m, list.at)).length;
      return {
        ...s, fleets: { ...s.fleets, memory: { ...f, count } }, restarts: s.restarts + 1, quiet: 0,
        last: `All three controllers restarted. The second one counted ${count} ready machine${count === 1 ? "" : "s"} and starts from that. The others had nothing to forget.`,
      };
    }
    case "want": {
      const want = Math.max(1, Math.min(MAX_WANT, a.n));
      return want === s.want ? s : { ...s, want, quiet: 0, last: `The wanted number is now ${want}.` };
    }
    case "messages": return { ...s, messages: !s.messages };
    case "late": return { ...s, late: !s.late };
    case "reset": return init();
  }
}
