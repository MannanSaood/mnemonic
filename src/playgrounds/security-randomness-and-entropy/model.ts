// Randomness playground: you hold one password-reset token, and want the next customer's.
//
// After this, the reader can answer: how hard is a 32-character token to guess? (As hard as the
// seed behind it. A formula turns a small seed into a long token, so reading a few characters
// leaves one seed that fits, and that seed gives every later token. The operating system's
// generator has no small seed to find.)
//
// The generator is a real one, small enough to run backwards in the browser: a 32-bit linear
// congruential generator, whose outputs are the top 16 bits of its state. The search is real too.
// Everything runs on made-up tokens. Plain state + a pure step function; the operating system's
// random bytes are passed in with the action.

export type Gen = "formula" | "os";
export type Knows = "nothing" | "day" | "minute";
export type Len = 32 | 64;

const M = 2 ** 32;
const MUL = 1664525;
const ADD = 1013904223;
/** Hex characters in one output of the formula. */
export const CHUNK = 4;

export const nextState = (s: number) => (Math.imul(s, MUL) + ADD) >>> 0;
const INVERSE = (() => { let x = MUL; for (let i = 0; i < 5; i++) x = Math.imul(x, 2 - Math.imul(MUL, x)); return x; })();
export const prevState = (s: number) => Math.imul(s - ADD, INVERSE) >>> 0;
const output = (s: number) => (s >>> 16).toString(16).padStart(4, "0");

/** The first `chars` characters the formula produces from a seed. */
export function stream(seed: number, chars: number): string {
  let s = seed >>> 0, out = "";
  while (out.length < chars) { s = nextState(s); out += output(s); }
  return out;
}

/** The seed is the service's start time in milliseconds, cut to 32 bits. */
export const seedOf = (startMs: number) => startMs % M;

export const WINDOW: Record<Knows, number> = { nothing: M, day: 86_400_000, minute: 60_000 };
const windowStart = (s: State) => (s.knows === "nothing" ? 0 : s.startMs - (s.startMs % WINDOW[s.knows]));

export interface Entry { gen: Gen; knows: Knows; len: Len; read: number; left: number; right: boolean; guessed: boolean }

export interface State {
  gen: Gen;
  knows: Knows;
  len: Len;
  /** When the service started, in milliseconds since 1970. */
  startMs: number;
  /** 128 hex characters from the operating system. */
  osHex: string;
  /** Characters of your own token that you have read. */
  read: number;
  /** Has the next customer's token been issued? */
  sent: boolean;
  log: Entry[];
}

export type Action =
  | { type: "gen"; value: Gen; osHex: string }
  | { type: "knows"; value: Knows }
  | { type: "len"; value: Len }
  | { type: "read" }
  | { type: "send" }
  | { type: "restart"; startMs: number; osHex: string }
  | { type: "reset" };

/** 12 January 2026, 09:14:07.382 UTC. */
export const START = Date.UTC(2026, 0, 12, 9, 14, 7, 382);

export const init = (): State => ({
  gen: "formula", knows: "nothing", len: 32, startMs: START, osHex: "0".repeat(128), read: 0, sent: false, log: [],
});

const issued = (s: State) => (s.gen === "os" ? s.osHex : stream(seedOf(s.startMs), s.len * 2)).slice(0, s.len * 2);
export const mine = (s: State) => issued(s).slice(0, s.len);
export const theirs = (s: State) => issued(s).slice(s.len);

export interface Fit { count: number; seeds: number[] }

/** Every seed in the window that would have produced the characters read so far. */
export function fits(s: State, read = s.read): Fit {
  if (read === 0) return { count: WINDOW[s.knows], seeds: [] };
  const seen = mine(s).slice(0, read);
  const top = parseInt(seen.slice(0, CHUNK), 16);
  const from = windowStart(s) % M;
  const seeds: number[] = [];
  let count = 0;
  // The first output is the top half of the state, so only the low 16 bits are unknown.
  for (let low = 0; low < 65536; low++) {
    let st = ((top << 16) | low) >>> 0;
    const seed = prevState(st);
    if ((seed - from + M) % M >= WINDOW[s.knows]) continue;
    let ok = true;
    for (let i = CHUNK; i < read && ok; i += CHUNK) { st = nextState(st); ok = output(st) === seen.slice(i, i + CHUNK); }
    if (ok) { count++; if (seeds.length < 3) seeds.push(seed); }
  }
  return { count, seeds };
}

/** Seeds left after each step of reading, starting with none read. */
export const shrink = (s: State): number[] => Array.from({ length: s.read / CHUNK + 1 }, (_, i) => fits(s, i * CHUNK).count);

export interface Guess { seed: number; rest: string; next: string }
/** With exactly one seed left, write down everything that follows. */
export function guess(s: State): Guess | null {
  const f = fits(s);
  if (f.count !== 1) return null;
  const all = stream(f.seeds[0], s.len * 2);
  return { seed: f.seeds[0], rest: all.slice(s.read, s.len), next: all.slice(s.len) };
}

/** The start time a seed stands for, or null when nothing is known about the start. */
export const seedTime = (s: State, seed: number): number | null =>
  s.knows === "nothing" ? null : windowStart(s) + ((seed - (windowStart(s) % M) + M) % M);

/** Bits an attacker who holds these characters still has to guess of the next token. */
export const bitsLeft = (s: State): number => (s.gen === "os" ? s.len * 4 : Math.log2(Math.max(1, fits(s).count)));

const clear = (s: State): State => ({ ...s, read: 0, sent: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "gen": return clear({ ...s, gen: a.value, osHex: a.osHex });
    case "knows": return clear({ ...s, knows: a.value });
    case "len": return clear({ ...s, len: a.value });
    case "read": return s.read >= s.len || s.sent ? s : { ...s, read: s.read + CHUNK };
    case "send": {
      if (s.sent) return s;
      const g = guess(s);
      const e: Entry = { gen: s.gen, knows: s.knows, len: s.len, read: s.read, left: fits(s).count, guessed: g !== null, right: g !== null && g.next === theirs(s) };
      return { ...s, sent: true, log: [...s.log, e] };
    }
    case "restart": return clear({ ...s, startMs: a.startMs, osHex: a.osHex });
    case "reset": return init();
  }
}

export const goals = (s: State) => ({
  blind: s.log.some((e) => e.right && e.knows === "nothing"),
  minute: s.log.some((e) => e.right && e.knows === "minute" && e.read === CHUNK),
  long: s.log.some((e) => e.right && e.len === 64),
  os: s.log.some((e) => e.gen === "os" && !e.right && e.read > 0),
});
