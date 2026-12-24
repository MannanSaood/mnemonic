// Hash playground: a deploy agent downloads a release from a mirror and checks its SHA-256.
//
// After this, the reader can answer: when does a matching checksum prove the file is the one I
// meant to install? (The hash makes any change visible, but anyone can recompute it. So the
// check is only as good as the place the expected hash came from. And comparing a shortened
// hash lets an attacker search for a different file that matches, far sooner if they may
// prepare both files.)
//
// The reader picks where the expected hash comes from and how much of it is compared, writes the
// tampered release, then plays the mirror: damage a bit, swap the file, swap file and checksum,
// or search for a match. The SHA-256 here is real and the searches really run.
// Plain state + a pure step function.

/* ---------------- SHA-256 (FIPS 180-4), synchronous ---------------- */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const KI = new Int32Array(K.buffer);
// Signed words keep the engine on 32-bit integers, which matters when a search runs 300,000 hashes.
const W = new Int32Array(64);

/** The digest as eight 32-bit words. Input is ASCII text. */
export function sha256(text: string): Uint32Array {
  const len = text.length;
  const blocks = ((len + 8) >> 6) + 1;
  const h = new Int32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  for (let block = 0; block < blocks; block++) {
    const o = block * 64;
    for (let i = 0; i < 16; i++) W[i] = 0;
    for (let i = 0; i < 64; i++) {
      const p = o + i;
      const byte = p < len ? text.charCodeAt(p) & 0xff : p === len ? 0x80 : 0;
      W[i >> 2] |= byte << (24 - 8 * (i & 3));
    }
    if (block === blocks - 1) W[15] = len * 8;
    for (let i = 16; i < 64; i++) {
      const x = W[i - 15], y = W[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      W[i] = (((W[i - 16] + s0) | 0) + ((W[i - 7] + s1) | 0)) | 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], j = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (((((j + S1) | 0) + ((e & f) ^ (~e & g))) | 0) + ((KI[i] + W[i]) | 0)) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      j = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += j;
  }
  return new Uint32Array(h.buffer);
}

export const hex = (d: Uint32Array) => Array.from(d, (w) => w.toString(16).padStart(8, "0")).join("");

/** Which of the 256 digest bits differ. */
export function diffBits(a: Uint32Array, b: Uint32Array): boolean[] {
  return Array.from({ length: 256 }, (_, i) => (((a[i >> 5] ^ b[i >> 5]) >>> (31 - (i & 31))) & 1) === 1);
}
export const countDiff = (a: Uint32Array, b: Uint32Array) => diffBits(a, b).filter(Boolean).length;

/* ---------------- the release ---------------- */

export type Bits = 16 | 24 | 32 | 256;
export const BITS: Bits[] = [16, 24, 32, 256];
export type Source = "mirror" | "pinned";
export type Move = "honest" | "corrupt" | "swap" | "swap-both" | "twin" | "pair";

export const HONEST = "billing 2.4.1\npay_to=acct_4410\n";
export const DEFAULT_ACCOUNT = "acct_9966";
export const cleanAccount = (s: string) => s.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 12);
export const tampered = (account: string) => `billing 2.4.1\npay_to=${account || "acct_9966"}\n`;
/** One flipped bit: the character 4 (0x34) arrives as 5 (0x35). */
export const CORRUPT = HONEST.replace("4410", "5410");

/** The part of the digest that is compared, as hex. */
export const tag = (d: Uint32Array, bits: Bits) => hex(d).slice(0, bits / 4);

/** How many hashes the attacker may compute in one search. */
export const BUDGET = 300_000;

export interface Search { found: boolean; tries: number; good: string; bad: string }
const cache = new Map<string, Search>();
const memo = (key: string, f: () => Search) => {
  let r = cache.get(key);
  if (!r) cache.set(key, (r = f()));
  return r;
};
const short = (d: Uint32Array, bits: Bits) => d[0] >>> (32 - Math.min(bits, 32));

/** Second preimage: the honest file is fixed; look for a bad file with the same shortened hash. */
export function findTwin(account: string, bits: Bits): Search {
  const bad = tampered(account);
  if (bits === 256) return { found: false, tries: 0, good: HONEST, bad }; // hopeless, so not run
  return memo(`twin|${account}|${bits}`, () => {
    const want = short(sha256(HONEST), bits);
    for (let i = 1; i <= BUDGET; i++) {
      const f = `${bad}build=${i}\n`;
      if (short(sha256(f), bits) === want) return { found: true, tries: i, good: HONEST, bad: f };
    }
    return { found: false, tries: BUDGET, good: HONEST, bad };
  });
}

/** Collision: the attacker prepares both files, so any good one may match any bad one. */
export function findPair(account: string, bits: Bits): Search {
  const bad = tampered(account);
  if (bits === 256) return { found: false, tries: 0, good: HONEST, bad }; // hopeless, so not run
  return memo(`pair|${account}|${bits}`, () => {
    const goods = new Map<number, number>();
    const bads = new Map<number, number>();
    const g = (i: number) => `${HONEST}build=${i}\n`;
    const b = (i: number) => `${bad}build=${i}\n`;
    for (let i = 1; i <= BUDGET / 2; i++) {
      const tg = short(sha256(g(i)), bits);
      const hitB = bads.get(tg);
      if (hitB !== undefined) return { found: true, tries: 2 * i - 1, good: g(i), bad: b(hitB) };
      goods.set(tg, i);
      const tb = short(sha256(b(i)), bits);
      const hitG = goods.get(tb);
      if (hitG !== undefined) return { found: true, tries: 2 * i, good: g(hitG), bad: b(i) };
      bads.set(tb, i);
    }
    return { found: false, tries: BUDGET, good: HONEST, bad };
  });
}

/** Expected work, as a power of two: about 2^n for a twin, about 2^(n/2) for a pair. */
export const workExponent = (move: "twin" | "pair", bits: Bits) => (move === "twin" ? bits : bits / 2);

/* ---------------- one delivery ---------------- */

export interface Run {
  n: number;
  move: Move;
  source: Source;
  bits: Bits;
  /** The file that was reviewed and published. */
  published: string;
  /** The file the agent received. */
  file: string;
  expected: string;
  got: string;
  installed: boolean;
  /** The received file is not the published one. */
  altered: boolean;
  /** Full-digest bits that differ between published and received. */
  changed: number;
  search: Search | null;
  why: string;
}

export interface Settings { source: Source; bits: Bits; account: string }

export function deliver(s: Settings, move: Move, n = 1): Run {
  const { source, bits, account } = s;
  let published = HONEST;
  let file = HONEST;
  let search: Search | null = null;
  if (move === "corrupt") file = CORRUPT;
  if (move === "swap" || move === "swap-both") file = tampered(account);
  if (move === "twin") { search = findTwin(account, bits); file = search.bad; }
  if (move === "pair") { search = findPair(account, bits); published = search.good; file = search.bad; }

  // The mirror's checksum file says whatever the mirror's owner wrote in it.
  const vouched = source === "mirror" && move === "swap-both" ? file : published;
  const expected = tag(sha256(vouched), bits);
  const got = tag(sha256(file), bits);
  const installed = expected === got;
  const altered = file !== published;
  const changed = countDiff(sha256(published), sha256(file));

  let why: string;
  if (!altered) why = "the received file is the published one, so the hashes match";
  else if (!installed) {
    why = move === "swap-both" ? "the attacker rewrote the checksum on the mirror, and the agent never reads that one"
      : search ? `${search.tries ? `no match in ${search.tries.toLocaleString("en-US")} hashes` : "no match, and no hope of one"}; a search like this needs about 2^${workExponent(move as "twin" | "pair", bits)}`
      : "the file changed, so its hash changed";
  } else if (move === "swap-both" && source === "mirror") why = "the attacker recomputed the hash, so file and checksum agree with each other";
  else why = `two different files share the ${bits / 4} characters you compare`;
  return { n, move, source, bits, published, file, expected, got, installed, altered, changed, search, why };
}

/* ---------------- state ---------------- */

export interface State extends Settings { runs: Run[] }
export type Action =
  | { type: "source"; value: Source }
  | { type: "bits"; value: Bits }
  | { type: "account"; value: string }
  | { type: "run"; move: Move }
  | { type: "reset" };

export const init = (): State => ({ source: "mirror", bits: 256, account: DEFAULT_ACCOUNT, runs: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "source": return { ...s, source: a.value };
    case "bits": return { ...s, bits: a.value };
    case "account": return { ...s, account: cleanAccount(a.value) };
    case "run": return { ...s, runs: [...s.runs, deliver(s, a.move, s.runs.length + 1)] };
    case "reset": return init();
  }
}

/** An altered file got installed. */
export const fooled = (r: Run) => r.installed && r.altered;

export function goals(s: State) {
  return {
    rewrite: s.runs.some((r) => r.move === "swap-both" && r.source === "mirror" && fooled(r)),
    pinned: s.runs.some((r) => r.move === "swap-both" && r.source === "pinned" && !r.installed),
    pair: s.runs.some((r) => r.move === "pair" && r.source === "pinned" && r.bits >= 24 && fooled(r)),
    full: s.runs.some((r) => r.move === "pair" && r.source === "pinned" && r.bits === 256 && !r.installed),
  };
}
