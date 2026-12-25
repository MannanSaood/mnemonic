// One orders table, stored twice: by row and by column. The reader runs work and sees which blocks move.
//
// After this, the reader can answer: why does a report over 3 of 8 columns read so much less from a
// column store, and which work gets dearer in exchange? (Blocks are read whole. Rows keep what you
// change together in one block, columns keep what you add up together.)
//
// Simplified on purpose: 16 values of 8 bytes fill a block, nothing is cached, and an added order is
// written straight away. Real column stores collect new rows first and write them in batches.

export const ROWS = 16;
export const COLUMNS = ["id", "day", "region", "status", "channel", "items", "tax", "total"] as const;
export type Column = (typeof COLUMNS)[number];
export const PER_BLOCK = 16;
export const VALUE_BYTES = 8;
export const BLOCK_BYTES = PER_BLOCK * VALUE_BYTES;

export type Op = "report" | "load" | "add";
export type Guess = "8" | "3" | "1";

const DATA: Record<Column, (number | string)[]> = {
  id: Array.from({ length: ROWS }, (_, i) => 101 + i),
  day: [1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4],
  region: ["eu", "us", "eu", "ap", "eu", "us", "us", "eu", "ap", "eu", "us", "eu", "eu", "us", "ap", "eu"],
  status: Array.from({ length: ROWS }, (_, i) => (i === 14 ? "open" : "paid")),
  channel: ["web", "app", "web", "web", "app", "app", "web", "web", "app", "web", "app", "web", "web", "app", "app", "web"],
  items: [1, 2, 1, 3, 1, 1, 2, 4, 1, 1, 2, 1, 3, 1, 2, 1],
  tax: [310, 842, 125, 990, 204, 377, 615, 1433, 98, 266, 730, 154, 1201, 189, 551, 342],
  total: [1860, 5052, 750, 5940, 1224, 2262, 3690, 8598, 588, 1596, 4380, 924, 7206, 1134, 3306, 2052],
};
export const value = (c: Column, row: number) => DATA[c][row];

/** Bytes for one column block, taking the smallest of three simple encodings. */
export function encoded(values: (number | string)[]): { bytes: number; how: "plain" | "runs" | "dictionary" } {
  const runs = values.filter((v, i) => i === 0 || v !== values[i - 1]).length;
  const distinct = new Set(values).size;
  const bits = Math.max(1, Math.ceil(Math.log2(distinct)));
  const options = [
    { how: "plain" as const, bytes: values.length * VALUE_BYTES },
    { how: "runs" as const, bytes: runs * (VALUE_BYTES + 1) }, // the value once, and a one-byte count
    { how: "dictionary" as const, bytes: distinct * VALUE_BYTES + Math.ceil((values.length * bits) / 8) },
  ];
  return options.reduce((a, b) => (b.bytes < a.bytes ? b : a));
}

export interface State {
  op: Op | null;
  columns: Column[];
  compress: boolean;
  /** Row index of the order to load. */
  order: number;
  guess: Guess | null;
  seen: boolean;
}
export const init = (): State => ({ op: null, columns: ["day", "region", "total"], compress: false, order: 5, guess: null, seen: false });

export interface Block { label: string; touched: boolean; bytes: number; how?: string; cells: { needed: boolean; column: Column; row: number }[] }
export interface Layout { blocks: Block[]; touched: number; bytes: number; needed: number }

const needs = (s: State, op: Op | null, c: Column, row: number) =>
  op === "report" ? s.columns.includes(c) : op === "load" ? row === s.order : op === "add" ? row === ROWS - 1 : false;

const finish = (blocks: Block[]): Layout => {
  const hit = blocks.filter((b) => b.touched);
  return { blocks, touched: hit.length, bytes: hit.reduce((a, b) => a + b.bytes, 0), needed: hit.flatMap((b) => b.cells).filter((c) => c.needed).length };
};

/** Each block holds two whole orders. */
export function rowStore(s: State, op = s.op): Layout {
  const per = PER_BLOCK / COLUMNS.length;
  return finish(Array.from({ length: ROWS / per }, (_, b) => {
    const cells = Array.from({ length: per }, (_, r) => b * per + r).flatMap((row) =>
      COLUMNS.map((column) => ({ column, row, needed: needs(s, op, column, row) })));
    return { label: `orders ${101 + b * per}, ${102 + b * per}`, cells, bytes: BLOCK_BYTES, touched: cells.some((c) => c.needed) };
  }));
}

/** Each block holds one column of all sixteen orders. */
export function columnStore(s: State, op = s.op): Layout {
  return finish(COLUMNS.map((column) => {
    const cells = Array.from({ length: ROWS }, (_, row) => ({ column, row, needed: needs(s, op, column, row) }));
    const e = encoded(DATA[column]);
    return { label: column, cells, bytes: s.compress ? e.bytes : BLOCK_BYTES, how: s.compress ? e.how : undefined, touched: cells.some((c) => c.needed) };
  }));
}

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "op"; op: Op }
  | { type: "column"; column: Column }
  | { type: "compress"; compress: boolean }
  | { type: "order"; order: number }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.seen ? s : { ...s, guess: a.guess };
    case "op": return { ...s, op: a.op, seen: s.seen || a.op === "report" };
    case "column": {
      const has = s.columns.includes(a.column);
      if (!s.seen || (has && s.columns.length === 1)) return s; // the first run is the one the reader predicted
      return { ...s, op: "report", columns: COLUMNS.filter((c) => (c === a.column ? !has : s.columns.includes(c))) };
    }
    case "compress": return { ...s, compress: a.compress };
    case "order": return { ...s, order: Math.min(ROWS - 1, Math.max(0, a.order)), op: "load" };
    case "reset": return init();
  }
}

export function why(s: State): string {
  const r = rowStore(s), c = columnStore(s);
  if (!s.op) return "Nothing has run yet. Every block holds 16 values, and a block is always read whole.";
  if (s.op === "report") {
    const n = s.columns.length;
    const all = n === COLUMNS.length;
    const base = all
      ? "You asked for every column, so both layouts read the whole table. The column store has lost its advantage."
      : `The report needs ${n} of 8 columns. In the row store they are spread over all ${r.touched} blocks, with ${ROWS * COLUMNS.length - r.needed} values nobody asked for. In the column store they fill ${c.touched} block${c.touched === 1 ? "" : "s"}.`;
    return s.compress ? `${base} Similar values side by side also shrink: ${c.bytes} bytes against ${r.bytes}.` : base;
  }
  if (s.op === "load") return `Order ${101 + s.order} sits in one block of the row store. In the column store its 8 values are in 8 different blocks, and each block is read for a single value.`;
  return `The new order goes into one block of the row store. The column store has to touch all 8 blocks${s.compress ? ", and each is unpacked and packed again" : ""}. That is why column stores collect new rows and write them in batches.`;
}

export function summary(s: State): string | null {
  if (!s.seen) return null;
  const r = rowStore(s, "report"), c = columnStore(s, "report");
  const n = s.columns.length;
  const ratio = Math.round((r.bytes / c.bytes) * 10) / 10;
  return `Your report on ${n} column${n === 1 ? "" : "s"} read ${r.bytes} bytes from rows and ${c.bytes} from columns${ratio > 1 ? `, ${ratio} times less` : ", the same amount"}. Adding one order touches ${rowStore(s, "add").touched} block in rows and ${columnStore(s, "add").touched} in columns.`;
}
