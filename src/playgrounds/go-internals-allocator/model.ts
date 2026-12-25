// A service keeps one Session per logged-in user, each allocated on its own. The reader changes the
// fields and their order, creates the sessions, and sees what each one really takes from the heap.
//
// Purpose. After this, the reader can answer: "My struct has this many bytes. How much memory does one
// take, and will this change save any?" The allocator hands out slots of fixed sizes. Only a change
// that crosses to another size class makes a difference. Most allocations take the next free slot
// from the P's own cache, and the garbage collector's bill comes later.
//
// Layout and block sizes are those of go1.25.1 on a 64-bit machine (see the tests for measured ones).
//
// Plain state + a pure step function, so it can be tested without a browser.

export interface Field { name: string; type: string; size: number; align: number }
export const FIELDS: Field[] = [
  { name: "Active", type: "bool", size: 1, align: 1 },
  { name: "UserID", type: "int64", size: 8, align: 8 },
  { name: "MFA", type: "bool", size: 1, align: 1 },
  { name: "LastSeen", type: "int64", size: 8, align: 8 },
  { name: "Token", type: "string", size: 16, align: 8 },
  { name: "Region", type: "uint16", size: 2, align: 2 },
  { name: "Device", type: "*Device", size: 8, align: 8 },
  { name: "Locked", type: "bool", size: 1, align: 1 },
];
export const LOCKED = 7;
export const SHIPPED = [0, 1, 2, 3, 4, 5, 6];
export const NOTES = [0, 32, 200, 976] as const;
export type Notes = (typeof NOTES)[number];
export const COUNTS = [100_000, 5_000_000] as const;
export type Count = (typeof COUNTS)[number];

/** Size classes up to 2,048 bytes and the bytes of one span of each, from runtime sizeclasses.go. */
export const CLASSES: [number, number][] = [
  [8, 8192], [16, 8192], [24, 8192], [32, 8192], [48, 8192], [64, 8192], [80, 8192], [96, 8192], [112, 8192], [128, 8192],
  [144, 8192], [160, 8192], [176, 8192], [192, 8192], [208, 8192], [224, 8192], [240, 8192], [256, 8192], [288, 8192], [320, 8192],
  [352, 8192], [384, 8192], [416, 8192], [448, 8192], [480, 8192], [512, 8192], [576, 8192], [640, 8192], [704, 8192], [768, 8192],
  [896, 8192], [1024, 8192], [1152, 8192], [1280, 8192], [1408, 16384], [1536, 8192], [1792, 16384], [2048, 8192],
];
/** Objects over 512 bytes that contain pointers carry an 8-byte header with their type. Session always has pointers. */
export const HEADER = 8, HEADER_OVER = 512;

export interface Setup { order: number[]; notes: Notes }
export interface Placed { name: string; type: string; at: number; size: number; hole: number }
export interface Layout {
  fields: Placed[];
  /** What unsafe.Sizeof reports. */
  size: number;
  /** Bytes the fields themselves need. */
  used: number;
  /** Padding after the last field. */
  tail: number;
}

export function layout(s: Setup): Layout {
  const fields: Placed[] = [];
  let at = 0, used = 0;
  const put = (f: Field) => {
    const start = Math.ceil(at / f.align) * f.align;
    fields.push({ name: f.name, type: f.type, at: start, size: f.size, hole: start - at });
    at = start + f.size; used += f.size;
  };
  s.order.forEach((i) => put(FIELDS[i]));
  if (s.notes) put({ name: "Notes", type: `[${s.notes}]byte`, size: s.notes, align: 1 });
  const size = Math.ceil(at / 8) * 8;
  return { fields, size, used, tail: size - at };
}

export interface Block {
  size: number; header: number;
  /** The slot the object gets. */
  slot: number;
  /** Bytes of the slot that nothing uses, beyond the struct and its header. */
  spare: number;
  /** The class below and the class above, for the ruler. */
  smaller: number; larger: number;
  span: number; perSpan: number;
}
export function block(size: number): Block {
  const header = size > HEADER_OVER ? HEADER : 0;
  const i = CLASSES.findIndex(([c]) => c >= size + header);
  const [slot, span] = CLASSES[i];
  return { size, header, slot, spare: slot - size - header, smaller: CLASSES[i - 1][0], larger: CLASSES[i + 1][0], span, perSpan: Math.floor(span / slot) };
}
export const blockOf = (s: Setup) => block(layout(s).size);

export interface Bill { bytes: number; spans: number; oneIn: number; nextGc: number }
/** The heap that count sessions fill, starting with empty spans. With GOGC=100 the next collection aims at about twice the live heap. */
export function bill(s: Setup, count: number): Bill {
  const b = blockOf(s);
  return { bytes: count * b.slot, spans: Math.ceil(count / b.perSpan), oneIn: b.perSpan, nextGc: 2 * count * b.slot };
}

/** Largest alignment first. Fields of equal alignment keep their order. */
export const largestFirst = (order: number[]) => [...order].sort((a, b) => FIELDS[b].align - FIELDS[a].align);

export type Guess = 1 | 8 | 16;
export const ANSWER: Guess = 16;

export interface State {
  setup: Setup;
  count: Count;
  guess: Guess | null;
  /** Versions the reader created sessions with, oldest first. */
  runs: Setup[];
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "move"; index: number; by: -1 | 1 }
  | { type: "locked" }
  | { type: "largest" }
  | { type: "shipped" }
  | { type: "notes"; notes: Notes }
  | { type: "count"; count: Count }
  | { type: "create" }
  | { type: "reset" };

export const init = (): State => ({ setup: { order: [...SHIPPED], notes: 0 }, count: 5_000_000, guess: null, runs: [] });
export const hasLocked = (s: Setup) => s.order.includes(LOCKED);
export const key = (s: Setup) => `${s.order.join("")}/${s.notes}`;
/** The question is answered once the reader has created sessions with the new field at the end. */
export const revealed = (s: State) => s.runs.some(hasLocked);

export function step(s: State, a: Action): State {
  const order = (o: number[]): State => ({ ...s, setup: { ...s.setup, order: o } });
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "move": {
      const o = [...s.setup.order], j = a.index + a.by;
      if (j < 0 || j >= o.length) return s;
      [o[a.index], o[j]] = [o[j], o[a.index]];
      return order(o);
    }
    case "locked": return order(hasLocked(s.setup) ? s.setup.order.filter((i) => i !== LOCKED) : [...s.setup.order, LOCKED]);
    case "largest": return order(largestFirst(s.setup.order));
    case "shipped": return order([...SHIPPED, ...(hasLocked(s.setup) ? [LOCKED] : [])]);
    case "notes": return { ...s, setup: { ...s.setup, notes: a.notes } };
    case "count": return { ...s, count: a.count };
    case "create": return s.runs.some((r) => key(r) === key(s.setup)) ? s : { ...s, runs: [...s.runs, s.setup] };
    case "reset": return init();
  }
}
