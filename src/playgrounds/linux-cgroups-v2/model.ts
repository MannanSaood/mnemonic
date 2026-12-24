// Purpose: after this, the reader can answer "My cgroup has no limit. Why is it throttled or
// killed?" and "I gave my service a weight of 1000. Why did nothing change?"
// Insight: there is one tree, and a limit on a node applies to everything below it. A weight only
// divides a CPU that several want, and only among the children of one parent.
//
// The model: an 8 CPU, 16 GB host with two slices and three services. CPU is a fluid model of one
// 100 ms period: runnable threads share the CPUs by weight, level by level, and a group that has
// used its cpu.max quota stops until the period ends. Memory is charged from the leaf upwards, and
// the first node that would go over its memory.max starts the OOM killer among its own processes.
// Simplified: threads are always busy, no page cache to reclaim, no swap, one process per service.

export const CPUS = 8;
export const HOST_GB = 16;
export const PERIOD = 100;
export const LEAVES = ["ledger", "export", "index"] as const;
export const SLICES = ["payments", "batch"] as const;
export type Leaf = (typeof LEAVES)[number];
export type Slice = (typeof SLICES)[number];
export type NodeId = Leaf | Slice;
export const NAME: Record<NodeId | "root", string> = { root: "/ (the host)", payments: "payments.slice", ledger: "ledger.service", export: "export.service", batch: "batch.slice", index: "index.service" };
export const PARENT: Record<Leaf, Slice> = { ledger: "payments", export: "payments", index: "batch" };
export const kids = (s: Slice) => LEAVES.filter((l) => PARENT[l] === s);

export const THREADS = [0, 2, 4, 8] as const;
export const WEIGHTS = [100, 300, 1000] as const;
/** 0 stands for "max", no limit. */
export const CPU_MAX = [0, 1, 2, 4] as const;
export const MEM_MAX = [0, 2, 4, 8] as const;

export type Resource = "cpu" | "memory";
export type Guess = "one" | "two" | "four";
export interface Limits { weight: number; cpuMax: number; memMax: number }
export interface Event { id: number; ok: boolean; text: string; path: string[] }
export interface Kill { asked: Leaf; at: NodeId | "root"; victim: Leaf }
export interface State {
  resource: Resource;
  nodes: Record<NodeId, Limits>;
  threads: Record<Leaf, number>;
  mem: Record<Leaf, number>;
  kill: Kill | null;
  ran: boolean;
  prediction: Guess | null;
  events: Event[];
  nextEvent: number;
}
export type Action =
  | { type: "predict"; value: Guess }
  | { type: "run" }
  | { type: "resource"; value: Resource }
  | { type: "threads"; leaf: Leaf; value: number }
  | { type: "set"; node: NodeId; key: keyof Limits; value: number }
  | { type: "alloc"; leaf: Leaf }
  | { type: "reset" };

export function init(): State {
  const plain: Limits = { weight: 100, cpuMax: 0, memMax: 0 };
  return {
    resource: "cpu",
    nodes: { payments: plain, batch: plain, ledger: { ...plain, weight: 300 }, export: plain, index: plain },
    threads: { ledger: 4, export: 4, index: 0 },
    mem: { ledger: 1, export: 1, index: 1 },
    kill: null, ran: false, prediction: null, events: [], nextEvent: 1,
  };
}

/** Divide `cap` by weight. Nobody gets more than they want, and what they leave goes to the rest. */
export function divide(cap: number, items: { want: number; weight: number }[]): number[] {
  const got = items.map(() => 0);
  let open = items.map((_, i) => i).filter((i) => items[i].want > 0), left = cap;
  while (open.length && left > 1e-9) {
    const total = open.reduce((n, i) => n + items[i].weight, 0);
    const full = open.filter((i) => items[i].want <= (left * items[i].weight) / total + 1e-9);
    if (!full.length) { for (const i of open) got[i] = (left * items[i].weight) / total; break; }
    for (const i of full) { got[i] = items[i].want; left -= items[i].want; }
    open = open.filter((i) => !full.includes(i));
  }
  return got;
}
function rates(s: State, stopped: Set<NodeId>): Record<Leaf, number> {
  const want = (l: Leaf) => (stopped.has(l) || stopped.has(PARENT[l]) ? 0 : s.threads[l]);
  const perSlice = divide(CPUS, SLICES.map((x) => ({ want: kids(x).reduce((n, l) => n + want(l), 0), weight: s.nodes[x].weight })));
  const out = { ledger: 0, export: 0, index: 0 };
  SLICES.forEach((x, i) => {
    const got = divide(perSlice[i], kids(x).map((l) => ({ want: want(l), weight: s.nodes[l].weight })));
    kids(x).forEach((l, j) => { out[l] = got[j]; });
  });
  return out;
}

export interface LeafRun { want: number; got: number; stopAt: number; by: NodeId | null; short: boolean }
export interface Run { leaf: Record<Leaf, LeafRun>; idle: number; contended: boolean }
/** One period, moving from one quota running out to the next. */
export function run(s: State): Run {
  const used: Record<NodeId, number> = { payments: 0, batch: 0, ledger: 0, export: 0, index: 0 };
  const stopped = new Set<NodeId>();
  const leaf = Object.fromEntries(LEAVES.map((l) => [l, { want: s.threads[l], got: 0, stopAt: PERIOD, by: null, short: false }])) as unknown as Record<Leaf, LeafRun>;
  let t = 0, contended = false;
  while (t < PERIOD - 1e-9) {
    const r = rates(s, stopped);
    const speed = (n: NodeId) => (n in PARENT ? r[n as Leaf] : kids(n as Slice).reduce((a, l) => a + r[l], 0));
    let dt = PERIOD - t;
    const limited = ([...LEAVES, ...SLICES] as NodeId[]).filter((n) => s.nodes[n].cpuMax > 0 && !stopped.has(n) && speed(n) > 1e-9);
    for (const n of limited) dt = Math.min(dt, (s.nodes[n].cpuMax * PERIOD - used[n]) / speed(n));
    for (const l of LEAVES) {
      used[l] += r[l] * dt; used[PARENT[l]] += r[l] * dt;
      if (r[l] > 0 && r[l] < s.threads[l] - 1e-9) { leaf[l].short = true; contended = true; }
    }
    t += dt;
    if (t >= PERIOD - 1e-9) break;
    for (const n of limited) if (used[n] >= s.nodes[n].cpuMax * PERIOD - 1e-6) {
      stopped.add(n);
      for (const l of LEAVES) if ((l === n || PARENT[l] === n) && !leaf[l].by && s.threads[l] > 0) { leaf[l].by = n; leaf[l].stopAt = t; }
    }
  }
  let sum = 0;
  for (const l of LEAVES) { leaf[l].got = used[l] / PERIOD; sum += leaf[l].got; }
  return { leaf, idle: CPUS - sum, contended };
}

export const memOf = (s: State, n: NodeId | "root"): number =>
  n === "root" ? LEAVES.reduce((a, l) => a + s.mem[l], 0) : n in PARENT ? s.mem[n as Leaf] : kids(n as Slice).reduce((a, l) => a + s.mem[l], 0);

function log(s: State, ok: boolean, text: string, path: string[]): State {
  return { ...s, events: [{ id: s.nextEvent, ok, text, path }, ...s.events].slice(0, 4), nextEvent: s.nextEvent + 1 };
}
export const cpus = (n: number) => `${n.toFixed(n % 1 > 0.004 && n % 1 < 0.996 ? 2 : 0)} CPU${Math.abs(n - 1) < 0.005 ? "" : "s"}`;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.prediction ? s : { ...s, prediction: a.value };
    case "run": return { ...s, ran: true };
    case "resource": return { ...s, resource: a.value };
    case "threads": return { ...s, threads: { ...s.threads, [a.leaf]: a.value } };
    case "set": return { ...s, nodes: { ...s.nodes, [a.node]: { ...s.nodes[a.node], [a.key]: a.value } } };
    case "alloc": {
      const up: (NodeId | "root")[] = [a.leaf, PARENT[a.leaf], "root"];
      const limit = (n: NodeId | "root") => (n === "root" ? HOST_GB : s.nodes[n].memMax || Infinity);
      const over = up.find((n) => memOf(s, n) + 1 > limit(n));
      const path = up.slice(0, over ? up.indexOf(over) + 1 : 3).map((n) => NAME[n]);
      if (!over) return log({ ...s, mem: { ...s.mem, [a.leaf]: s.mem[a.leaf] + 1 } }, true, `1 GB charged to ${NAME[a.leaf]} and to every group above it.`, path);
      const pool = over === "root" ? [...LEAVES] : over in PARENT ? [over as Leaf] : kids(over as Slice);
      const victim = pool.reduce((x, y) => (s.mem[y] > s.mem[x] ? y : x));
      const mem = { ...s.mem, [victim]: 0 };
      if (victim !== a.leaf) mem[a.leaf] += 1;
      const own = over === a.leaf ? "its own limit" : over === "root" ? "the host's memory" : `the ${limit(over)} GB of ${NAME[over]}`;
      return log({ ...s, mem, kill: { asked: a.leaf, at: over, victim } }, false, `${NAME[a.leaf]} asked for 1 GB more and hit ${own}. The kernel killed ${NAME[victim]}, the largest process ${over === "root" ? "on the host" : "in there"}.`, [...path, `kill ${victim}`]);
    }
  }
}
