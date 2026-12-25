// Strings: a nightly import cuts customer names out of 4 MB batches. The reader looks at one name
// as bytes, code points and visible characters, draws an avatar from it, and then keeps names in
// memory while the batches go by.
//
// After this, the reader can answer: what does s[i] give me, what does range give me, and what does
// keeping a short piece of a long string cost? (A byte; a code point; the whole long string, because
// the piece points into it. strings.Clone copies the piece and lets the rest go.)
//
// Lengths, offsets and the held memory were compared with Go 1.25: ten names cut from ten 4 MB
// strings held 40 MB, and ten clones held less than 0.1 MB.
// Plain state + a pure step function, so it can be tested without a browser.

export interface Name { label: string; /** What a reader sees as characters, in order. */ seen: string[] }
export const NAMES: Name[] = [
  { label: "Ana", seen: ["A", "n", "a"] },
  { label: "Élodie", seen: ["\u00c9", "l", "o", "d", "i", "e"] },
  { label: "Élodie, accent apart", seen: ["E\u0301", "l", "o", "d", "i", "e"] },
  { label: "李娜", seen: ["李", "娜"] },
  { label: "👩‍💻 Kim", seen: ["👩\u200d💻", " ", "K", "i", "m"] },
];
export const BATCH_MB = 4;
export const MAX_BATCHES = 30;

export interface Piece { text: string; at: number; bytes: number[] }
export interface Batch { bytes: number; clone: boolean }
export interface State {
  name: number;
  /** The byte the reader clicked. */
  at: number | null;
  clone: boolean;
  batches: Batch[];
  tried: number[];
  found: { inside: boolean; leak: boolean; freed: boolean };
}
export type Action =
  | { type: "name"; i: number }
  | { type: "at"; i: number }
  | { type: "clone"; on: boolean }
  | { type: "batches"; n: number }
  | { type: "reset" };

export function utf8(cp: number): number[] {
  if (cp < 0x80) return [cp];
  if (cp < 0x800) return [0xc0 | (cp >> 6), 0x80 | (cp & 63)];
  if (cp < 0x10000) return [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
  return [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
}
const place = (parts: string[]): Piece[] => {
  let at = 0;
  return parts.map((text) => {
    const bytes = [...text].flatMap((c) => utf8(c.codePointAt(0)!));
    const p = { text, at, bytes };
    at += bytes.length;
    return p;
  });
};
/** What the reader sees, with the byte offset of each character. */
export const clusters = (n: Name) => place(n.seen);
/** What `for i, r := range name` visits: i is `at`, r is `text`. */
export const runes = (n: Name) => place([...n.seen.join("")]);
export const bytesOf = (n: Name) => runes(n).flatMap((r) => r.bytes);
export const hex = (b: number) => b.toString(16).toUpperCase().padStart(2, "0");
export const codePoint = (s: string) => `U+${s.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`;

export type Way = "byte" | "rune" | "cluster";
export const WAYS: Way[] = ["byte", "rune", "cluster"];
/** The avatar each way draws, and whether it is the character a person would expect. */
export function avatar(n: Name, way: Way): { text: string; ok: boolean } {
  const want = n.seen[0], first = runes(n)[0];
  if (way === "cluster") return { text: want, ok: true };
  if (way === "rune") return { text: first.text, ok: first.text === want };
  // One byte of a longer sequence is not valid UTF-8, so a browser draws U+FFFD.
  return first.bytes.length === 1 ? { text: first.text, ok: first.text === want } : { text: "\ufffd", ok: false };
}
export const right = (s: State, way: Way) => s.tried.filter((i) => avatar(NAMES[i], way).ok).length;

export const textBytes = (s: State) => s.batches.reduce((a, b) => a + b.bytes, 0);
export const pinned = (s: State) => s.batches.filter((b) => !b.clone).length;
export const heldMB = (s: State) => pinned(s) * BATCH_MB;

export const init = (): State => ({ name: 1, at: null, clone: false, batches: [], tried: [1], found: { inside: false, leak: false, freed: false } });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "name": return NAMES[a.i] ? { ...s, name: a.i, at: null, tried: s.tried.includes(a.i) ? s.tried : [...s.tried, a.i] } : s;
    case "at": {
      const n = NAMES[s.name];
      if (a.i < 0 || a.i >= bytesOf(n).length) return s;
      const inside = !runes(n).some((r) => r.at === a.i);
      return { ...s, at: a.i, found: { ...s.found, inside: s.found.inside || inside } };
    }
    case "clone": return { ...s, clone: a.on };
    case "batches": {
      const n = Math.min(a.n, MAX_BATCHES - s.batches.length);
      if (n <= 0) return s;
      const one: Batch = { bytes: bytesOf(NAMES[s.name]).length, clone: s.clone };
      return {
        ...s, batches: [...s.batches, ...Array.from({ length: n }, () => one)],
        found: { ...s.found, leak: s.found.leak || !s.clone, freed: s.found.freed || s.clone },
      };
    }
    case "reset": return init();
  }
}
