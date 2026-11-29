// Bits, bytes and hex: parse a binary frame header from a hex dump.
//
// After this, the reader can answer: why does the same four bytes, 00 00 05 DC, mean 1,500 to
// one parser and 3,691,315,200 to another, and what does a parser need to do so a wrong length
// cannot crash the process?
//
// The frame is a small length-prefixed wire format of the kind queues and ingest services use:
//   bytes 0-1  magic "EV"           (compared byte by byte)
//   byte  2    version              (one byte: byte order does not apply)
//   byte  3    flags                (bit 0 COMPRESSED, bit 1 CHECKSUM, bit 2 ACK_REQUIRED, 3-7 reserved)
//   bytes 4-7  payload length, u32  (big-endian, network order, as the format says)
//   bytes 8-11 sequence number, u32 (big-endian)
//   then the payload.
// The reader picks the byte order the parser uses (the shipped code reads in x86 host order,
// little-endian), whether it caps the length before allocating, and which frame arrives. The
// parser runs the same checks a real one does, in the same order, and reports what happens:
// parsed, rejected cleanly, an allocation larger than the container's memory (a crash), or a
// stream that falls out of step (desync). Flags are edited with masks: test, set, clear, toggle,
// and the classic bug of assigning instead of OR-ing.
// Plain state + a pure step function, so it can be tested without a browser.

export type Order = "le" | "be";
export type PayloadKey = "p1500" | "p256";
export type FlagOp = "test" | "set" | "clear" | "toggle" | "assign";
export type FieldId = "magic" | "version" | "flags" | "length" | "seq" | "payload";
export type Prediction = "right" | "low" | "huge";
export type ChallengeId = "huge" | "parsed" | "slipped" | "flags";
export type OutcomeKind = "ok" | "badMagic" | "badVersion" | "unknownFlags" | "tooLarge" | "huge" | "desync";

export const HEADER_LEN = 12;
export const MAGIC = [0x45, 0x56]; // "EV"
export const VERSION = 2;
export const SEQ = 12345;
export const DEFAULT_FLAGS = 0x06; // CHECKSUM | ACK_REQUIRED
export const MAX_FRAME = 1 << 20; // 1 MiB: the parser's size guard
export const MEMORY_LIMIT = 512 * 1024 * 1024; // the container's memory limit
export const DUMP_LEN = 32; // bytes shown in the hex dump

export const FLAGS: { name: string; mask: number }[] = [
  { name: "COMPRESSED", mask: 0x01 },
  { name: "CHECKSUM", mask: 0x02 },
  { name: "ACK_REQUIRED", mask: 0x04 },
  { name: "bit 7 (reserved)", mask: 0x80 },
];
export const KNOWN_FLAGS = 0x07;

export const PAYLOADS: { value: PayloadKey; label: string; length: number; text: string }[] = [
  { value: "p1500", label: "1,500-byte event", length: 1500, text: '{"type":"charge.succeeded","amount":1999,"currency":"usd"}' },
  { value: "p256", label: "256-byte event", length: 256, text: '{"type":"refund.created","amount":500,"currency":"usd"}' },
];

export const FIELDS: { id: FieldId; label: string; start: number; len: number }[] = [
  { id: "magic", label: "Magic", start: 0, len: 2 },
  { id: "version", label: "Version", start: 2, len: 1 },
  { id: "flags", label: "Flags", start: 3, len: 1 },
  { id: "length", label: "Length", start: 4, len: 4 },
  { id: "seq", label: "Sequence", start: 8, len: 4 },
  { id: "payload", label: "Payload", start: 12, len: DUMP_LEN - 12 },
];

export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "huge", text: "Run the parser as shipped and watch it ask for more memory than the container has." },
  { id: "parsed", text: "Parse the partner's frame correctly." },
  { id: "slipped", text: "Find a frame where the wrong byte order gets past the 1 MiB size guard." },
  { id: "flags", text: "Mark the frame COMPRESSED and stop asking for an ack, keep CHECKSUM, and parse it." },
];

export interface Outcome {
  kind: OutcomeKind;
  /** The length the parser decoded from bytes 4-7. */
  length: number;
  /** The payload bytes the frame really carries. */
  available: number;
  text: string;
  path: string[];
}

export interface ParseRecord {
  id: number;
  order: Order;
  guard: boolean;
  payload: PayloadKey;
  flags: number;
  outcome: Outcome;
}

export interface LastOp { op: FlagOp; mask: number; before: number; after: number; expr: string; note: string }

export interface State {
  order: Order;
  guard: boolean;
  payload: PayloadKey;
  flags: number;
  selected: number;
  flagSel: number;
  lastOp: LastOp | null;
  parses: ParseRecord[];
  nextId: number;
  prediction: Prediction | null;
  done: Record<ChallengeId, boolean>;
}

export type Action =
  | { type: "select"; index: number }
  | { type: "order"; value: Order }
  | { type: "guard"; value: boolean }
  | { type: "payload"; value: PayloadKey }
  | { type: "flagSel"; index: number }
  | { type: "flagOp"; op: FlagOp }
  | { type: "toggleBit"; bit: number }
  | { type: "parse" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

/* ---------------------------------------------------------------- bytes and numbers */

/** Two hex digits, upper case: 220 -> "DC". */
export const hex2 = (b: number) => (b & 0xff).toString(16).toUpperCase().padStart(2, "0");

/** Eight bits in two nibbles: 6 -> "0000 0110". */
export const bin8 = (b: number) => {
  const s = (b & 0xff).toString(2).padStart(8, "0");
  return `${s.slice(0, 4)} ${s.slice(4)}`;
};

/** A run of bytes as a hex dump shows them: "00 00 05 DC". */
export const hexBytes = (bytes: number[]) => bytes.map(hex2).join(" ");

/** A whole number in 0x form, padded to n bytes: (1500, 4) -> "0x000005DC". */
export const hexWord = (v: number, n: number) => "0x" + v.toString(16).toUpperCase().padStart(n * 2, "0");

/** The printable ASCII character for a byte, or "." as hexdump -C shows it. */
export const ascii = (b: number) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : ".");

/**
 * Read an unsigned integer of n bytes (n <= 6, so the result is an exact JS number).
 * Big-endian: the first byte is the most significant. Little-endian: the first byte is the least.
 * Written with multiply-and-add rather than shifts, because JS shifts are signed 32-bit.
 */
export function readUint(bytes: number[], offset: number, n: number, order: Order): number {
  let v = 0;
  for (let k = 0; k < n; k++) {
    const b = order === "be" ? bytes[offset + k] : bytes[offset + n - 1 - k];
    v = v * 256 + (b & 0xff);
  }
  return v;
}

/** Write an unsigned integer as n bytes in the given order. Inverse of readUint. */
export function writeUint(v: number, n: number, order: Order): number[] {
  const out: number[] = [];
  let x = v;
  for (let k = 0; k < n; k++) {
    out.push(x % 256);
    x = Math.floor(x / 256);
  }
  return order === "le" ? out : out.reverse();
}

/** A field's bytes rearranged most-significant first, as the chosen order reads them. */
export const asWord = (bytes: number[], offset: number, n: number, order: Order) => {
  const run = bytes.slice(offset, offset + n);
  return order === "be" ? run : run.reverse();
};

/** Bytes as people say them: 1,500 B, 64 KiB, 3.44 GiB. */
export function fmtSize(n: number): string {
  if (n < 10_000) return `${n.toLocaleString("en-US")} B`;
  const units = ["KiB", "MiB", "GiB"];
  let v = n / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) { v /= 1024; u++; }
  const digits = v >= 100 || Number.isInteger(v) ? 0 : v >= 10 ? 1 : 2;
  return `${v.toFixed(digits)} ${units[u]}`;
}
export const fmtNum = (n: number) => n.toLocaleString("en-US");

/* ---------------------------------------------------------------- flags and masks */

/** Apply one mask operation to a flags byte. "assign" is the bug: f = m wipes every other flag. */
export function applyFlagOp(flags: number, op: FlagOp, mask: number): number {
  switch (op) {
    case "test": return flags;
    case "set": return (flags | mask) & 0xff;
    case "clear": return flags & ~mask & 0xff;
    case "toggle": return (flags ^ mask) & 0xff;
    case "assign": return mask & 0xff;
  }
}

export const flagNames = (flags: number) => {
  const names = FLAGS.filter((f) => (flags & f.mask) !== 0 && f.mask & KNOWN_FLAGS).map((f) => f.name);
  const unknown = flags & ~KNOWN_FLAGS & 0xff;
  if (unknown) names.push(`unknown ${hexWord(unknown, 1)}`);
  return names.length ? names.join(" | ") : "none";
};

/* ---------------------------------------------------------------- the frame */

export const payloadOf = (k: PayloadKey) => PAYLOADS.find((p) => p.value === k)!;

/** The frame's bytes as they arrive, big-endian as the format says. Only the first `len` are built. */
export function frameBytes(flags: number, payload: PayloadKey, len = DUMP_LEN): number[] {
  const p = payloadOf(payload);
  const header = [...MAGIC, VERSION, flags & 0xff, ...writeUint(p.length, 4, "be"), ...writeUint(SEQ, 4, "be")];
  const body = Array.from(p.text, (c) => c.charCodeAt(0));
  return [...header, ...body].slice(0, len);
}

export const bytesOf = (s: State) => frameBytes(s.flags, s.payload);

export const fieldAt = (i: number) => FIELDS.find((f) => i >= f.start && i < f.start + f.len)!;

/** Decode one multi-byte field the way the parser would, and the way the other order would. */
export function decodeField(s: State, id: "length" | "seq"): { bytes: number[]; value: number; other: number } {
  const f = FIELDS.find((x) => x.id === id)!;
  const b = bytesOf(s);
  const other: Order = s.order === "be" ? "le" : "be";
  return { bytes: b.slice(f.start, f.start + f.len), value: readUint(b, f.start, f.len, s.order), other: readUint(b, f.start, f.len, other) };
}

/**
 * Run the parser over the frame with the reader's settings. The checks are the ones the fixed
 * code makes, in order: magic, version, flags, then the length guard (only if it is on), and
 * finally the allocation and read for the payload.
 */
export function parse(order: Order, guard: boolean, flags: number, payload: PayloadKey): Outcome {
  const b = frameBytes(flags, payload, HEADER_LEN);
  const available = payloadOf(payload).length;
  const length = readUint(b, 4, 4, order);
  const base = { length, available };
  if (b[0] !== MAGIC[0] || b[1] !== MAGIC[1])
    return { ...base, kind: "badMagic", text: `Rejected: magic ${hexBytes(b.slice(0, 2))} is not "EV".`, path: ["header", "magic ✗"] };
  if (b[2] !== VERSION)
    return { ...base, kind: "badVersion", text: `Rejected: version ${b[2]} is not supported.`, path: ["header", "version ✗"] };
  const unknown = flags & ~KNOWN_FLAGS & 0xff;
  if (unknown)
    return { ...base, kind: "unknownFlags", text: `Rejected: flags ${hexWord(flags, 1)} set reserved bit(s) ${hexWord(unknown, 1)}. This parser does not know what they mean, so it refuses the frame rather than guess.`, path: ["header", `flags & ~0x07 = ${hexWord(unknown, 1)}`, "reject"] };
  if (guard && length > MAX_FRAME)
    return { ...base, kind: "tooLarge", text: `Rejected cleanly: length ${fmtNum(length)} is over the 1 MiB limit. The connection is closed and logged; the process and its other connections are fine.`, path: ["header", `length ${fmtSize(length)}`, "> 1 MiB", "reject"] };
  if (length > MEMORY_LIMIT)
    return { ...base, kind: "huge", text: `Crash: the parser asks for a ${fmtSize(length)} buffer for one frame, in a container limited to 512 MiB. The allocation fails or the process is OOM-killed, and every connection it was serving drops with it. It restarts, reads the same frame, and crashes again.`, path: ["header", `length ${fmtSize(length)}`, "allocate", "crash"] };
  if (length !== available) {
    const over = length > available;
    return {
      ...base, kind: "desync",
      text: over
        ? `Out of step: the parser waits for ${fmtNum(length)} payload bytes, but this frame has ${fmtNum(available)}. It swallows the next frames in the stream as payload (or stalls waiting), and every frame after is garbage.`
        : `Out of step: the parser takes ${fmtNum(length)} payload bytes of ${fmtNum(available)}, then reads the rest of the payload as the next header.`,
      path: ["header", `length ${fmtSize(length)}`, over ? "read past frame" : "short read", "desync"],
    };
  }
  const noSum = (flags & 0x02) === 0;
  return {
    ...base, kind: "ok",
    text: `Parsed: version ${b[2]}, flags ${flagNames(flags)}, ${fmtNum(length)}-byte payload, sequence ${fmtNum(readUint(b, 8, 4, order))}.${noSum ? " No CHECKSUM flag, so the payload is not verified." : ""}`,
    path: ["header", `length ${fmtNum(length)}`, "payload", "ok"],
  };
}

/* ---------------------------------------------------------------- state */

const noneDone = (): Record<ChallengeId, boolean> => ({ huge: false, parsed: false, slipped: false, flags: false });

/** Starts as the code was shipped: host order on x86 (little-endian) and no size guard. */
export function init(): State {
  return {
    order: "le", guard: false, payload: "p1500", flags: DEFAULT_FLAGS,
    selected: 4, flagSel: 0, lastOp: null,
    parses: [], nextId: 1, prediction: null, done: noneDone(),
  };
}

const OP_SYMBOL: Record<FlagOp, string> = { test: "&", set: "|", clear: "& ~", toggle: "^", assign: "=" };

function describeOp(op: FlagOp, mask: number, before: number, after: number): { expr: string; note: string } {
  const m = hexWord(mask, 1), b = hexWord(before, 1), a = hexWord(after, 1);
  switch (op) {
    case "test": {
      const r = before & mask;
      return { expr: `flags & ${m} = ${b} & ${m} = ${hexWord(r, 1)}`, note: r ? "Not zero, so the bit is set. Testing changes nothing." : "Zero, so the bit is clear. Testing changes nothing." };
    }
    case "set": return { expr: `flags |= ${m}: ${b} → ${a}`, note: "OR turns the masked bit on and leaves every other bit as it was." };
    case "clear": return { expr: `flags &= ~${m}: ${b} → ${a}`, note: `~${m} is ${hexWord(~mask & 0xff, 1)}, every bit except this one, so AND keeps the rest and clears it.` };
    case "toggle": return { expr: `flags ^= ${m}: ${b} → ${a}`, note: "XOR flips the masked bit, whatever it was. Run it twice and you are back where you started." };
    case "assign": {
      const lost = before & ~mask & 0xff;
      return { expr: `flags = ${m}: ${b} → ${a}`, note: lost ? `The bug: = replaced the whole byte, so ${flagNames(lost)} was wiped.` : "= replaced the whole byte. Nothing else happened to be set, so nothing was lost this time." };
    }
  }
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "select": return { ...s, selected: Math.max(0, Math.min(DUMP_LEN - 1, a.index)) };
    case "order": return { ...s, order: a.value };
    case "guard": return { ...s, guard: a.value };
    case "payload": return { ...s, payload: a.value };
    case "flagSel": return { ...s, flagSel: Math.max(0, Math.min(FLAGS.length - 1, a.index)) };
    case "flagOp": {
      const mask = FLAGS[s.flagSel].mask;
      const after = applyFlagOp(s.flags, a.op, mask);
      return { ...s, flags: after, selected: 3, lastOp: { op: a.op, mask, before: s.flags, after, ...describeOp(a.op, mask, s.flags, after) } };
    }
    case "toggleBit": {
      const bit = Math.max(0, Math.min(7, a.bit));
      const mask = 1 << bit;
      const after = s.flags ^ mask;
      return { ...s, flags: after, selected: 3, lastOp: { op: "toggle", mask, before: s.flags, after, ...describeOp("toggle", mask, s.flags, after) } };
    }
    case "parse": {
      const outcome = parse(s.order, s.guard, s.flags, s.payload);
      const rec: ParseRecord = { id: s.nextId, order: s.order, guard: s.guard, payload: s.payload, flags: s.flags, outcome };
      const done = { ...s.done };
      if (outcome.kind === "huge") done.huge = true;
      if (outcome.kind === "ok") done.parsed = true;
      if (outcome.kind === "desync" && s.guard && outcome.length <= MAX_FRAME) done.slipped = true;
      if (outcome.kind === "ok" && s.flags === 0x03) done.flags = true;
      return { ...s, parses: [rec, ...s.parses], nextId: s.nextId + 1, done };
    }
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}

/** The predict question is answered once the shipped parser has run on the 1,500-byte frame. */
export const predictionRevealed = (s: State) => s.parses.some((p) => p.order === "le" && p.payload === "p1500");

export const OP_LABEL: Record<FlagOp, string> = { test: "test", set: "set", clear: "clear", toggle: "toggle", assign: "assign (bug)" };
export const opSymbol = (op: FlagOp) => OP_SYMBOL[op];

/** Totals over the reader's parses, for the closing sentence. */
export function tally(s: State) {
  const by = (k: OutcomeKind[]) => s.parses.filter((p) => k.includes(p.outcome.kind)).length;
  return { total: s.parses.length, ok: by(["ok"]), crashed: by(["huge"]), rejected: by(["tooLarge", "unknownFlags", "badMagic", "badVersion"]), desync: by(["desync"]) };
}
