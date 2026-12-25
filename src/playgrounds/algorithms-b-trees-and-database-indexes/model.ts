// How wide is a node: find an order number by reading nodes of a search tree, and choose how many
// ways each node splits the rest.
//
// After this, the reader can answer: why do indexes on disk use nodes with hundreds of keys, and why
// not nodes that are wider still?
//
// Part one is a real search over 1,000 numbers. Each node that the reader opens is one read and
// splits the remaining range into WAYS parts. Part two prices a lookup among a billion keys: reads per
// lookup times the time of one read, which is a fixed wait plus the transfer of the node's bytes.
// Plain state + a pure step function, so it can be tested without a browser.

export const COUNT = 1000;
export const WAYS = [2, 4, 10, 32] as const;
export type Ways = (typeof WAYS)[number];
export const TARGETS = [742, 318, 905, 67] as const;

export const ROWS = 1_000_000_000, ENTRY = 16; // bytes for a key and a page number
export const WAIT_US = 100, BYTES_PER_US = 2000; // assumed SSD: 0.1 ms per read plus 2 GB per second
export const SIZES = [32, 256, 4096, 16384, 65536, 1048576, 16777216] as const; // node size in bytes
export type Size = (typeof SIZES)[number];
export type Prediction = "three" | "ten" | "thirty";

export interface State {
  ways: Ways;
  round: number; // which target
  lo: number; size: number; // the range that is left
  reads: number; // nodes read, the open one included
  wrong: boolean;
  found: boolean;
  tried: Partial<Record<Ways, number>>; // reads needed for each width the reader finished
  node: Size;
  priced: Size[];
  prediction: Prediction | null;
}
export const init = (): State => ({ ways: 2, round: 0, lo: 0, size: COUNT, reads: 1, wrong: false, found: false, tried: {}, node: 32, priced: [], prediction: null });
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "ways"; ways: Ways }
  | { type: "part"; from: number }
  | { type: "node"; node: Size }
  | { type: "reset" };

export interface Part { from: number; to: number }
/** How a node splits the range that is left. */
export function parts(s: Pick<State, "lo" | "size" | "ways">): Part[] {
  const width = Math.ceil(s.size / s.ways), out: Part[] = [];
  for (let from = s.lo; from < s.lo + s.size; from += width) out.push({ from, to: Math.min(from + width, s.lo + s.size) });
  return out;
}
export const target = (s: Pick<State, "round">) => TARGETS[s.round % TARGETS.length];

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.priced.length ? s : { ...s, prediction: a.value };
    case "ways": return { ...s, ways: a.ways, round: s.found ? s.round + 1 : s.round, lo: 0, size: COUNT, reads: 1, wrong: false, found: false };
    case "part": {
      const p = parts(s).find((x) => x.from === a.from), t = target(s);
      if (s.found || !p) return s;
      if (t < p.from || t >= p.to) return { ...s, wrong: true };
      if (p.to - p.from === 1) return { ...s, lo: p.from, size: 1, wrong: false, found: true, tried: { ...s.tried, [s.ways]: s.reads } };
      return { ...s, lo: p.from, size: p.to - p.from, reads: s.reads + 1, wrong: false };
    }
    case "node": return { ...s, node: a.node, priced: s.priced.includes(a.node) ? s.priced : [...s.priced, a.node] };
    case "reset": return init();
  }
}

export interface Price { fanout: number; reads: number; us: number }
export function price(node: Size): Price {
  const fanout = node / ENTRY;
  let reads = 0;
  for (let reach = 1; reach < ROWS; reach *= fanout) reads++;
  return { fanout, reads, us: reads * (WAIT_US + node / BYTES_PER_US) };
}
export const BEST = [...SIZES].sort((a, b) => price(a).us - price(b).us)[0];
export const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${n / 1024} KB` : `${n / 1048576} MB`);
export const ms = (us: number) => `${(us / 1000).toFixed(us < 10000 ? 2 : 1)} ms`;
export const num = (n: number) => n.toLocaleString("en");

export function summary(s: State): string {
  const tried = WAYS.filter((w) => s.tried[w] !== undefined);
  const hand = tried.length ? `You found an order among 1,000 with ${tried.map((w) => `${s.tried[w]} reads at ${w} ways per node`).join(" and ")}. ` : "";
  if (!s.priced.length) return tried.length > 1 ? `${hand}A wider node leaves less for the next read.` : hand && `${hand}Try a wider node.`;
  const p = price(s.node), b = price(BEST);
  if (s.node === BEST) return `${hand}With ${bytes(BEST)} per node, a billion keys are ${p.reads} reads away, ${ms(p.us)}. A tree with two ways per node needs 30 reads and ${ms(price(32).us)}. Fill one read with keys, and stop when a node takes longer to transfer than to reach.`;
  return s.node < BEST
    ? `${hand}Nodes of ${bytes(s.node)} split ${num(p.fanout)} ways, so a lookup needs ${p.reads} reads and ${ms(p.us)}. Most of that is waiting for the next read. Make the node wider.`
    : `${hand}Nodes of ${bytes(s.node)} need ${p.reads} reads, and each one moves ${bytes(s.node)} to use one key. That is ${ms(p.us)}, against ${ms(b.us)} at the best size. The node is too wide.`;
}
