// Block-cipher modes playground: a stolen backup of a motion sensor, and no key.
//
// After this, the reader can answer: the cipher is strong and the key is secret, so what can the
// stored file still give away? (Encrypted block by block, equal records stay equal and the week can
// be read off. In counter mode with a repeated nonce, two weeks side by side show what changed.
// With a fresh nonce for every file, neither works.)
//
// The cipher is a toy with the real shape: a keyed one-to-one mapping of 16-bit blocks. AES does
// the same with 128 bits. This one can be broken by trying every key. Plain state + a pure step function.

export type Mode = "ecb" | "same" | "fresh";
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Eight records a day, one for every three hours. */
export const SLOTS = 8;
export const slotName = (i: number) => `${String(i * 3).padStart(2, "0")}-${String(i * 3 + 3).padStart(2, "0")}`;
export const LAST_EMPTY = 5; // Saturday
export const CHANGED_DAY = 2; // Wednesday

const KEYS = [0x3a7c, 0xd15b, 0x6ef0, 0x92c4];
/** One scrambling round for half a block. */
function scramble(half: number, key: number): number {
  let x = Math.imul(half + 1, 0x9e35) ^ key;
  x = Math.imul(x ^ (x >>> 7), 0x6d2b);
  return (x ^ (x >>> 11)) & 0xff;
}
/** The toy block cipher: four rounds on a 16-bit block. Every input has its own output. */
export function encryptBlock(block: number): number {
  let l = block >> 8, r = block & 0xff;
  for (const k of KEYS) [l, r] = [r, l ^ scramble(r, k)];
  return (l << 8) | r;
}

/** One record as the sensor writes it: two letters, "no" motion or "mo"tion. */
const QUIET = 0x6e6f, MOTION = 0x6d6f;
const word = (motion: boolean) => (motion ? MOTION : QUIET);

const W = "..#...##", SAT = "........", SUN = "..######";
const parse = (rows: string[]) => rows.flatMap((r) => Array.from(r, (c) => c === "#"));
/** Last week: up, out, back in the evening. Nobody home on Saturday. */
export const LAST_WEEK = parse([W, W, W, W, W, SAT, SUN]);
/** This week: the same, and somebody stayed at home on Wednesday from 9 to 15. */
const THIS_WEEK = parse([W, W, "..###.##", W, W, SAT, SUN]);

/** Numbers used once, except in "same". The counter takes the low 6 bits, for 56 records. */
const NONCE = { last: 411, this: 702 };

export function encrypt(week: boolean[], mode: Mode, nonce: number): number[] {
  return week.map((m, i) => (mode === "ecb" ? encryptBlock(word(m)) : word(m) ^ encryptBlock(nonce * 64 + i)));
}

export interface State {
  mode: Mode;
  /** look at one file, or at the difference of the two */
  view: "one" | "compare";
  /** the plain log of this week, which the reader may change */
  week: boolean[];
  open: boolean;
  /** the reader's answers, given without the key */
  empty: number | null;
  odd: number | null;
  prediction: Prediction | null;
}
export type Prediction = "nothing" | "day" | "key";
export type Action =
  | { type: "mode"; mode: Mode }
  | { type: "view"; view: State["view"] }
  | { type: "toggle"; index: number }
  | { type: "open" }
  | { type: "empty"; day: number }
  | { type: "odd"; day: number }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({ mode: "ecb", view: "one", week: THIS_WEEK, open: false, empty: null, odd: null, prediction: null });

/** The two files as they lie in the storage bucket. */
export function files(s: State): { last: number[]; now: number[] } {
  return { last: encrypt(LAST_WEEK, s.mode, NONCE.last), now: encrypt(s.week, s.mode, s.mode === "same" ? NONCE.last : NONCE.this) };
}
/** What the outsider has on the screen: last week's file, or both files XORed together. */
export function seen(s: State): number[] {
  const { last, now } = files(s);
  return s.view === "one" ? last : last.map((c, i) => c ^ now[i]);
}
export const distinct = (blocks: number[]) => new Set(blocks).size;
/** Records in which the two weeks really differ. */
export const edits = (s: State) => s.week.filter((m, i) => m !== LAST_WEEK[i]).length;
/** Records that the two stored files show as different. */
export const visibleEdits = (s: State) => { const { last, now } = files(s); return last.filter((c, i) => c !== now[i]).length; };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "mode": return { ...s, mode: a.mode, view: a.mode === "ecb" ? "one" : s.view };
    case "view": return { ...s, view: a.view };
    case "toggle": return { ...s, week: s.week.map((m, i) => (i === a.index ? !m : m)) };
    case "open": return { ...s, open: !s.open };
    case "empty": return { ...s, empty: a.day };
    case "odd": return { ...s, odd: a.day };
    case "predict": return s.empty !== null ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
