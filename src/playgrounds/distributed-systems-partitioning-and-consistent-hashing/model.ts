// Purpose. After this, the reader can answer: "With this partition key, which questions does one
// node answer alone, and which node takes today's writes?" A store of account events lives on four
// nodes. Every event has a position between 0 and 1, computed from the partition key, and each
// node owns ranges of positions. Range partitioning uses the key itself as the position and hash
// partitioning uses its hash. The reader picks the key, asks three questions, and splits the
// busiest partition to see whether that helps.
// Simplified: rows are the same size, one copy of each row, and a split takes no time.

export type Key = "time" | "event" | "account";
export type Question = "writes" | "account" | "day";
export type Goal = "calm" | "history" | "export" | "split" | "whale";

export const DAYS = 8;
export const ACCOUNTS = 400;
/** the accounts drawn on screen; the writes come from all of them */
export const SHOWN = [17, 42, 94, 117, 183, 205, 227, 261];
export const BIG = 117;
/** events drawn per account and day */
export const PER_CELL = 4;
export const RATE = 1200;
export const LIMIT = 500;
export const START_NODES = 4;
export const MAX_NODES = 7;
export const KEYS: Record<Key, { label: string; how: string }> = {
  time: { label: "Time, by range", how: "Each node owns a stretch of days." },
  event: { label: "Event ID, by hash", how: "The hash of the event's own ID picks the node." },
  account: { label: "Account, by hash", how: "The hash of the account picks the node. There the rows are sorted by time." },
};
export const KEY_IDS = Object.keys(KEYS) as Key[];

/** A partition: the positions from `from` up to `to`, owned by one node. */
export interface Part { from: number; to: number; node: number }
export interface Answer { nodes: number; rate: number; split: number }
export interface State {
  key: Key;
  big: boolean;
  parts: Part[];
  splits: number;
  asked: Question | null;
  pick: { account: number; day: number };
  /** what the reader has measured so far, per key, with the current traffic */
  seen: Partial<Record<`${Key}:${Question}`, Answer>>;
  last: string;
  done: Goal[];
}
export type Action =
  | { type: "key"; key: Key }
  | { type: "big" }
  | { type: "ask"; q: Question; account?: number; day?: number }
  | { type: "split" }
  | { type: "reset" };

/** A small fixed string hash (FNV-1a plus a final mix), scaled to 0..1. */
export function hash01(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** An event's position on the 0..1 line. `at` is in days since the first day kept. */
export function position(key: Key, account: number, at: number, id: string): number {
  if (key === "time") return at / DAYS;
  return hash01(key === "event" ? `event-${id}` : `account-${account}`);
}
export const evenParts = (): Part[] =>
  Array.from({ length: START_NODES }, (_, i) => ({ from: i / START_NODES, to: (i + 1) / START_NODES, node: i }));
export const owner = (parts: Part[], pos: number) => parts.find((p) => pos >= p.from && pos < p.to)!.node;
export const nodeCount = (s: Pick<State, "parts">) => s.parts.length;
export const nodeName = (i: number) => "ABCDEFG"[i];

/** Which node holds the k-th drawn event of an account on a day. */
export const nodeOf = (s: Pick<State, "key" | "parts">, account: number, day: number, k: number) =>
  owner(s.parts, position(s.key, account, day + (k + 0.5) / PER_CELL, `${account}-${day}-${k}`));

/** Writes per second that reach each node. They all happen now, at the very end of the last day. */
export function writeRates(s: Pick<State, "key" | "parts" | "big">): number[] {
  const out = s.parts.map(() => 0), per = 5, now = DAYS - 0.001;
  const bigShare = 0.5;
  for (let a = 0; a < ACCOUNTS; a++) {
    const share = s.big ? (a === BIG ? bigShare : (1 - bigShare) / (ACCOUNTS - 1)) : 1 / ACCOUNTS;
    // the big account sends enough events that its own IDs must be sampled more finely
    const n = a === BIG ? 400 : per;
    for (let k = 0; k < n; k++) out[owner(s.parts, position(s.key, a, now, `w${a}-${k}`))] += (RATE * share) / n;
  }
  return out.map(Math.round);
}

/** The nodes a question must be sent to. It follows from the key alone, before looking at rows. */
export function nodesFor(s: Pick<State, "key" | "parts" | "big">, q: Question, pick: State["pick"]): number[] {
  if (q === "writes") return writeRates(s).flatMap((r, i) => (r > 0 ? [i] : []));
  const all = s.parts.map((p) => p.node).sort((a, b) => a - b);
  if (q === "account") return s.key === "account" ? [owner(s.parts, position("account", pick.account, 0, ""))] : all;
  if (s.key !== "time") return all;
  const from = pick.day / DAYS, to = (pick.day + 1) / DAYS;
  return s.parts.filter((p) => p.from < to && p.to > from).map((p) => p.node).sort((a, b) => a - b);
}

export const hottest = (rates: number[]) => rates.indexOf(Math.max(...rates));
const names = (ns: number[]) => ns.map(nodeName).join(", ");
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function init(): State {
  return { key: "time", big: false, parts: evenParts(), splits: 0, asked: null, pick: { account: SHOWN[0], day: 5 }, seen: {}, last: "", done: [] };
}

function describe(s: State, q: Question, nodes: number[]): string {
  if (q === "writes") {
    const r = writeRates(s), h = hottest(r), top = r[h];
    if (top <= LIMIT) return `Writes reach ${plural(nodes.length, "node")}. The busiest, ${nodeName(h)}, takes ${top} a second, under the limit of ${LIMIT}.`;
    if (s.key === "time") return `Every new event is the newest, so all ${top} writes a second go to node ${nodeName(h)}. ${nodeCount(s) - 1} nodes have nothing to do.`;
    return `Account ${BIG} sends half of the events and has one hash, so node ${nodeName(h)} takes ${top} writes a second.`;
  }
  if (q === "account") return nodes.length === 1
    ? `Node ${names(nodes)} holds all of account ${s.pick.account}, already sorted by time. It answers alone.`
    : s.key === "time" ? `Account ${s.pick.account} has events on every day, and the days are on different nodes. All ${nodes.length} nodes are asked.`
    : `The event IDs of account ${s.pick.account} are not in the question, so nobody can compute their hashes. All ${nodes.length} nodes are asked.`;
  return nodes.length === 1
    ? `Day ${s.pick.day + 1} is one unbroken range on node ${names(nodes)}. It answers alone.`
    : s.key === "time" ? `Day ${s.pick.day + 1} was split, so ${plural(nodes.length, "node")} answer.`
    : `Hashing scattered day ${s.pick.day + 1} over the nodes. All ${nodes.length} are asked, and the slowest one decides.`;
}

function ask(s: State, q: Question): State {
  const nodes = nodesFor(s, q, s.pick), rate = Math.max(...writeRates(s));
  const n: State = { ...s, asked: q, seen: { ...s.seen, [`${s.key}:${q}`]: { nodes: nodes.length, rate, split: s.splits } }, last: describe(s, q, nodes) };
  const done = [...s.done], add = (g: Goal) => { if (!done.includes(g)) done.push(g); };
  if (q === "writes") {
    if (rate <= LIMIT) add("calm");
    if (rate > LIMIT && s.key === "time" && s.splits > 0) add("split");
    if (rate > LIMIT && s.key === "account") add("whale");
  }
  if (q === "account" && nodes.length === 1) add("history");
  if (q === "day" && nodes.length === 1) add("export");
  return { ...n, done };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "key": return a.key === s.key ? s : { ...s, key: a.key, parts: evenParts(), splits: 0, asked: null, last: "" };
    case "big": return { ...s, big: !s.big, parts: evenParts(), splits: 0, asked: null, last: "", seen: {} };
    case "ask": return ask({ ...s, pick: { account: a.account ?? s.pick.account, day: a.day ?? s.pick.day } }, a.q);
    case "split": {
      if (s.parts.length >= MAX_NODES) return s;
      const before = writeRates(s), h = hottest(before), node = s.parts.length;
      const p = s.parts.find((x) => x.node === h)!, mid = (p.from + p.to) / 2;
      // the lower half moves to the new node, as when a full range is cut and the old rows leave
      const parts = s.parts.flatMap((x) => (x === p ? [{ from: p.from, to: mid, node }, { from: mid, to: p.to, node: h }] : [x]));
      const n = ask({ ...s, parts, splits: s.splits + 1 }, "writes");
      const top = Math.max(...writeRates(n));
      const text = `Node ${nodeName(h)}'s range is cut in half, and the lower half moves to new node ${nodeName(node)}. The busiest node goes from ${before[h]} to ${top} writes a second.`;
      const why = s.key === "time" ? " The old rows moved. The new writes did not, because they are all at the top end."
        : s.big && s.key === "account" ? ` Account ${BIG} is a single point on the line, and a cut cannot divide a point.`
        : " Its writes were spread along the range, so the cut divided them.";
      return { ...n, last: text + why };
    }
  }
}
