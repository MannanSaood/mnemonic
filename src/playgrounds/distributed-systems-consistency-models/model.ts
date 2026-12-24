// Purpose. After this, the reader can answer: "Which consistency models allow this history, and
// what must a store do during a partition to keep the strongest one?" Part 1 is a real checker:
// the reader moves the operations of four clients in time and changes what the reads returned,
// and four models judge the same history. Part 2 sends the same requests to two rules at once,
// one that needs a majority and one that always answers, while the link between sites is cut.

export type Client = "A" | "B" | "C" | "D";
export const CLIENTS: Client[] = ["A", "B", "C", "D"];
export type OpId = "aw" | "br" | "bw" | "c1" | "c2" | "d1" | "d2";
export interface Op { id: OpId; client: Client; kind: "w" | "r"; value: number; start: number }
export type ModelId = "linearizable" | "sequential" | "causal" | "eventual";
export const MODELS: ModelId[] = ["linearizable", "sequential", "causal", "eventual"];

/** Every operation takes LEN ticks; the timeline is SPAN ticks long. */
export const LEN = 2, SPAN = 18;
export const INITIAL = 100;
export const end = (o: Op) => o.start + LEN;
export const opName = (o: Op) => `${o.client} ${o.kind === "w" ? "writes" : "reads"} ${o.value}`;
/** B reads before it writes 50, so it can never have read its own later write. */
export const choices = (id: OpId) => (id === "br" ? [100, 500] : [100, 500, 50]);

export interface Verdict {
  ok: boolean;
  /** an order that explains the history: one for everybody, or one per client for causal */
  order: OpId[];
  views: { client: Client; order: OpId[] }[];
  /** a smallest set of operations that cannot be ordered */
  core: OpId[];
  /** causal only: the client that has no valid order */
  client: Client | null;
}

/** Find an order that respects `before` and in which every read returns the last write. */
function findOrder(ops: Op[], before: (a: Op, b: Op) => boolean): OpId[] | null {
  const go = (left: Op[], value: number, done: OpId[]): OpId[] | null => {
    if (!left.length) return done;
    for (const o of left) {
      if (left.some((p) => p !== o && before(p, o))) continue;
      if (o.kind === "r" && o.value !== value) continue;
      const r = go(left.filter((p) => p !== o), o.kind === "w" ? o.value : value, [...done, o.id]);
      if (r) return r;
    }
    return null;
  };
  return go(ops, INITIAL, []);
}

const program = (a: Op, b: Op) => a.client === b.client && a.start < b.start;
const realTime = (a: Op, b: Op) => end(a) <= b.start;

/** Drop operations while the rest still has no order. Never drop a write that a read returned. */
function shrink(ops: Op[], before: (a: Op, b: Op) => boolean): OpId[] {
  let core = ops;
  for (const kind of ["r", "w"] as const) for (const o of ops.filter((x) => x.kind === kind)) {
    if (kind === "w" && core.some((r) => r.kind === "r" && r.value === o.value)) continue;
    const less = core.filter((x) => x !== o);
    if (!findOrder(less, before)) core = less;
  }
  return core.map((o) => o.id);
}

/** Happens-before: same client in order, or a read after the write whose value it returned. */
export function causalOrder(ops: Op[]): (a: Op, b: Op) => boolean {
  const reach = new Map(ops.map((o) => [o.id, new Set<OpId>()]));
  for (const a of ops) for (const b of ops)
    if (program(a, b) || (a.kind === "w" && b.kind === "r" && a.value === b.value)) reach.get(a.id)!.add(b.id);
  for (const k of ops) for (const a of ops) if (reach.get(a.id)!.has(k.id)) for (const b of reach.get(k.id)!) reach.get(a.id)!.add(b);
  return (a, b) => reach.get(a.id)!.has(b.id);
}

const blank = { order: [] as OpId[], views: [] as Verdict["views"], core: [] as OpId[], client: null };

export function judge(ops: Op[], model: ModelId): Verdict {
  // A finite history cannot break "the copies agree once writes stop": it says nothing about when.
  if (model === "eventual") return { ...blank, ok: true };
  if (model === "causal") {
    const hb = causalOrder(ops);
    const views: Verdict["views"] = [];
    for (const client of CLIENTS) {
      const mine = ops.filter((o) => o.kind === "w" || o.client === client);
      const order = findOrder(mine, hb);
      if (!order) return { ...blank, ok: false, core: shrink(mine, hb), client };
      views.push({ client, order });
    }
    return { ...blank, ok: true, views };
  }
  const before = model === "linearizable" ? realTime : program;
  const order = findOrder(ops, before);
  return order ? { ...blank, ok: true, order } : { ...blank, ok: false, core: shrink(ops, before) };
}

export const strongest = (ops: Op[]): ModelId => MODELS.find((m) => judge(ops, m).ok)!;

/* ------------------------------------------------------------ part 2: the partition */
export type Site = "east" | "west";
export type Rule = "majority" | "local";
export const RULES: Rule[] = ["majority", "local"];
export interface Copy { value: number; version: number }
export interface Store {
  east: Copy; west: Copy;
  answered: number; refused: number;
  /** reads that missed a newer write already confirmed to someone */
  stale: number;
  /** confirmed writes thrown away when the sites met again */
  dropped: number;
  last: string;
}
export interface Cap { cut: boolean; everCut: boolean; version: number; requests: number; stores: Record<Rule, Store> }

const NEXT = [500, 50, 300, 80, 900, 20];
export const nextValue = (c: Cap) => NEXT[c.version % NEXT.length];
const store = (): Store => ({ east: { value: INITIAL, version: 0 }, west: { value: INITIAL, version: 0 }, answered: 0, refused: 0, stale: 0, dropped: 0, last: "No requests yet." });
/** Two replicas are in East and one is in West, so with the link cut only East has a majority. */
export const canServe = (rule: Rule, site: Site, cut: boolean) => rule === "local" || !cut || site === "east";
const SITE: Record<Site, string> = { east: "East", west: "West" };

function request(c: Cap, site: Site, kind: "w" | "r"): Cap {
  const version = kind === "w" ? c.version + 1 : c.version;
  const value = nextValue(c);
  const stores = Object.fromEntries(RULES.map((rule) => {
    const s = c.stores[rule];
    if (!canServe(rule, site, c.cut)) return [rule, { ...s, refused: s.refused + 1, last: `${SITE[site]} refused. It can reach 1 replica of 3.` }];
    if (kind === "w") {
      const copy = { value, version };
      const both = !c.cut;
      const n = { ...s, answered: s.answered + 1, last: `${SITE[site]} confirmed ${value}.` };
      n[site] = copy;
      if (both) { n.east = copy; n.west = copy; }
      return [rule, n];
    }
    const newest = s.east.version > s.west.version ? s.east : s.west;
    const old = s[site].version < newest.version;
    return [rule, { ...s, answered: s.answered + 1, stale: s.stale + (old ? 1 : 0), last: old ? `${SITE[site]} answered ${s[site].value}. The newest confirmed value is ${newest.value}.` : `${SITE[site]} answered ${s[site].value}.` }];
  })) as Record<Rule, Store>;
  return { ...c, version, requests: c.requests + 1, stores };
}

function heal(c: Cap, base: number): Cap {
  const stores = Object.fromEntries(RULES.map((rule) => {
    const s = c.stores[rule];
    const [win, lose] = s.east.version >= s.west.version ? [s.east, s.west] : [s.west, s.east];
    // The older side lost a write only if it took one after the link was cut.
    const conflict = win.version !== lose.version && lose.version > base;
    return [rule, { ...s, east: win, west: win, dropped: s.dropped + (conflict ? 1 : 0), last: conflict ? `The sites met. ${win.value} won and the confirmed ${lose.value} is gone.` : `The sites met. Every replica holds ${win.value}.` }];
  })) as Record<Rule, Store>;
  return { ...c, cut: false, stores };
}

/* ------------------------------------------------------------ the playground */
export type Goal = "fixed" | "split" | "cause";
export interface State { ops: Op[]; selected: OpId; checked: boolean; edits: number; done: Goal[]; cap: Cap; cutAt: number }
export type Action =
  | { type: "select"; id: OpId }
  | { type: "move"; by: -1 | 1 }
  | { type: "value"; value: number }
  | { type: "check" }
  | { type: "request"; site: Site; kind: "w" | "r" }
  | { type: "link" }
  | { type: "reset" };

export function init(): State {
  return {
    ops: [
      { id: "aw", client: "A", kind: "w", value: 500, start: 0 },
      { id: "br", client: "B", kind: "r", value: 500, start: 3 },
      { id: "bw", client: "B", kind: "w", value: 50, start: 6 },
      { id: "c1", client: "C", kind: "r", value: 500, start: 10 },
      { id: "c2", client: "C", kind: "r", value: 50, start: 14 },
      { id: "d1", client: "D", kind: "r", value: 50, start: 10 },
      { id: "d2", client: "D", kind: "r", value: 50, start: 14 },
    ],
    selected: "c1", checked: false, edits: 0, done: [],
    cap: { cut: false, everCut: false, version: 0, requests: 0, stores: { majority: store(), local: store() } },
    cutAt: 0,
  };
}

export const op = (s: State, id: OpId) => s.ops.find((o) => o.id === id)!;

export function canMove(s: State, by: -1 | 1): boolean {
  const o = op(s, s.selected), start = o.start + by;
  if (start < 0 || start + LEN > SPAN) return false;
  return s.ops.every((p) => p.id === o.id || p.client !== o.client || start + LEN <= p.start || start >= end(p));
}

function goals(s: State): State {
  const v = strongest(s.ops), done = [...s.done];
  const add = (g: Goal) => { if (!done.includes(g)) done.push(g); };
  if (v === "linearizable" && op(s, "c1").value === 500 && op(s, "br").value === 500) add("fixed");
  if (v === "causal") add("split");
  if (v === "eventual") add("cause");
  return { ...s, done };
}

export function step(s: State, a: Action): State {
  const edit = (change: Partial<Op>) => goals({ ...s, checked: true, edits: s.edits + 1, ops: s.ops.map((o) => (o.id === s.selected ? { ...o, ...change } : o)) });
  switch (a.type) {
    case "reset": return init();
    case "select": return { ...s, selected: a.id };
    case "check": return { ...s, checked: true };
    case "move": return canMove(s, a.by) ? edit({ start: op(s, s.selected).start + a.by }) : s;
    case "value": {
      const o = op(s, s.selected);
      return o.kind === "r" && o.value !== a.value && choices(o.id).includes(a.value) ? edit({ value: a.value }) : s;
    }
    case "request": return { ...s, cap: request(s.cap, a.site, a.kind) };
    case "link": return s.cap.cut ? { ...s, cap: heal(s.cap, s.cutAt) } : { ...s, cap: { ...s.cap, cut: true, everCut: true }, cutAt: s.cap.version };
  }
}
