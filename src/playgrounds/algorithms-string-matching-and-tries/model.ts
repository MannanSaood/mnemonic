// Never go back: look for a pattern in a log of login events, and decide after each mismatch how far
// the pattern may move. Then walk a trie of words letter by letter.
//
// After this, the reader can answer: why is it safe to stay where I am in the text after a mismatch,
// how far may the pattern move, and why does a lookup in a trie not get slower with more words?
//
// The text is covered until it is read. A move that is too small re-reads letters whose value is
// known. A move that is too large can jump over a match. The right move comes from the pattern alone:
// the longest start of the pattern that the letters read so far also end with.
// Plain state + a pure step function, so it can be tested without a browser.

export interface Puzzle { pattern: string; text: string; about: string }
export const PUZZLES = {
  fails: { pattern: "FFFL", text: "FFFFLOFFLFFFFFLOFFFO", about: "Three failed logins, then a login" },
  pairs: { pattern: "FLFLR", text: "FLFLFLROFLFFLFLRFLFL", about: "Fail, login, fail, login, password reset" },
  mixed: { pattern: "LRFO", text: "LRFLRFOLRLRFOLLRFFLO", about: "Login, reset, fail, logout: no letter repeats" },
} as const satisfies Record<string, Puzzle>;
export type Name = keyof typeof PUZZLES;

/** For each number of matched letters (index + 1), how many of them still match after the move. */
export function keepTable(p: string): number[] {
  const keep = new Array<number>(p.length).fill(0);
  for (let i = 1, k = 0; i < p.length; i++) {
    while (k > 0 && p[i] !== p[k]) k = keep[k - 1];
    if (p[i] === p[k]) k++;
    keep[i] = k;
  }
  return keep;
}
/** The largest move that cannot skip a match, when `matched` letters are known to match. */
export const safeMove = (p: string, matched: number) => (matched ? matched - keepTable(p)[matched - 1] : 1);
export const allMatches = (text: string, p: string) => [...text].flatMap((_, i) => (text.startsWith(p, i) ? [i] : []));

/** Comparisons for the whole text: moving one place at a time from scratch, or by the table. */
export function comparisons(text: string, p: string, byTable: boolean): number {
  let n = 0;
  if (byTable) {
    const keep = keepTable(p);
    for (let i = 0, k = 0; i < text.length; ) {
      n++;
      if (text[i] === p[k]) { i++; if (++k === p.length) k = keep[k - 1]; }
      else if (k) k = keep[k - 1]; else i++;
      if (i - k + p.length > text.length) break;
    }
    return n;
  }
  for (let s = 0; s + p.length <= text.length; s++) for (let j = 0; j < p.length; j++) { n++; if (text[s + j] !== p[j]) break; }
  return n;
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz", BASE = ["pay", "payee", "payout", "plan", "plans", "port", "post", "refund"];
/** The base words, plus `extra` made-up words of 4 to 8 letters. */
export function wordList(extra: number): string[] {
  let seed = 5;
  const rnd = (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
  const words = new Set(BASE);
  while (words.size < BASE.length + extra) words.add(Array.from({ length: 4 + rnd(5) }, () => LETTERS[rnd(26)]).join(""));
  return [...words].sort();
}
export const EXTRA = 10_000;
const LISTS = new Map<number, string[]>();
export const words = (extra: number) => LISTS.get(extra) ?? LISTS.set(extra, wordList(extra)).get(extra)!;
export const under = (list: readonly string[], prefix: string) => list.filter((w) => w.startsWith(prefix));
/** The letters that can follow a prefix, with the number of words behind each. */
export function branches(list: readonly string[], prefix: string): [string, number][] {
  const count = new Map<string, number>();
  for (const w of under(list, prefix)) if (w.length > prefix.length) count.set(w[prefix.length], (count.get(w[prefix.length]) ?? 0) + 1);
  return [...count].sort(([a], [b]) => (a < b ? -1 : 1));
}

export type Prediction = "scratch" | "keep" | "past";
export interface State {
  puzzle: Name;
  at: number; // where the pattern lies: the text position of its first letter
  matched: number; // letters of the pattern known to match there
  read: number; // letters of the text uncovered so far
  mismatch: boolean; // the letter after the matched ones was read and differs
  done: boolean;
  compared: number;
  back: number; // places moved back in the text, in total
  moves: { size: number; safe: number }[];
  found: number[];
  skipped: number[]; // matches the reader jumped over
  note: string;
  prefix: string;
  extra: number;
  prediction: Prediction | null;
  revealed: boolean;
}
export const start = (puzzle: Name) => ({ puzzle, at: 0, matched: 0, read: 0, mismatch: false, done: false, compared: 0, back: 0, moves: [] as State["moves"], found: [] as number[], skipped: [] as number[] });
export const init = (): State => ({ ...start("fails"), note: "The log is covered. Press Read on.", prefix: "", extra: 0, prediction: null, revealed: false });

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "read" } // compare until there is something to decide
  | { type: "move"; size: number }
  | { type: "rest"; by: "table" | "one" }
  | { type: "puzzle"; name: Name }
  | { type: "restart" }
  | { type: "letter"; ch: string }
  | { type: "up" }
  | { type: "extra"; on: boolean }
  | { type: "reset" };

const places = (n: number) => `${n} ${n === 1 ? "place" : "places"}`;
export const deciding = (s: State) => !s.done && s.matched > 0 && (s.mismatch || s.matched === PUZZLES[s.puzzle].pattern.length);

/** Compare letters until two or more match and then one differs, the whole pattern matches, or the text ends. */
function readOn(s: State): State {
  const { text, pattern: p } = PUZZLES[s.puzzle];
  let { at, matched, read, compared } = s;
  for (;;) {
    if (at + p.length > text.length) return { ...s, at, matched, read, compared, mismatch: false, done: true, note: `${s.note} The pattern no longer fits in the rest of the log. Finished.`.trim() };
    const i = at + matched;
    compared++;
    read = Math.max(read, i + 1);
    if (text[i] === p[matched]) {
      if (++matched < p.length) continue;
      return { ...s, at, matched, read, compared, mismatch: false, found: s.found.includes(at) ? s.found : [...s.found, at], note: `Found at ${at + 1}. All ${p.length} letters match. How far may the pattern move now?` };
    }
    if (matched > 1) return { ...s, at, matched, read, compared, mismatch: true, note: `${matched} letters match, then the log has ${text[i]} and the pattern wants ${p[matched]}. How far may the pattern move?` };
    at++; // with 0 or 1 letters matched there is only one move
    matched = 0;
  }
}
/** Move the pattern. With `scratch`, forget what matched even when the move is right, as a plain search does. */
function move(s: State, size: number, scratch = false): State {
  const { text, pattern: p } = PUZZLES[s.puzzle], safe = safeMove(p, s.matched);
  if (!deciding(s) || size < 1 || size > s.matched) return s;
  const here = s.at + s.matched, at = s.at + size, right = size === safe && !scratch;
  const matched = right ? s.matched - size : 0;
  const lost = allMatches(text, p).filter((m) => m > s.at && m < at);
  const known = p.slice(0, s.matched);
  const note = right
    ? `Moved ${places(size)}. ${matched ? `The letters read end in ${known.slice(size)}, and the pattern starts with it, so ${matched} still ${matched === 1 ? "matches" : "match"}.` : `No start of the pattern fits the end of ${known}, so it goes past all of it.`}`
    : size < safe
      ? `Moved ${places(size)}, and went back ${places(here - at)} to read known letters again. ${known} already showed that the pattern cannot fit there.`
      : lost.length ? `Moved ${places(size)}, and jumped over a match at ${lost[0] + 1}.` : `Moved ${places(size)}. That passed over ${s.at + safe + 1}, where a match was still possible. This time there was none.`;
  return { ...s, at, matched, mismatch: false, back: s.back + (right ? 0 : here - at), moves: [...s.moves, { size, safe }], skipped: [...s.skipped, ...lost], note, revealed: true };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "read": return s.done || deciding(s) ? s : readOn({ ...s, note: "" });
    case "move": {
      const t = move(s, a.size);
      if (t === s) return s;
      const u = readOn(t);
      return { ...u, note: `${t.note} ${u.note.replace(t.note, "").trim()}` };
    }
    case "rest": {
      if (s.done) return s;
      let t = deciding(s) ? s : readOn({ ...s, note: "" });
      while (!t.done) t = readOn({ ...(a.by === "one" ? move(t, 1, true) : move(t, safeMove(PUZZLES[t.puzzle].pattern, t.matched))), note: "" });
      return { ...t, note: `Finished, ${a.by === "one" ? "one place at a time" : "by the table"}. ${t.found.length} found with ${t.compared} comparisons.` };
    }
    case "puzzle": return { ...s, ...start(a.name), note: `${PUZZLES[a.name].about}. The log is covered.` };
    case "restart": return { ...s, ...start(s.puzzle), note: "The log is covered again." };
    case "letter": return under(words(s.extra), s.prefix + a.ch).length && a.ch.length === 1 ? { ...s, prefix: s.prefix + a.ch } : s;
    case "up": return s.prefix ? { ...s, prefix: s.prefix.slice(0, -1) } : s;
    case "extra": return { ...s, extra: a.on ? EXTRA : 0 };
    case "reset": return init();
  }
}

/** The closing sentence, from the reader's own search. */
export function summary(s: State): string {
  if (!s.done) return "";
  const { text, pattern } = PUZZLES[s.puzzle], one = comparisons(text, pattern, false), table = comparisons(text, pattern, true), all = allMatches(text, pattern).length;
  const parts = [`You read ${text.length} letters with ${s.compared} comparisons and went back ${s.back ? places(s.back) : "0 places"}.`, `One place at a time takes ${one}, the table takes ${table}.`];
  if (s.skipped.length) parts.push(`You found ${s.found.length} of ${all} matches, because a move was too large.`);
  else if (s.back) parts.push("Every place you went back was a letter you knew already.");
  else parts.push(`You found all ${all} and never needed a letter of the log twice after moving on. That is why this works on a stream.`);
  return parts.join(" ");
}
