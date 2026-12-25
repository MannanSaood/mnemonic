// Purpose. After this, the reader can answer: "What do I gain when a pile of branches becomes a
// table?" The rule is written once as data. There is one comparison to get right, and a few lines
// of code can check every row, which nothing does for an if-chain.
//
// The model: shipping fees by weight, for two zones. The same price list exists as two if-chains
// (one per zone) and as one table with one lookup. The reader adds a price band to both. Every
// parcel from 0.1 to 20.0 kg in both zones is then really run through both versions and compared
// with the price list, so wrong fees are computed and never scripted.
//
// Weights are whole tenths of a kilogram and fees are whole cents, so there is no rounding.

export type Zone = "home" | "eu";
export const ZONES: Zone[] = ["home", "eu"];
export type Op = "<=" | "<";
export interface Line { upTo: number; fee: number; op: Op }
export interface Row { upTo: number; home: number; eu: number }

export const MAX = 200;
export const PARCELS = MAX * ZONES.length;
export const NEW = 20;

/** What the carrier's list says after the change. Limits are included in their band. */
export const LIST: Row[] = [
  { upTo: 10, home: 500, eu: 900 },
  { upTo: NEW, home: 650, eu: 1100 },
  { upTo: 50, home: 900, eu: 1600 },
  { upTo: 200, home: 1500, eu: 2800 },
];
export const wanted = (zone: Zone, w: number) => LIST.find((r) => w <= r.upTo)![zone];

export interface State {
  chain: Record<Zone, Line[]>;
  rows: Row[];
  /** the single comparison in the table's lookup */
  op: Op;
  /** a loop that refuses to start when the rows do not rise */
  guard: boolean;
  edits: { chain: number; table: number };
  /** most parcels the chains charged wrongly after any edit */
  worst: number;
  /** the new line has been unreachable at least once */
  shadowed: boolean;
}

const old = LIST.filter((r) => r.upTo !== NEW);
export const init = (): State => ({
  chain: {
    home: old.map((r) => ({ upTo: r.upTo, fee: r.home, op: "<=" })),
    // Somebody typed < once. 5.0 kg to the EU has been charged as 20 kg ever since.
    eu: old.map((r) => ({ upTo: r.upTo, fee: r.eu, op: r.upTo === 50 ? "<" : "<=" })),
  },
  rows: old.map((r) => ({ ...r })),
  op: "<=",
  guard: true,
  edits: { chain: 0, table: 0 },
  worst: 0,
  shadowed: false,
});

const hit = (w: number, op: Op, limit: number) => (op === "<=" ? w <= limit : w < limit);

/** The fee, or null when no line matches and the code reports an error. */
export const runChain = (lines: Line[], w: number): number | null => lines.find((l) => hit(w, l.op, l.upTo))?.fee ?? null;
export const runTable = (s: State, zone: Zone, w: number): number | null => s.rows.find((r) => hit(w, s.op, r.upTo))?.[zone] ?? null;

export interface Wrong { zone: Zone; from: number; to: number; got: number | null; want: number }

/** Every wrongly charged parcel, with neighbours that go wrong in the same way joined into one range. */
function sweep(run: (z: Zone, w: number) => number | null): Wrong[] {
  const out: Wrong[] = [];
  for (const zone of ZONES) for (let w = 1; w <= MAX; w++) {
    const got = run(zone, w), want = wanted(zone, w);
    if (got === want) continue;
    const last = out[out.length - 1];
    if (last && last.zone === zone && last.to === w - 1 && last.got === got && last.want === want) last.to = w;
    else out.push({ zone, from: w, to: w, got, want });
  }
  return out;
}
export const count = (ws: Wrong[]) => ws.reduce((n, x) => n + x.to - x.from + 1, 0);
export const chainWrong = (s: State) => sweep((z, w) => runChain(s.chain[z], w));
export const tableWrong = (s: State) => sweep((z, w) => runTable(s, z, w));

/** The first row that does not rise, or -1. */
export const badRow = (s: State) => s.rows.findIndex((r, i) => i > 0 && r.upTo <= s.rows[i - 1].upTo);
/** True when the check stops the table version before any parcel is priced. */
export const refused = (s: State) => s.guard && badRow(s) >= 0;

/** Lines that no weight can reach, because an earlier line already takes all of theirs. */
export const dead = (limits: { upTo: number; op: Op }[], i: number) => {
  const top = (l: { upTo: number; op: Op }) => (l.op === "<=" ? l.upTo : l.upTo - 1);
  return limits.slice(0, i).some((l) => top(l) >= top(limits[i]));
};

export const chainDone = (s: State) => count(chainWrong(s)) === 0;
export const tableDone = (s: State) => !refused(s) && count(tableWrong(s)) === 0;
/** how many places hold a comparison somebody has to get right */
export const comparisons = (s: State) => ({ chain: s.chain.home.length + s.chain.eu.length, table: 1 });

export type Action =
  | { type: "line"; zone: Zone; at: number }
  | { type: "op"; zone: Zone; i: number }
  | { type: "row"; at: number }
  | { type: "tableOp" }
  | { type: "guard" }
  | { type: "reset" };

/** Put the new item before position `at`, or move it there if it is already in the list. */
function place<T extends { upTo: number }>(list: T[], item: T, at: number): T[] {
  const now = list.findIndex((x) => x.upTo === NEW);
  const rest = list.filter((x) => x.upTo !== NEW);
  const i = now >= 0 && now < at ? at - 1 : at;
  return [...rest.slice(0, i), now >= 0 ? list[now] : item, ...rest.slice(i)];
}
const flip = (op: Op): Op => (op === "<=" ? "<" : "<=");

export function step(s: State, a: Action): State {
  const chainEdit = (zone: Zone, lines: Line[]): State => {
    const n: State = { ...s, chain: { ...s.chain, [zone]: lines }, edits: { ...s.edits, chain: s.edits.chain + 1 } };
    return { ...n, worst: Math.max(s.worst, count(chainWrong(n))), shadowed: s.shadowed || lines.some((l, i) => l.upTo === NEW && dead(lines, i)) };
  };
  switch (a.type) {
    case "line": return chainEdit(a.zone, place(s.chain[a.zone], { upTo: NEW, fee: wanted(a.zone, NEW), op: "<=" }, a.at));
    case "op": return chainEdit(a.zone, s.chain[a.zone].map((l, i) => (i === a.i ? { ...l, op: flip(l.op) } : l)));
    case "row": return { ...s, rows: place(s.rows, { ...LIST.find((r) => r.upTo === NEW)! }, a.at), edits: { ...s.edits, table: s.edits.table + 1 } };
    case "tableOp": return { ...s, op: flip(s.op), edits: { ...s.edits, table: s.edits.table + 1 } };
    case "guard": return { ...s, guard: !s.guard };
    case "reset": return init();
  }
}
