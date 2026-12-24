// Data layout and alignment: order the fields of a record, watch the padding, load millions of them.
//
// After this, the reader can answer: why did adding a one-byte field grow every row by eight
// bytes, and how can the same fields take a third less memory without losing any data?
//
// The layout rules are the ones C compilers use on 64-bit machines, and Go, Rust's repr(C),
// ctypes and numpy's align=True follow the same ones for these field types:
//   each field starts at a multiple of its own alignment (here equal to its size),
//   the row's alignment is its largest field alignment,
//   the row's size is rounded up to a multiple of that, so rows in an array stay aligned.
// Packed drops both paddings and leaves some fields on addresses they do not divide.
// Plain state + a pure step function, so it can be tested without a browser.

export type FieldId = "sampled" | "at" | "retried" | "status" | "account" | "kind" | "latency" | "region";
export interface Field { id: FieldId; name: string; type: string; size: 1 | 2 | 4 | 8 }

export const FIELDS: Record<FieldId, Field> = {
  sampled: { id: "sampled", name: "sampled", type: "bool", size: 1 },
  at: { id: "at", name: "at", type: "int64", size: 8 },
  retried: { id: "retried", name: "retried", type: "bool", size: 1 },
  status: { id: "status", name: "status", type: "uint16", size: 2 },
  account: { id: "account", name: "account_id", type: "uint64", size: 8 },
  kind: { id: "kind", name: "kind", type: "uint8", size: 1 },
  latency: { id: "latency", name: "latency_ms", type: "uint32", size: 4 },
  region: { id: "region", name: "region", type: "uint8", size: 1 },
};

export const SHIPPED: FieldId[] = ["sampled", "at", "retried", "status", "account", "kind", "latency"];
export const ROW_CHOICES = [10_000_000, 60_000_000, 100_000_000];
export const LIMIT = 2.5 * 1024 ** 3; // the container's memory limit, 2.5 GiB

export type Prediction = "41" | "44" | "48";
export type ChallengeId = "blow" | "fit" | "tail" | "pack";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "blow", text: "Get the 60 million rows killed by adding a single byte per row." },
  { id: "fit", text: "Load 60 million rows with the region field, inside the limit, without packing." },
  { id: "tail", text: "Find an order with padding at the end of the row only." },
  { id: "pack", text: "Pack the row and count the fields left on a misaligned address." },
];

export interface Slot { field: Field; offset: number; padBefore: number; aligned: boolean }
export interface Layout { slots: Slot[]; size: number; align: number; data: number; tail: number; padding: number; misaligned: number }

/** Round n up to a multiple of a. */
export const alignUp = (n: number, a: number) => Math.ceil(n / a) * a;

export function layout(order: FieldId[], packed: boolean): Layout {
  let at = 0;
  let align = 1;
  const slots: Slot[] = order.map((id) => {
    const field = FIELDS[id];
    const offset = packed ? at : alignUp(at, field.size);
    const slot = { field, offset, padBefore: offset - at, aligned: offset % field.size === 0 };
    at = offset + field.size;
    if (!packed) align = Math.max(align, field.size);
    return slot;
  });
  const size = alignUp(at, align);
  const data = order.reduce((n, id) => n + FIELDS[id].size, 0);
  return { slots, size, align, data, tail: size - at, padding: size - data, misaligned: slots.filter((s) => !s.aligned).length };
}

/** What each byte of the row holds: a field index, or -1 for padding. */
export function byteMap(l: Layout): number[] {
  const m = new Array<number>(l.size).fill(-1);
  l.slots.forEach((s, i) => { for (let b = 0; b < s.field.size; b++) m[s.offset + b] = i; });
  return m;
}

/** Largest first; equal sizes keep their order. With sizes 1, 2, 4 and 8 this leaves no holes between fields. */
export const bySize = (order: FieldId[]) => [...order].sort((a, b) => FIELDS[b].size - FIELDS[a].size);

export function why(s: Slot, packed: boolean): string {
  const { name, size } = s.field;
  if (packed) return s.aligned
    ? `${name} follows the field before it. Byte ${s.offset} happens to divide by ${size}.`
    : `${name} starts at byte ${s.offset}, which does not divide by ${size}. The CPU needs a misaligned load to read it.`;
  if (size === 1) return `${name} is one byte, so it can start anywhere. It takes the next free byte, ${s.offset}.`;
  return s.padBefore === 0
    ? `${name} is ${size} bytes and byte ${s.offset} divides by ${size}, so no padding is needed.`
    : `${name} is ${size} bytes, so it must start at a multiple of ${size}. The next free byte was ${s.offset - s.padBefore}, so ${s.padBefore} ${s.padBefore === 1 ? "byte is" : "bytes are"} skipped.`;
}

export interface Run { id: number; rows: number; order: FieldId[]; packed: boolean; size: number; data: number; bytes: number; killed: boolean; misaligned: number }

export interface State {
  order: FieldId[];
  packed: boolean;
  rows: number;
  selected: FieldId;
  runs: Run[];
  nextId: number;
  prediction: Prediction | null;
  revealed: boolean;
  done: Record<ChallengeId, boolean>;
}

export type Action =
  | { type: "move"; id: FieldId; by: -1 | 1 }
  | { type: "sort" }
  | { type: "shipped" }
  | { type: "region" }
  | { type: "packed"; value: boolean }
  | { type: "rows"; value: number }
  | { type: "select"; id: FieldId }
  | { type: "load" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({
  order: SHIPPED, packed: false, rows: 60_000_000, selected: "at", runs: [], nextId: 1, prediction: null, revealed: false,
  done: { blow: false, fit: false, tail: false, pack: false },
});

export const hasRegion = (s: State) => s.order.includes("region");

/** Challenges that depend on the layout alone. */
function settle(s: State): State {
  const l = layout(s.order, s.packed);
  const tail = s.done.tail || (!s.packed && l.tail > 0 && l.tail === l.padding);
  const pack = s.done.pack || (s.packed && l.misaligned > 0);
  return { ...s, done: { ...s.done, tail, pack } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "move": {
      const i = s.order.indexOf(a.id);
      const j = i + a.by;
      if (i < 0 || j < 0 || j >= s.order.length) return s;
      const order = [...s.order];
      [order[i], order[j]] = [order[j], order[i]];
      return settle({ ...s, order, selected: a.id });
    }
    case "sort": return settle({ ...s, order: bySize(s.order) });
    case "shipped": return settle({ ...s, order: hasRegion(s) ? [...SHIPPED, "region"] : SHIPPED });
    case "region":
      if (hasRegion(s)) return settle({ ...s, order: s.order.filter((f) => f !== "region"), selected: s.selected === "region" ? "at" : s.selected });
      return settle({ ...s, order: [...s.order, "region"], selected: "region", revealed: true });
    case "packed": return settle({ ...s, packed: a.value });
    case "rows": return { ...s, rows: a.value };
    case "select": return { ...s, selected: a.id };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "load": {
      const l = layout(s.order, s.packed);
      const bytes = l.size * s.rows;
      const r: Run = { id: s.nextId, rows: s.rows, order: s.order, packed: s.packed, size: l.size, data: l.data, bytes, killed: bytes > LIMIT, misaligned: l.misaligned };
      const region = hasRegion(s);
      // "one byte" means the same order without region would have fitted
      const without = layout(s.order.filter((f) => f !== "region"), s.packed).size * s.rows;
      return {
        ...s, runs: [r, ...s.runs].slice(0, 8), nextId: s.nextId + 1,
        done: {
          ...s.done,
          blow: s.done.blow || (region && s.rows === 60_000_000 && r.killed && without <= LIMIT),
          fit: s.done.fit || (region && s.rows === 60_000_000 && !s.packed && !r.killed),
        },
      };
    }
    case "reset": return init();
  }
}

export const fmtRows = (n: number) => `${n / 1_000_000} million`;
export const fmtGB = (b: number) => `${(b / 1e9).toFixed(2)} GB`;

export function runText(r: Run): string {
  const head = `${fmtRows(r.rows)} rows × ${r.size} bytes = ${fmtGB(r.bytes)}`;
  return r.killed ? `${head}. Over the limit, so the process was killed.` : `${head}. It fits.${r.misaligned ? ` ${r.misaligned} fields per row are misaligned.` : ""}`;
}
