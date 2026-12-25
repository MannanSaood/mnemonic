// Text and bytes playground: a customer's name on its way through a file.
//
// Purpose. After this, the reader can answer: "The name is wrong. Which side used the wrong
// encoding, and why was there no error?"
// A file holds bytes. The writer turned code points into bytes, the reader turns bytes into code
// points, and the bytes do not say which encoding was used. UTF-8 is strict, so it notices most
// mistakes. Windows-1252 gives a meaning to all but five byte values, so it hardly ever does.
//
// Encoders and decoders are written out and were compared with CPython 3.13, errors included.
// Plain state + a pure step function, so it can be tested without a browser.

export type Enc = "utf-8" | "cp1252";
export const ENCS: Enc[] = ["utf-8", "cp1252"];
/** How an accented letter is stored: as one code point, or as a letter and an accent. */
export type Form = "NFC" | "NFD";

/** Bytes 0x80 to 0x9F in Windows-1252. The five zeros have no character. */
const HIGH = [
  0x20ac, 0, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0, 0x017d, 0,
  0, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0, 0x017e, 0x0178,
];

/** One character and the bytes it stands for. */
export interface Unit { ch: string; cp: number; bytes: number[] }
export interface Fail { error: "UnicodeEncodeError" | "UnicodeDecodeError"; at: number; what: string; reason: string }
export interface Coded { units: Unit[]; fail: Fail | null }

export const hex = (b: number) => b.toString(16).toUpperCase().padStart(2, "0");
export const codePoint = (cp: number) => `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;

function toBytes(cp: number, enc: Enc): number[] | null {
  if (enc === "cp1252") {
    if (cp < 0x80 || (cp >= 0xa0 && cp <= 0xff)) return [cp];
    const i = HIGH.indexOf(cp);
    return i >= 0 ? [0x80 + i] : null;
  }
  if (cp < 0x80) return [cp];
  if (cp < 0x800) return [0xc0 | (cp >> 6), 0x80 | (cp & 63)];
  if (cp < 0x10000) return [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
  return [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
}

export function encode(text: string, enc: Enc): Coded {
  const units: Unit[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0)!, bytes = toBytes(cp, enc);
    if (!bytes) return { units, fail: { error: "UnicodeEncodeError", at: units.length, what: codePoint(cp), reason: "Windows-1252 has no byte for this character" } };
    units.push({ ch, cp, bytes });
  }
  return { units, fail: null };
}

export function decode(bytes: number[], enc: Enc): Coded {
  const units: Unit[] = [];
  const stop = (at: number, reason: string): Coded => ({ units, fail: { error: "UnicodeDecodeError", at, what: `0x${hex(bytes[at]).toLowerCase()}`, reason } });
  const put = (cp: number, i: number, n: number) => units.push({ ch: String.fromCodePoint(cp), cp, bytes: bytes.slice(i, i + n) });
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i];
    if (enc === "cp1252") {
      const cp = b >= 0x80 && b < 0xa0 ? HIGH[b - 0x80] : b;
      if (cp === 0 && b !== 0) return stop(i, "character maps to <undefined>");
      put(cp, i, 1);
      i += 1;
      continue;
    }
    if (b < 0x80) { put(b, i, 1); i += 1; continue; }
    if (b < 0xc2 || b > 0xf4) return stop(i, "invalid start byte");
    const n = b < 0xe0 ? 2 : b < 0xf0 ? 3 : 4;
    let cp = b & (n === 2 ? 0x1f : n === 3 ? 0x0f : 0x07);
    for (let k = 1; k < n; k++) {
      if (i + k >= bytes.length) return stop(i, "unexpected end of data");
      const c = bytes[i + k];
      const lo = k > 1 ? 0x80 : b === 0xe0 ? 0xa0 : b === 0xf0 ? 0x90 : 0x80;
      const hi = k > 1 ? 0xbf : b === 0xed ? 0x9f : b === 0xf4 ? 0x8f : 0xbf;
      if (c < lo || c > hi) return stop(i, "invalid continuation byte");
      cp = (cp << 6) | (c & 63);
    }
    put(cp, i, n);
    i += n;
  }
  return { units, fail: null };
}

export const textOf = (c: Coded) => c.units.map((u) => u.ch).join("");
export const bytesOf = (c: Coded) => c.units.flatMap((u) => u.bytes);

/* ---------------- one trip through the file ---------------- */

export interface Config { name: string; form: Form; writer: Enc; reader: Enc; tidy: boolean }
/** found: the customer is matched. twin: right to the eye, not equal. garbled: wrong text, no error. */
export type Outcome = "found" | "twin" | "garbled" | "write-error" | "read-error";
export interface Trip { config: Config; sent: string; written: Coded; read: Coded | null; got: string | null; outcome: Outcome; round: number }

/** What the customer table holds. Your own system stores names in NFC. */
export const stored = (name: string) => name.normalize("NFC");

export function trip(c: Config, sent = c.name.normalize(c.form), round = 1): Trip {
  const base = { config: { ...c }, sent, round };
  const written = encode(sent, c.writer);
  if (written.fail) return { ...base, written, read: null, got: null, outcome: "write-error" };
  const read = decode(bytesOf(written), c.reader);
  if (read.fail) return { ...base, written, read, got: null, outcome: "read-error" };
  const raw = textOf(read), got = c.tidy ? raw.normalize("NFC") : raw;
  const outcome: Outcome = got === stored(c.name) ? "found" : got.normalize("NFC") === stored(c.name) ? "twin" : "garbled";
  return { ...base, written, read, got, outcome };
}

/* ---------------- state ---------------- */

export const NAMES = ["José", "Zoë Müller", "Anna", "Ángel", "Łukasz"] as const;
export const MAX_NAME = 12;
export type Guess = "error" | "wrong" | "right";
export interface State { config: Config; guess: Guess | null; last: Trip | null; trips: Trip[] }
export type Action =
  | { type: "name"; name: string }
  | { type: "form"; form: Form }
  | { type: "writer"; enc: Enc }
  | { type: "reader"; enc: Enc }
  | { type: "tidy"; on: boolean }
  | { type: "send" }
  | { type: "again" }
  | { type: "guess"; guess: Guess }
  | { type: "reset" };

export function init(): State {
  return { config: { name: "José", form: "NFC", writer: "utf-8", reader: "cp1252", tidy: false }, guess: null, last: null, trips: [] };
}

/** The question is about UTF-8 bytes read as Windows-1252. */
export const revealed = (s: State) => s.trips.some((t) => t.config.writer === "utf-8" && t.config.reader === "cp1252" && t.outcome === "garbled");
/** The text that came out can be written and read once more, as when a file is exported again. */
export const canRepeat = (s: State) => s.last?.outcome === "garbled" && s.last.round < 4;

export interface Challenge { id: string; text: string; met: (s: State) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "loud", text: "Make the reader stop with an error, so that nothing wrong is stored.", met: (s) => s.trips.some((t) => t.outcome === "read-error") },
  { id: "ascii", text: "Find a name that arrives safely although the two sides disagree.", met: (s) => s.trips.some((t) => t.outcome === "found" && t.config.writer !== t.config.reader) },
  { id: "twin", text: "Get the name across correctly and still not find the customer. Then repair it on the way in.", met: (s) => s.trips.some((t) => t.outcome === "twin") && s.trips.some((t) => t.outcome === "found" && t.config.tidy && t.config.form === "NFD") },
  { id: "twice", text: "Garble a name, then send the result on and garble it again.", met: (s) => s.trips.some((t) => t.round > 1 && t.outcome === "garbled") },
];

export function step(s: State, a: Action): State {
  const set = (c: Partial<Config>): State => ({ ...s, last: null, config: { ...s.config, ...c } });
  switch (a.type) {
    case "reset": return init();
    case "name": return set({ name: [...a.name.normalize("NFC")].slice(0, MAX_NAME).join("") });
    case "form": return set({ form: a.form });
    case "writer": return set({ writer: a.enc });
    case "reader": return set({ reader: a.enc });
    case "tidy": return set({ tidy: a.on });
    case "guess": return s.guess || revealed(s) ? s : { ...s, guess: a.guess };
    case "send": {
      if (!s.config.name) return s;
      const t = trip(s.config);
      return { ...s, last: t, trips: [...s.trips, t] };
    }
    case "again": {
      if (!canRepeat(s)) return s;
      const t = trip(s.config, s.last!.got!, s.last!.round + 1);
      return { ...s, last: t, trips: [...s.trips, t] };
    }
  }
}
