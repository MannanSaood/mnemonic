// RSA and padding: the reader is a bidder who can see a rival's sealed bid.
//
// After this, the reader can answer: a price is encrypted with a 2048-bit public key and nothing
// else. What can somebody without the private key do with it? (Find the price, by sealing every
// likely price and comparing. And multiply it, so that the sealed bid opens as exactly 10% less.
// A longer key changes neither. Random padding with a check inside, OAEP, stops both.)
//
// The arithmetic is real, with real key sizes and real OAEP (RFC 8017, SHA-256). The keys were made
// for this page and protect nothing. The "random" bytes come from a simple repeatable generator.
// Pure state + step, tested in tests/security-rsa-and-padding.test.ts.

import { hex, sha256 } from "../security-hash-functions/model.ts";

export type Bits = 2048 | 3072;
export type Padding = "none" | "oaep";
export const PRIMES: Record<Bits, { p: bigint; q: bigint }> = {
  2048: { p: 0xeeaa83046b3ca6ce728880f14e6c20236a78c7b3010ca4b77372eb03938416652d421fb9204b92011d437430ce8a72f6a3ec38e933b9c87c239cc7099f31746b7428e7794c4ad137c6b6b98fa64a98146a1013f0d1d2c627947f1db08def2c3dfcebcecc1e39f252c4534327572d96b42cfa20d80409ccc82ca68d8d85b90c17n, q: 0xe4e6032c7334a1226750134df2794840b274aeff554f1644afb7421efa90dbd3fde8bcf36a7a415cd03588205759d0e1cc335ffd02c5d7e28a4e330dcd262ef5c256e83ffd94bab8d5f1837dbcd76d0c9a2a3b4f639f18897f4a33d9fdc4f44241767af9ff9b681376beacd227615063b058eb8a13e5ecdeae7e123483350519n },
  3072: { p: 0xe807b9cdefcc313f0b6ac0bf268ea29dc0e4767f446347161424855e9b6f6be2c5331abb99c096ba4e0a340c8af88995a293765a2f89b5ed544cc7c620e5ebf8b1a17db8a54a7e038844edb27179168d9a74e48022c2181558f33e87a7fa07c728da182c53d210d07bbae51fef7a0379459f7204c1f6c8290a41f6cd5ce848d4595455c219732df610048f3b52fcd00516123118c41455f37628f9420810c63d1e7a2cba0cda8cc98eb77b2ea0766da2ca2b74943a4e731438098cb4d65a1731n, q: 0xd0c38ab107d5c39907376da075b49034b97b596bc5a5e836aac4c32a6a02bb9e99859dfb8d16467b76619332d3be8362e023c1c7bb2e85ba823ecd999af1d53f1008a75d88fc6aa5d4c67485b84365e79bccd3355a74b2d97ba99256d5acb97420deb3b49fa28c6d5aa76def2d4b4ba345692fd312d7044a86827c123e2f7e9d11b61f42b70224c85e822e0675d3cf0908e86d9f4a9551b719e705ef4175e2dbbf7b118a14de916e31a9f594c3b502499e5393df5a838222ed871f6be2e13bddn },
};
export const E = 65537n;

export function modPow(b: bigint, e: bigint, m: bigint): bigint {
  let r = 1n;
  for (b %= m; e > 0n; e >>= 1n, b = (b * b) % m) if (e & 1n) r = (r * b) % m;
  return r;
}
export function inverse(a: bigint, m: bigint): bigint {
  let [r0, r1, s0, s1] = [m, a % m, 0n, 1n];
  while (r1) { const q = r0 / r1; [r0, r1, s0, s1] = [r1, r0 - q * r1, s1, s0 - q * s1]; }
  return ((s0 % m) + m) % m;
}
export const modulus = (bits: Bits) => PRIMES[bits].p * PRIMES[bits].q;
/** Decrypt with the two primes separately, as libraries do. */
function privateOp(c: bigint, bits: Bits): bigint {
  const { p, q } = PRIMES[bits], d = inverse(E, (p - 1n) * (q - 1n));
  const mp = modPow(c, d % (p - 1n), p), mq = modPow(c, d % (q - 1n), q);
  const h = (((mp - mq) * inverse(q, p)) % p + p) % p;
  return mq + h * q;
}

/* ---- OAEP with SHA-256. Byte strings are text with one character per byte. ---- */
const raw = (h: string) => h.replace(/../g, (x) => String.fromCharCode(parseInt(x, 16)));
const digest = (s: string) => raw(hex(sha256(s)));
const toHex = (s: string) => Array.from(s, (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
const xor = (a: string, b: string) => Array.from(a, (c, i) => String.fromCharCode(c.charCodeAt(0) ^ b.charCodeAt(i))).join("");
function mask(seed: string, len: number): string {
  let out = "";
  for (let i = 0; out.length < len; i++) out += digest(seed + String.fromCharCode(0, 0, i >> 8, i & 255));
  return out.slice(0, len);
}
const LABEL = digest("");
export function pad(text: string, seed: string, size: number): bigint {
  const db = LABEL + "\0".repeat(size - text.length - 66) + "\x01" + text;
  const db2 = xor(db, mask(seed, db.length));
  return BigInt("0x" + toHex(xor(seed, mask(db2, 32)) + db2));
}
export function unpad(m: bigint, size: number): string | null {
  const em = raw(m.toString(16).padStart(size * 2, "0"));
  if (em[0] !== "\0") return null;
  const db2 = em.slice(33), seed = xor(em.slice(1, 33), mask(db2, 32)), db = xor(db2, mask(seed, db2.length));
  const one = db.indexOf("\x01", 32);
  return db.slice(0, 32) === LABEL && one > 0 && !/[^\0]/.test(db.slice(32, one)) ? db.slice(one + 1) : null;
}

/* ---- the tender ---- */
/** Seal a price with the public key. `coins` stands for the random bytes. */
export function seal(price: number, bits: Bits, padding: Padding, coins: string): bigint {
  const m = padding === "none" ? BigInt(price) : pad(String(price), digest(coins), bits / 8);
  return modPow(m, E, modulus(bits));
}
/** The buyer opens a bid. null means that the padding is damaged. */
export function open(c: bigint, bits: Bits, padding: Padding): number | null {
  const m = privateOp(c, bits);
  if (padding === "none") return m <= 9_999_999n ? Number(m) : null;
  const text = unpad(m, bits / 8);
  return text !== null && /^\d{1,7}$/.test(text) ? Number(text) : null;
}

const RIVALS = [312_000, 187_000, 455_000, 268_000, 391_000];
export const LOW = 100_000, HIGH = 500_000, STEP = 1000;
/** Every likely price, sealed and compared with the rival's bid. */
export function guess(target: bigint, bits: Bits, padding: Padding): { tries: number; price: number | null } {
  let tries = 0;
  for (let price = LOW; price <= HIGH; price += STEP) {
    tries++;
    if (seal(price, bits, padding, `guess ${tries}`) === target) return { tries, price };
  }
  return { tries, price: null };
}
export const CUTS = [1, 10, 25] as const;
export type Cut = (typeof CUTS)[number];
/** Multiply the sealed bid by the sealed form of (100 - cut) / 100. Uses the public key only. */
export function undercut(target: bigint, bits: Bits, cut: Cut): bigint {
  const n = modulus(bits), factor = (BigInt(100 - cut) * inverse(100n, n)) % n;
  return (target * modPow(factor, E, n)) % n;
}

export interface Guess { round: number; bits: Bits; padding: Padding; tries: number; price: number | null }
export interface Opened { round: number; bits: Bits; padding: Padding; cut: Cut; rival: number; mine: number | null }
export interface State { bits: Bits; padding: Padding; round: number; guesses: Guess[]; opened: Opened[] }
export type Action =
  | { type: "set"; patch: Partial<Pick<State, "bits" | "padding">> }
  | { type: "guess" }
  | { type: "undercut"; cut: Cut }
  | { type: "next" }
  | { type: "reset" };

export const init = (): State => ({ bits: 2048, padding: "none", round: 1, guesses: [], opened: [] });
const rivalPrice = (s: State) => RIVALS[(s.round - 1) % RIVALS.length];
/** What the portal shows to everybody: the rival's sealed bid. `copy` is a second sealing of the same price. */
export const rivalBid = (s: State, copy = 1) => seal(rivalPrice(s), s.bits, s.padding, `rival ${s.round}/${copy}`);

export function step(s: State, a: Action): State {
  const setup = { round: s.round, bits: s.bits, padding: s.padding };
  switch (a.type) {
    case "set": return { ...s, ...a.patch };
    case "guess": return { ...s, guesses: [...s.guesses, { ...setup, ...guess(rivalBid(s), s.bits, s.padding) }] };
    case "undercut": {
      const c = rivalBid(s);
      return { ...s, opened: [...s.opened, { ...setup, cut: a.cut, rival: open(c, s.bits, s.padding)!, mine: open(undercut(c, s.bits, a.cut), s.bits, s.padding) }] };
    }
    case "next": return { ...s, round: s.round + 1 };
    case "reset": return init();
  }
}

const here = (s: State) => (x: { round: number; bits: Bits; padding: Padding }) => x.round === s.round && x.bits === s.bits && x.padding === s.padding;
export const currentGuess = (s: State) => s.guesses.findLast(here(s));
export const currentOpened = (s: State) => s.opened.findLast(here(s));

export function goals(s: State) {
  return {
    read: s.guesses.some((g) => g.price !== null),
    undercut: s.opened.some((o) => o.mine !== null),
    longer: s.guesses.some((g) => g.bits === 3072 && g.price !== null) && s.opened.some((o) => o.bits === 3072 && o.mine !== null),
    padded: s.guesses.some((g) => g.padding === "oaep") && s.opened.some((o) => o.padding === "oaep"),
  };
}
