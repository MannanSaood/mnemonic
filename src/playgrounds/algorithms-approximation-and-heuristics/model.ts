// How far from the best: services with a memory need are placed on 16 GB nodes. A placement is shown
// beside a lower bound, a number of nodes that no placement can beat.
//
// After this, the reader can answer: how can I know that my answer is close to the best one when I
// cannot find the best one?
//
// The best placement is never computed. All that the screen says follows from the bound.
// Plain state + a pure step function, so it can be tested without a browser.

export const CAP = 16;
export type Method = "arrival" | "largest";
export type Prediction = "method" | "total" | "all";
export type CaseId = "start" | "stuck" | "gap";
export interface Service { id: number; name: string; gb: number }

const make = (gbs: readonly number[]): Service[] => gbs.map((gb, id) => ({ id, name: NAMES[id], gb }));
const NAMES = ["api", "auth", "cart", "feed", "mail", "pay", "search", "tax", "web"];
export const CASES: Record<CaseId, { label: string; list: Service[] }> = {
  start: { label: "Cluster A", list: make([6, 4, 8, 9, 7, 11, 9, 8]) },
  stuck: { label: "Cluster B", list: make([9, 9, 7, 5, 3, 3, 3, 5, 4]) },
  gap: { label: "Cluster C", list: make([6, 6, 6, 6, 6, 6, 6]) },
};

export const total = (list: readonly Service[]) => list.reduce((n, s) => n + s.gb, 0);
export const byMemory = (list: readonly Service[]) => Math.ceil(total(list) / CAP);
/** Services above a third of a node: at most two of them fit on one. */
export const byLarge = (list: readonly Service[]) => Math.ceil(list.filter((s) => 3 * s.gb > CAP).length / 2);
export const atLeast = (list: readonly Service[], sharp: boolean) => Math.max(byMemory(list), sharp ? byLarge(list) : 0);

/** First fit: the first node with room gets the service. Returns the node of each service. */
export function firstFit(list: readonly Service[], method: Method): number[] {
  const used: number[] = [], where = list.map(() => -1);
  const order = method === "arrival" ? list : [...list].sort((a, b) => b.gb - a.gb);
  for (const s of order) {
    let n = used.findIndex((u) => u + s.gb <= CAP);
    if (n < 0) n = used.push(0) - 1;
    used[n] += s.gb;
    where[list.indexOf(s)] = n;
  }
  return where;
}
/** The services on each node, without empty nodes. */
export function nodesOf(list: readonly Service[], where: readonly number[]): Service[][] {
  const out: Service[][] = [];
  list.forEach((s, i) => (out[where[i]] ??= []).push(s));
  return out.filter((n) => n?.length);
}

export const RUNS = 1000, SERVICES = 30;
export interface Trial { hit: Record<Method, number>; worst: Record<Method, number> }
/** Place 1,000 random clusters and compare both orders with the bound. */
export function trial(seed: number): { result: Trial; seed: number } {
  const rnd = (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
  const result: Trial = { hit: { arrival: 0, largest: 0 }, worst: { arrival: 0, largest: 0 } };
  for (let r = 0; r < RUNS; r++) {
    const list = Array.from({ length: SERVICES }, (_, id) => ({ id, name: "", gb: 2 + rnd(9) }));
    const low = atLeast(list, true);
    for (const m of ["arrival", "largest"] as const) {
      const over = Math.max(...firstFit(list, m)) + 1 - low;
      if (over === 0) result.hit[m]++;
      result.worst[m] = Math.max(result.worst[m], over);
    }
  }
  return { result, seed };
}

export interface State {
  which: CaseId;
  where: number[] | null; // node of each service, once a method has run
  first: number; // nodes that the method needed, before the reader's moves
  method: Method;
  held: number | null; // the service that the reader is moving
  moves: number;
  sharp: boolean;
  trial: Trial | null;
  seed: number;
  note: string;
  prediction: Prediction | null;
  revealed: boolean;
}
export const init = (): State => ({
  which: "start", where: null, first: 0, method: "arrival", held: null, moves: 0, sharp: false, trial: null, seed: 5,
  note: "Eight services wait for a node. Choose an order.", prediction: null, revealed: false,
});

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "place"; method: Method }
  | { type: "hold"; id: number } // pick up a service, or put it down again
  | { type: "move"; node: number } // the held service goes to this node; past the last one opens a new node
  | { type: "load"; which: CaseId }
  | { type: "sharp" }
  | { type: "random" }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  const list = CASES[s.which].list;
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "place": {
      const where = firstFit(list, a.method), first = Math.max(...where) + 1;
      return { ...s, where, first, method: a.method, held: null, moves: 0, revealed: true, note: `${a.method === "arrival" ? "First fit in the given order" : "Largest first"} needs ${first} nodes. To move a service, press it and then a node.` };
    }
    case "hold": {
      const x = list[a.id];
      return !s.where || !x ? s : { ...s, held: s.held === a.id ? null : a.id, note: s.held === a.id ? "Put down." : `Moving ${x.name}, ${x.gb} GB. Now press a node.` };
    }
    case "move": {
      if (!s.where || s.held === null) return s;
      const x = list[s.held], count = nodesOf(list, s.where).length;
      if (a.node < 0 || a.node > count || s.where[s.held] === a.node) return { ...s, held: null, note: `${x.name} stays where it is.` };
      const room = CAP - list.reduce((n, o, i) => n + (s.where![i] === a.node ? o.gb : 0), 0);
      if (room < x.gb) return { ...s, note: `${x.name} needs ${x.gb} GB and node ${a.node + 1} has ${room} free.` };
      const moved = s.where.map((n, i) => (i === s.held ? a.node : n));
      const kept = [...new Set(moved)].sort((p, q) => p - q); // an emptied node goes away
      const where = moved.map((n) => kept.indexOf(n)), now = kept.length;
      return { ...s, where, held: null, moves: s.moves + 1, note: now < count ? `Node ${s.where[s.held] + 1} is empty and can go. ${now} nodes left.` : `Moved ${x.name} to node ${where[s.held] + 1}.` };
    }
    case "load": return { ...s, which: a.which, where: null, first: 0, held: null, moves: 0, sharp: false, note: `${CASES[a.which].label}: ${CASES[a.which].list.length} services wait for a node. Choose an order.` };
    case "sharp": return { ...s, sharp: !s.sharp, note: s.sharp ? "Back to counting memory only." : `${list.filter((x) => 3 * x.gb > CAP).length} services need more than a third of a node. No three of them fit on one.` };
    case "random": {
      const { result, seed } = trial(s.seed);
      return { ...s, trial: result, seed, revealed: true };
    }
    case "reset": return init();
  }
}

const nodes = (n: number) => `${n} ${n === 1 ? "node" : "nodes"}`;
/** What the reader may claim about the placement on show. */
export function claim(s: State): { nodes: number; low: number; text: string } | null {
  if (!s.where) return null;
  const list = CASES[s.which].list, n = nodesOf(list, s.where).length, low = atLeast(list, s.sharp), over = n - low;
  return { nodes: n, low, text: over === 0
    ? "It meets the bound, so no placement uses fewer. You can stop."
    : `At most ${over} too many. Either a better placement exists, or the bound is too low.` };
}

/** The closing sentence, from the reader's own placement. */
export function summary(s: State): string {
  if (!s.revealed) return "";
  const parts: string[] = [], c = claim(s);
  if (c) {
    const how = s.moves && c.nodes < s.first ? `, and ${s.moves === 1 ? "one move" : `${s.moves} moves`} by hand brought it to ${nodes(c.nodes)}` : "";
    parts.push(`${s.method === "arrival" ? "First fit" : "Largest first"} used ${nodes(s.first)} for ${CASES[s.which].label}${how}.`);
    parts.push(c.nodes === c.low
      ? `${nodes(c.low)[0].toUpperCase()}${nodes(c.low).slice(1)} are needed in any case, so this is the best there is. You know that without having tried every placement.`
      : `At least ${c.low} are needed, so you can be at most ${c.nodes - c.low} above the best.`);
  }
  if (s.trial) parts.push(`On ${RUNS.toLocaleString("en-US")} random clusters, largest first met the bound ${s.trial.hit.largest} times and was never more than ${s.trial.worst.largest} above it.`);
  parts.push("A lower bound is what turns a placement that looks good into one with a known distance from the best.");
  return parts.join(" ");
}
