// How the scheduler places pods: four nodes, a running fleet, and one new pod at a time.
//
// After this, the reader can answer: why can a cluster that is a quarter used refuse a pod?
// (The scheduler first drops every node that cannot hold the pod, then scores the rest. Both
// steps use the sum of requests. Use never enters. And a pod needs its room on ONE node, so free
// CPU spread over several nodes does not add up.)
//
// The reader plays the scheduler: set the new pod's requests, click the node it will land on or
// "nowhere", and see each node's filter verdict and score. Levers: how far the fleet's requests
// sit above real use, the scoring strategy, and a toleration for the tainted node.
//
// Simplified: two of the default score plugins are modelled, NodeResourcesFit (LeastAllocated by
// default, or MostAllocated) and the balance of CPU against memory after placement. Affinity,
// topology spread, ports and volumes are left out. The real scheduler breaks ties at random; the
// model takes the first node. Changing the fleet or the strategy redeploys every pod, because
// running pods are never moved. Units: millicores and MiB.
// Pure functions + step, tested in tests/kubernetes-scheduler-placement.test.ts.

export interface Node { name: string; cpu: number; mem: number; taint: string | null }
export const NODES: Node[] = [
  { name: "node-a", cpu: 4000, mem: 16384, taint: null },
  { name: "node-b", cpu: 4000, mem: 16384, taint: null },
  { name: "node-c", cpu: 4000, mem: 16384, taint: null },
  { name: "gpu-1", cpu: 8000, mem: 32768, taint: "gpu" },
];

export interface Pod { name: string; cpu: number; mem: number; useCpu: number; tolerates: boolean }
/** The running fleet, by real use. Its requests are these numbers times `pad`. */
export const FLEET = [
  { name: "checkout", n: 3, cpu: 300, mem: 1024 },
  { name: "search", n: 3, cpu: 400, mem: 1536 },
  { name: "worker", n: 3, cpu: 300, mem: 768 },
];

export type Strategy = "spread" | "pack";
export interface Settings { pad: number; strategy: Strategy }
export interface Ask { cpu: number; mem: number; tolerates: boolean }
export interface NodeView { reqCpu: number; reqMem: number; useCpu: number; pods: Pod[] }
export interface Verdict { reasons: string[]; score: number | null; room: number; balance: number }
export interface Placement { pod: Pod; node: number | null; verdicts: Verdict[]; message: string | null }

export const empty = (): NodeView[] => NODES.map(() => ({ reqCpu: 0, reqMem: 0, useCpu: 0, pods: [] }));

/** Phase one: why this node cannot take the pod. Empty means it can. */
export function filter(node: Node, v: NodeView, pod: Pod): string[] {
  if (node.taint && !pod.tolerates) return ["node(s) had untolerated taint(s)"];
  const out: string[] = [];
  if (pod.cpu > node.cpu - v.reqCpu) out.push("Insufficient cpu");
  if (pod.mem > node.mem - v.reqMem) out.push("Insufficient memory");
  return out;
}

/** Phase two: 0 to 100 for room (or for fullness, when packing), plus 0 to 100 for balance. */
export function score(node: Node, v: NodeView, pod: Pod, strategy: Strategy): { room: number; balance: number } {
  const c = (v.reqCpu + pod.cpu) / node.cpu, m = (v.reqMem + pod.mem) / node.mem;
  const full = Math.floor((Math.floor(c * 100) + Math.floor(m * 100)) / 2);
  const free = Math.floor((Math.floor((1 - c) * 100) + Math.floor((1 - m) * 100)) / 2);
  return { room: strategy === "pack" ? full : free, balance: Math.floor((1 - Math.abs(c - m) / 2) * 100) };
}

export function place(views: NodeView[], pod: Pod, strategy: Strategy): Placement {
  const verdicts = NODES.map((n, i): Verdict => {
    const reasons = filter(n, views[i], pod);
    if (reasons.length) return { reasons, score: null, room: 0, balance: 0 };
    const s = score(n, views[i], pod, strategy);
    return { reasons, score: s.room + s.balance, ...s };
  });
  let best: number | null = null;
  verdicts.forEach((v, i) => { if (v.score !== null && (best === null || v.score > verdicts[best].score!)) best = i; });
  if (best === null) {
    const count = new Map<string, number>();
    for (const v of verdicts) for (const r of v.reasons) count.set(r, (count.get(r) ?? 0) + 1);
    const list = [...count].map(([r, n]) => `${n} ${r}`).sort().join(", ");
    return { pod, node: null, verdicts, message: `0/${NODES.length} nodes are available: ${list}.` };
  }
  return { pod, node: best, verdicts, message: null };
}

export function add(views: NodeView[], pod: Pod, i: number): NodeView[] {
  return views.map((v, j) => (j === i ? { reqCpu: v.reqCpu + pod.cpu, reqMem: v.reqMem + pod.mem, useCpu: v.useCpu + pod.useCpu, pods: [...v.pods, pod] } : v));
}

/** Deploy the whole fleet, one pod after another, onto empty nodes. */
export function deployFleet(s: Settings): { views: NodeView[]; unplaced: number } {
  let views = empty(), unplaced = 0;
  for (const f of FLEET) for (let k = 0; k < f.n; k++) {
    const pod: Pod = { name: f.name, cpu: Math.round(f.cpu * s.pad), mem: Math.round(f.mem * s.pad), useCpu: f.cpu, tolerates: false };
    const p = place(views, pod, s.strategy);
    if (p.node === null) unplaced++; else views = add(views, pod, p.node);
  }
  return { views, unplaced };
}

export interface Totals { cap: number; req: number; use: number; free: number; largest: number }
/** CPU on the nodes this pod may use at all. */
export function totals(views: NodeView[], tolerates: boolean): Totals {
  const t = { cap: 0, req: 0, use: 0, free: 0, largest: 0 };
  NODES.forEach((n, i) => {
    if (n.taint && !tolerates) return;
    const free = n.cpu - views[i].reqCpu;
    t.cap += n.cpu; t.req += views[i].reqCpu; t.use += views[i].useCpu; t.free += free; t.largest = Math.max(t.largest, free);
  });
  return t;
}

/* ---------------- the reader's session ---------------- */

export interface Goals { idleRefusal: boolean; sumEnough: boolean; rightsize: boolean; pack: boolean; taint: boolean }
export interface State {
  settings: Settings;
  ask: Ask;
  views: NodeView[];
  unplaced: number;
  last: (Placement & { guess: number | null; before: Totals }) | null;
  right: number;
  calls: number;
  found: Goals;
}
export type Action =
  | { type: "ask"; patch: Partial<Ask> }
  | { type: "settings"; patch: Partial<Settings> }
  | { type: "launch"; guess: number | null }
  | { type: "clear" }
  | { type: "reset" };

export const START: Settings = { pad: 3, strategy: "spread" };
export const REPORT: Ask = { cpu: 2000, mem: 4096, tolerates: false };

export function init(): State {
  return {
    settings: START, ask: REPORT, ...deployFleet(START), last: null, right: 0, calls: 0,
    found: { idleRefusal: false, sumEnough: false, rightsize: false, pack: false, taint: false },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "ask": return { ...s, ask: { ...s.ask, ...a.patch }, last: null };
    case "settings": {
      const settings = { ...s.settings, ...a.patch };
      return { ...s, settings, ...deployFleet(settings), last: null };
    }
    case "clear": return { ...s, ...deployFleet(s.settings), last: null };
    case "launch": {
      const pod: Pod = { name: "report", cpu: s.ask.cpu, mem: s.ask.mem, useCpu: Math.round(s.ask.cpu / 2), tolerates: s.ask.tolerates };
      const p = place(s.views, pod, s.settings.strategy);
      const before = totals(s.views, pod.tolerates);
      const big = pod.cpu >= REPORT.cpu, normal = p.node !== null && NODES[p.node].taint === null;
      const refused = p.node === null;
      return {
        ...s,
        views: p.node === null ? s.views : add(s.views, pod, p.node),
        last: { ...p, guess: a.guess, before },
        calls: s.calls + 1,
        right: s.right + (a.guess === p.node ? 1 : 0),
        found: {
          idleRefusal: s.found.idleRefusal || (refused && before.use / before.cap < 0.5),
          sumEnough: s.found.sumEnough || (refused && before.free >= pod.cpu),
          rightsize: s.found.rightsize || (big && normal && s.settings.pad < START.pad && s.settings.strategy === "spread"),
          pack: s.found.pack || (big && normal && s.settings.strategy === "pack"),
          taint: s.found.taint || (p.node !== null && NODES[p.node].taint !== null),
        },
      };
    }
    case "reset": return init();
  }
}
