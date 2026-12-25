// After this, the reader can answer: which network is fast enough for my traffic, and what is it waiting for?
// Insight: a transfer in which everybody takes part is as slow as the link with the most flows on it. The
// length of the paths and the number of switches do not show this link. You have to route the traffic and count.

export const RACKS = 16, PER_RACK = 4, SERVERS = RACKS * PER_RACK;
export type Kind = "tree" | "grid" | "spine1" | "spine2" | "spine4";
export type Pattern = "all" | "next" | "one";
export type Prediction = "slower" | "same" | "faster";
export interface Node { id: number; x: number; y: number; rack: boolean }
export interface Net { nodes: Node[]; links: [number, number][]; route: (a: number, b: number) => number[] }

const rackOf = (server: number) => Math.floor(server / PER_RACK);
const spines = (kind: Kind) => (kind === "spine1" ? 1 : kind === "spine2" ? 2 : 4);

export function network(kind: Kind): Net {
  if (kind === "tree") {
    // Numbered like a heap: 1 is the root, 16 to 31 are the racks, and the parent of k is k / 2.
    const nodes = Array.from({ length: 31 }, (_, i) => {
      const id = i + 1, depth = Math.floor(Math.log2(id)), width = 2 ** depth;
      return { id, x: (360 * (id - width + 0.5)) / width, y: 20 + depth * 42, rack: depth === 4 };
    });
    const route = (a: number, b: number) => {
      const up = [16 + rackOf(a)], down = [16 + rackOf(b)];
      while (up.at(-1) !== down[0]) { up.push(up.at(-1)! >> 1); if (up.at(-1) !== down[0]) down.unshift(down[0] >> 1); }
      return [...up, ...down.slice(1)];
    };
    return { nodes, links: nodes.slice(1).map((n) => [n.id >> 1, n.id]), route };
  }
  if (kind === "grid") {
    const nodes = Array.from({ length: 16 }, (_, id) => ({ id, x: 60 + 80 * (id % 4), y: 20 + 56 * Math.floor(id / 4), rack: true }));
    const links = nodes.flatMap(({ id }) => [...(id % 4 < 3 ? [[id, id + 1]] : []), ...(id < 12 ? [[id, id + 4]] : [])]) as [number, number][];
    // First along the row, then along the column.
    const route = (a: number, b: number) => {
      const path = [rackOf(a)], to = rackOf(b);
      while (path.at(-1)! % 4 !== to % 4) path.push(path.at(-1)! + Math.sign((to % 4) - (path.at(-1)! % 4)));
      while (path.at(-1) !== to) path.push(path.at(-1)! + 4 * Math.sign(to - path.at(-1)!));
      return path;
    };
    return { nodes, links, route };
  }
  const n = spines(kind);
  const nodes = [
    ...Array.from({ length: RACKS }, (_, id) => ({ id, x: 11 + 22.5 * id, y: 170, rack: true })),
    ...Array.from({ length: n }, (_, s) => ({ id: RACKS + s, x: (360 * (s + 0.5)) / n, y: 30, rack: false })),
  ];
  const links = Array.from({ length: RACKS * n }, (_, i) => [Math.floor(i / n), RACKS + (i % n)] as [number, number]);
  return { nodes, links, route: (a, b) => (rackOf(a) === rackOf(b) ? [rackOf(a)] : [rackOf(a), RACKS + ((a + b) % n), rackOf(b)]) };
}

/** Who sends to whom. */
export function flows(pattern: Pattern): [number, number][] {
  const all = Array.from({ length: SERVERS }, (_, i) => i);
  if (pattern === "all") return all.flatMap((a) => all.filter((b) => b !== a).map((b) => [a, b] as [number, number]));
  if (pattern === "next") return all.map((a) => [a, (a + PER_RACK) % SERVERS]);
  return all.slice(1).map((a) => [a, 0]);
}

export interface Rating { longest: number; switches: number; cables: number; load: Map<string, number>; hottest: number; where: "server" | "switch" }
export function rate(kind: Kind, pattern: Pattern): Rating {
  const net = network(kind), load = new Map<string, number>();
  const add = (link: string) => load.set(link, (load.get(link) ?? 0) + 1);
  for (const [a, b] of flows(pattern)) {
    const path = net.route(a, b);
    add(`from ${a}`); add(`to ${b}`);
    for (let i = 1; i < path.length; i++) add(`${path[i - 1]}>${path[i]}`);
  }
  let longest = 0;
  for (const [a, b] of flows("all")) longest = Math.max(longest, net.route(a, b).length + 1);
  const hottest = Math.max(...load.values());
  const server = [...load].some(([k, v]) => v === hottest && !k.includes(">"));
  return { longest, switches: net.nodes.length, cables: net.links.length, load, hottest, where: server ? "server" : "switch" };
}
/** Each flow carries 1 GB, and each cable 10 Gbit per second. */
export const seconds = (hottest: number) => (hottest * 8) / 10;

export interface State { kind: Kind; pattern: Pattern; prediction: Prediction | null; revealed: boolean }
export type Action = { type: "predict"; value: Prediction } | { type: "kind"; value: Kind } | { type: "pattern"; value: Pattern } | { type: "reset" };
export const init = (): State => ({ kind: "tree", pattern: "all", prediction: null, revealed: false });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "kind": return { ...s, kind: a.value, revealed: s.revealed || (a.value === "grid" && s.pattern === "all") };
    case "pattern": return { ...s, pattern: a.value, revealed: s.revealed || (a.value === "all" && s.kind === "grid") };
    case "reset": return init();
  }
}
