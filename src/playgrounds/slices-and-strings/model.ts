// Slices and strings playground: cut a notification preview to N bytes.
//
// Purpose. After this, the reader can answer: "Where may a &str end, and what happens when my
// byte limit lands inside a character?" A String owns a heap buffer of UTF-8 bytes (ptr, len,
// cap). A &str is a fat pointer (ptr, len) into the same bytes, and it must cover whole
// characters. &body[..n] with n inside a multi-byte character panics at runtime with
// "end byte index n is not a char boundary". The same bytes as &[u8] may end anywhere.
//
// The reader picks or types a message, drags the slice end over the real UTF-8 bytes (char
// boundaries marked), predicts "text" or "panic", and runs preview(). The fix,
// floor_char_boundary, walks the cut back to the nearest boundary. A counterfactual shows the
// same cut in Go (bytes, may leave a broken sequence), Python (code points, may blow the byte
// budget) and JavaScript (UTF-16 code units, may split a surrogate pair). Runs are tallied for
// the closing sentence.
//
// The UTF-8 encoder below is written out by hand (and tested against TextEncoder) so the model
// shows exactly the bytes Rust stores. Plain state + a pure step function, no browser needed.

/* ---------------------------------------------------------------- UTF-8 */

/** Encode one Unicode scalar value as UTF-8 bytes. */
export function encodeUtf8(cp: number): number[] {
  if (cp < 0x80) return [cp];
  if (cp < 0x800) return [0xc0 | (cp >> 6), 0x80 | (cp & 0x3f)];
  if (cp < 0x10000) return [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)];
  return [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)];
}

export interface CharInfo {
  /** Byte offset of the first byte. */
  start: number;
  bytes: number[];
  /** Unicode scalar value (a Rust char). */
  cp: number;
  text: string;
  /** Offset in UTF-16 code units (what JavaScript's length and slice count). */
  u16: number;
  /** Index in code points (what Python's len and slicing count). */
  index: number;
}

/** Split text into Rust chars with their UTF-8 bytes. Lone surrogates become U+FFFD, as in Rust's from_utf16_lossy. */
export function analyse(text: string): CharInfo[] {
  const out: CharInfo[] = [];
  let start = 0;
  let u16 = 0;
  let index = 0;
  for (const ch of text) {
    let cp = ch.codePointAt(0)!;
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    const bytes = encodeUtf8(cp);
    out.push({ start, bytes, cp, text: String.fromCodePoint(cp), u16, index });
    start += bytes.length;
    u16 += ch.length;
    index += 1;
  }
  return out;
}

export const utf8Bytes = (text: string): number[] => analyse(text).flatMap((c) => c.bytes);

/** A continuation byte looks like 10xxxxxx. */
export const isContinuation = (b: number) => (b & 0xc0) === 0x80;

/** Rust's str::is_char_boundary: 0 and len are boundaries; past len is not. */
export function isCharBoundary(bytes: number[], i: number): boolean {
  if (i === 0 || i === bytes.length) return true;
  if (i < 0 || i > bytes.length) return false;
  return !isContinuation(bytes[i]);
}

/** Rust's str::floor_char_boundary (stable since 1.91). */
export function floorCharBoundary(bytes: number[], i: number): number {
  if (i >= bytes.length) return bytes.length;
  let e = i;
  while (e > 0 && !isCharBoundary(bytes, e)) e--;
  return e;
}

/** The char whose bytes contain byte offset i. */
export function charAt(chars: CharInfo[], i: number): CharInfo | undefined {
  return chars.find((c) => i >= c.start && i < c.start + c.bytes.length);
}

/**
 * How Rust's Debug prints a char inside a panic message. Most characters print as themselves;
 * combining marks, joiners, variation selectors, non-ASCII spaces and other invisible ones are
 * escaped as '\u{…}'. This is the subset that matters for messages people type.
 */
export function debugChar(cp: number): string {
  const escaped =
    (cp >= 0x80 && cp <= 0xa0) || cp === 0xad || cp === 0x1680 ||
    (cp >= 0x0300 && cp <= 0x036f) || (cp >= 0x1ab0 && cp <= 0x1aff) || (cp >= 0x1dc0 && cp <= 0x1dff) ||
    (cp >= 0x2000 && cp <= 0x200f) || (cp >= 0x2028 && cp <= 0x202f) || (cp >= 0x205f && cp <= 0x2064) ||
    (cp >= 0x20d0 && cp <= 0x20ff) || cp === 0x3000 || (cp >= 0xfe00 && cp <= 0xfe0f) ||
    (cp >= 0xfe20 && cp <= 0xfe2f) || cp === 0xfeff || (cp >= 0xe0000 && cp <= 0xe007f) || (cp >= 0xe0100 && cp <= 0xe01ef);
  if (cp === 0x27) return "'\\''";
  if (cp === 0x5c) return "'\\\\'";
  return escaped ? `'\\u{${cp.toString(16)}}'` : `'${String.fromCodePoint(cp)}'`;
}

/**
 * The message Rust (1.96 and later) panics with for &s[..end]. null when the slice is valid.
 * Before 1.96 the text read "byte index 15 is not a char boundary; it is inside '€' (bytes
 * 14..17) of `…`".
 */
export function slicePanic(text: string, end: number): string | null {
  const chars = analyse(text);
  const bytes = chars.flatMap((c) => c.bytes);
  if (end > bytes.length) return `end byte index ${end} is out of bounds for string of length ${bytes.length}`;
  if (isCharBoundary(bytes, end)) return null;
  const c = charAt(chars, end)!;
  return `end byte index ${end} is not a char boundary; it is inside ${debugChar(c.cp)} (bytes ${c.start}..${c.start + c.bytes.length} of string)`;
}

/** Characters that attach to the previous one on screen (a simplified grapheme rule). */
export function isExtender(cp: number): boolean {
  return (cp >= 0x0300 && cp <= 0x036f) || (cp >= 0x1ab0 && cp <= 0x1aff) || (cp >= 0x1dc0 && cp <= 0x1dff) ||
    (cp >= 0x20d0 && cp <= 0x20ff) || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xfe20 && cp <= 0xfe2f) ||
    (cp >= 0x1f3fb && cp <= 0x1f3ff) || cp === 0x200d || (cp >= 0xe0020 && cp <= 0xe007f) || (cp >= 0xe0100 && cp <= 0xe01ef);
}

/**
 * True when a cut at byte offset `end` is a char boundary but splits what the reader sees as
 * one character: an accent from its letter, a skin tone from its emoji, the halves of a ZWJ
 * sequence. Real code uses a full grapheme segmenter (unicode-segmentation, Intl.Segmenter).
 */
export function splitsGrapheme(text: string, end: number): boolean {
  const chars = analyse(text);
  const next = chars.find((c) => c.start === end);
  if (!next || end === 0) return false;
  const prev = chars.find((c) => c.start + c.bytes.length === end);
  return isExtender(next.cp) || prev?.cp === 0x200d;
}

/* ---------------------------------------------------------------- the four languages */

export interface RustRun {
  /** The preview's byte length, or null if it panicked. */
  end: number | null;
  panic: string | null;
  text: string;
  /** Bytes given up by the fix (limit minus the boundary it used). */
  back: number;
  grapheme: boolean;
}

/** preview(body, max): naive is `&body[..max]`, fixed uses floor_char_boundary. Both return body whole when it fits. */
export function rustPreview(text: string, max: number, fixed: boolean): RustRun {
  const bytes = utf8Bytes(text);
  if (bytes.length <= max) return { end: bytes.length, panic: null, text, back: 0, grapheme: false };
  const end = fixed ? floorCharBoundary(bytes, max) : max;
  const panic = slicePanic(text, end);
  if (panic) return { end: null, panic, text: "", back: 0, grapheme: false };
  return { end, panic: null, text: decodeUtf8(bytes.slice(0, end)), back: max - end, grapheme: splitsGrapheme(text, end) };
}

/** Lossy decode (invalid sequences become U+FFFD), as a push client or json.Marshal shows them. */
export function decodeUtf8(bytes: number[]): string {
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    const need = b < 0x80 ? 1 : b >= 0xf8 ? 0 : b >= 0xf0 ? 4 : b >= 0xe0 ? 3 : b >= 0xc2 ? 2 : 0;
    if (need === 0 || i + need > bytes.length || bytes.slice(i + 1, i + need).some((x) => !isContinuation(x))) {
      out += "�";
      i += 1;
      continue;
    }
    let cp = need === 1 ? b : b & (0xff >> (need + 1));
    for (let k = 1; k < need; k++) cp = (cp << 6) | (bytes[i + k] & 0x3f);
    out += String.fromCodePoint(cp);
    i += need;
  }
  return out;
}

export interface OtherRun {
  /** What the push service receives, as text (broken bytes shown as U+FFFD). */
  shown: string;
  /** UTF-8 bytes on the wire. */
  bytes: number;
  /** The cut left an invalid UTF-8 sequence (Go) or a lone surrogate (JavaScript). */
  broken: boolean;
  /** Over the byte budget. */
  over: boolean;
}

/** Go: body[:max] slices bytes. Never panics on a boundary; may leave half a sequence. */
export function goPreview(text: string, max: number): OtherRun {
  const bytes = utf8Bytes(text);
  if (bytes.length <= max) return { shown: text, bytes: bytes.length, broken: false, over: false };
  const cut = bytes.slice(0, max);
  return { shown: decodeUtf8(cut), bytes: max, broken: !isCharBoundary(bytes, max), over: false };
}

/** Python: body[:max] slices code points. Always valid text; may exceed a byte budget. */
export function pythonPreview(text: string, max: number): OtherRun {
  const chars = analyse(text);
  const kept = chars.length <= max ? chars : chars.slice(0, max);
  const n = kept.reduce((a, c) => a + c.bytes.length, 0);
  return { shown: kept.map((c) => c.text).join(""), bytes: n, broken: false, over: n > max };
}

/** JavaScript: body.slice(0, max) slices UTF-16 code units. May split a surrogate pair. */
export function jsPreview(text: string, max: number): OtherRun {
  const cut = text.length <= max ? text : text.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  const broken = cut.length > 0 && last >= 0xd800 && last <= 0xdbff;
  // TextEncoder turns a lone surrogate into U+FFFD, 3 bytes.
  const n = utf8Bytes(cut).length;
  return { shown: broken ? cut.slice(0, -1) + "�" : cut, bytes: n, broken, over: n > max };
}

/* ---------------------------------------------------------------- samples */

export type SampleId = "zoe" | "wave" | "chloe" | "order" | "thumbs" | "paid";
export const SAMPLES: { id: SampleId; label: string; text: string; limit: number }[] = [
  { id: "zoe", label: "Zoë sent you €20", text: "Zoë sent you €20", limit: 15 },
  { id: "wave", label: "Hi 👋 see you at 5", text: "Hi 👋 see you at 5", limit: 5 },
  { id: "chloe", label: "Chloé replied (é as e + accent)", text: "Chloé replied", limit: 6 },
  { id: "order", label: "订单已发货 (order shipped)", text: "订单已发货", limit: 10 },
  { id: "thumbs", label: "👍🏽 Approved", text: "👍🏽 Approved", limit: 6 },
  { id: "paid", label: "Payment received", text: "Payment received", limit: 10 },
];
export const MAX_CUSTOM_BYTES = 64;

/* ---------------------------------------------------------------- state */

export type Call = "text" | "panic";
export type Guess = "chars" | "bytes" | "panic";
export const ANSWER: Guess = "panic";

export interface Run {
  id: number;
  text: string;
  limit: number;
  fixed: boolean;
  call: Call | null;
  right: boolean | null;
  rust: RustRun;
  go: OtherRun;
  py: OtherRun;
  js: OtherRun;
}

export interface Tally {
  runs: number;
  panics: number;
  fixedRuns: number;
  maxBack: number;
  goBroken: number;
  pyOver: number;
  jsBroken: number;
  graphemes: number;
  calls: number;
  rightCalls: number;
  limits: number[];
}
const tally = (): Tally => ({ runs: 0, panics: 0, fixedRuns: 0, maxBack: 0, goBroken: 0, pyOver: 0, jsBroken: 0, graphemes: 0, calls: 0, rightCalls: 0, limits: [] });

export type ChallengeId = "panic" | "fixSame" | "jsSplit" | "grapheme";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "panic", text: "Make preview() panic." },
  { id: "fixSame", text: "Turn on the fix and run at a limit that panicked." },
  { id: "jsSplit", text: "Find a cut where JavaScript keeps half an emoji." },
  { id: "grapheme", text: "Find a cut that is valid UTF-8 but splits what the reader sees as one character." },
];

export interface Ev { id: number; ok: boolean; path: string[]; text: string }

export interface State {
  sample: SampleId | "custom";
  text: string;
  limit: number;
  fixed: boolean;
  guess: Guess | null;
  last: Run | null;
  /** "text|limit" pairs that panicked, for the fixSame challenge. */
  panicked: string[];
  t: Tally;
  done: ChallengeId[];
  log: Ev[];
  seq: number;
}

export type Action =
  | { type: "reset" }
  | { type: "guess"; guess: Guess }
  | { type: "sample"; sample: SampleId }
  | { type: "text"; text: string }
  | { type: "limit"; limit: number }
  | { type: "nudge"; by: number }
  | { type: "fix"; fixed: boolean }
  | { type: "run"; call?: Call };

export function init(): State {
  const s = SAMPLES[0];
  return { sample: s.id, text: s.text, limit: s.limit, fixed: false, guess: null, last: null, panicked: [], t: tally(), done: [], log: [], seq: 0 };
}

export const byteLen = (st: State) => utf8Bytes(st.text).length;
export const revealed = (st: State) => st.t.runs > 0;

/** Keep text within the custom budget, never cutting a character. */
export function clampText(text: string): string {
  let out = "";
  let n = 0;
  for (const ch of text) {
    const b = utf8Bytes(ch).length;
    if (n + b > MAX_CUSTOM_BYTES) break;
    out += ch;
    n += b;
  }
  return out;
}

const clampLimit = (n: number, len: number) => Math.max(0, Math.min(len, Math.round(n)));
const quote = (s: string) => `"${s}"`;

function addDone(done: ChallengeId[], id: ChallengeId, cond: boolean): ChallengeId[] {
  return cond && !done.includes(id) ? [...done, id] : done;
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "guess":
      return st.t.runs > 0 ? st : { ...st, guess: a.guess };
    case "sample": {
      const s = SAMPLES.find((x) => x.id === a.sample);
      if (!s) return st;
      return { ...st, sample: s.id, text: s.text, limit: s.limit };
    }
    case "text": {
      const text = clampText(a.text);
      const len = utf8Bytes(text).length;
      return { ...st, sample: "custom", text, limit: clampLimit(Math.min(st.limit, len), len) };
    }
    case "limit":
      return { ...st, limit: clampLimit(a.limit, byteLen(st)) };
    case "nudge":
      return { ...st, limit: clampLimit(st.limit + a.by, byteLen(st)) };
    case "fix":
      return { ...st, fixed: a.fixed };
    case "run": {
      const rust = rustPreview(st.text, st.limit, st.fixed);
      const go = goPreview(st.text, st.limit);
      const py = pythonPreview(st.text, st.limit);
      const js = jsPreview(st.text, st.limit);
      const call = a.call ?? null;
      const right = call === null ? null : (call === "panic") === (rust.panic !== null);
      const seq = st.seq + 1;
      const key = `${st.text}|${st.limit}`;
      const run: Run = { id: seq, text: st.text, limit: st.limit, fixed: st.fixed, call, right, rust, go, py, js };
      const t: Tally = {
        runs: st.t.runs + 1,
        panics: st.t.panics + (rust.panic ? 1 : 0),
        fixedRuns: st.t.fixedRuns + (st.fixed ? 1 : 0),
        maxBack: Math.max(st.t.maxBack, st.fixed ? rust.back : 0),
        goBroken: st.t.goBroken + (go.broken ? 1 : 0),
        pyOver: st.t.pyOver + (py.over ? 1 : 0),
        jsBroken: st.t.jsBroken + (js.broken ? 1 : 0),
        graphemes: st.t.graphemes + (rust.grapheme ? 1 : 0),
        calls: st.t.calls + (call ? 1 : 0),
        rightCalls: st.t.rightCalls + (right ? 1 : 0),
        limits: st.t.limits.includes(st.limit) ? st.t.limits : [...st.t.limits, st.limit],
      };
      let done = st.done;
      done = addDone(done, "panic", rust.panic !== null);
      done = addDone(done, "fixSame", st.fixed && st.panicked.includes(key));
      done = addDone(done, "jsSplit", js.broken);
      done = addDone(done, "grapheme", rust.panic === null && rust.grapheme);
      const code = st.fixed ? `floor_char_boundary(${st.limit})` : `&body[..${st.limit}]`;
      const ev: Ev = rust.panic
        ? { id: seq, ok: false, path: [code, "panic"], text: rust.panic }
        : {
            id: seq, ok: true, path: [code, `${rust.end} bytes`],
            text: `preview = ${quote(rust.text)}` + (rust.back ? `, cut moved back ${rust.back} byte${rust.back === 1 ? "" : "s"}` : "") + (rust.grapheme ? ". Valid UTF-8, but it splits a visible character." : "."),
          };
      return {
        ...st, last: run, t, done, seq,
        panicked: rust.panic && !st.panicked.includes(key) ? [...st.panicked, key] : st.panicked,
        log: [ev, ...st.log].slice(0, 6),
      };
    }
  }
}
