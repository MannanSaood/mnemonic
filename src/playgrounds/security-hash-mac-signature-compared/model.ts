// Hash, MAC or signature: who could have made a statement that passes the check?
//
// After this, the reader can answer: merchants want to check our payout statements themselves,
// and we give them the key that checks. What else did we give them? (With a shared key, the power
// to make statements that pass, because checking means making the seal again and comparing. With
// a key pair, nothing: the public key checks and cannot seal. With a bare hash, everybody has it.)
//
// SHA-256 and HMAC here are real. The signature is RSA over a hash with a 61-bit modulus and no
// padding, so that it fits on the screen. It has the right shape and no strength at all.
// Every forger really computes a seal from the keys it holds, and the checkers really check it.
// Pure state + step, tested in tests/security-hash-mac-signature-compared.test.ts.

import { hex, sha256 } from "../security-hash-functions/model.ts";

export type Tool = "hash" | "mac" | "sig";
export type Party = "relay" | "auditor" | "merchant" | "accounting" | "payouts";
export const TOOLS: Tool[] = ["hash", "mac", "sig"];
/** Everybody who handles a statement. The payout service makes the honest ones. */
export const PARTIES: Party[] = ["relay", "merchant", "auditor", "accounting", "payouts"];
export type Holds = "nothing" | "shared" | "public" | "private";

const SHARED = "k-7f1c9e52b0d84a36";
const P = 2147483647n, Q = 1000000007n, E = 65537n;
export const MODULUS = P * Q;

function inverse(a: bigint, m: bigint): bigint {
  let [r0, r1, s0, s1] = [m, a % m, 0n, 1n];
  while (r1) { const q = r0 / r1; [r0, r1, s0, s1] = [r1, r0 - q * r1, s1, s0 - q * s1]; }
  return ((s0 % m) + m) % m;
}
const D = inverse(E, (P - 1n) * (Q - 1n));
function modPow(b: bigint, e: bigint, m: bigint): bigint {
  let r = 1n;
  for (b %= m; e > 0n; e >>= 1n, b = (b * b) % m) if (e & 1n) r = (r * b) % m;
  return r;
}

const raw = (h: string) => h.replace(/../g, (x) => String.fromCharCode(parseInt(x, 16)));
/** HMAC-SHA256 (RFC 2104) for text input and a key of at most 64 characters. */
export function hmac(key: string, text: string): string {
  const pad = (byte: number) => Array.from({ length: 64 }, (_, i) => String.fromCharCode((key.charCodeAt(i) || 0) ^ byte)).join("");
  return hex(sha256(pad(0x5c) + raw(hex(sha256(pad(0x36) + text)))));
}
const toNumber = (text: string) => BigInt("0x" + hex(sha256(text)).slice(0, 15)) % MODULUS;
const sign = (text: string, d: bigint) => modPow(toNumber(text), d, MODULUS).toString(16).padStart(16, "0");
const verify = (text: string, seal: string) => modPow(BigInt("0x" + seal), E, MODULUS) === toNumber(text);

export const HONEST = 1200;
export const statement = (paid: number) => `merchant=4410 date=2026-03-31 paid=${paid}.00`;

/** The seal that the payout service puts on a statement. */
export function honestSeal(tool: Tool, text: string): string {
  return tool === "hash" ? hex(sha256(text)) : tool === "mac" ? hmac(SHARED, text) : sign(text, D);
}
/** Anybody who is given what this tool needs for checking runs this. */
export function check(tool: Tool, text: string, seal: string): boolean {
  return tool === "sig" ? verify(text, seal) : honestSeal(tool, text) === seal;
}

/** Who may check: accounting always, the others when the reader says so. */
export interface Checkers { merchant: boolean; auditor: boolean }
export const checks = (p: Party, c: Checkers) => p === "accounting" || (p === "merchant" && c.merchant) || (p === "auditor" && c.auditor);

export function holds(p: Party, tool: Tool, c: Checkers): Holds {
  if (tool === "hash") return "nothing";
  if (p === "payouts") return tool === "mac" ? "shared" : "private";
  if (!checks(p, c)) return "nothing";
  return tool === "mac" ? "shared" : "public";
}

/** The best seal a party can make for a text with what it holds. A wrong key is all it can try otherwise. */
export function bestSeal(p: Party, tool: Tool, c: Checkers, text: string): string {
  if (tool === "hash") return hex(sha256(text));
  const h = holds(p, tool, c);
  if (tool === "mac") return hmac(h === "shared" ? SHARED : `guess-by-${p}`, text);
  // With the public key only, the one exponent at hand is E.
  return sign(text, h === "private" ? D : E);
}

export interface Try { id: number; tool: Tool; by: Party; held: Holds; checkers: Checkers; paid: number; seal: string; ok: boolean }
export interface State { tool: Tool; checkers: Checkers; paid: number; tries: Try[] }
export type Action =
  | { type: "tool"; tool: Tool }
  | { type: "checker"; who: keyof Checkers }
  | { type: "paid"; paid: number }
  | { type: "forge"; by: Party }
  | { type: "reset" };

export const init = (): State => ({ tool: "hash", checkers: { merchant: false, auditor: false }, paid: 9200, tries: [] });
export const cleanAmount = (n: number) => (Number.isFinite(n) ? Math.min(999_999, Math.max(1, Math.round(n))) : 1);

export function attempt(s: State, by: Party): Omit<Try, "id"> {
  const text = statement(s.paid), seal = bestSeal(by, s.tool, s.checkers, text);
  return { tool: s.tool, by, held: holds(by, s.tool, s.checkers), checkers: s.checkers, paid: s.paid, seal, ok: check(s.tool, text, seal) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "tool": return { ...s, tool: a.tool };
    case "checker": return { ...s, checkers: { ...s.checkers, [a.who]: !s.checkers[a.who] } };
    case "paid": return { ...s, paid: cleanAmount(a.paid) };
    case "forge": return { ...s, tries: [...s.tries, { id: s.tries.length + 1, ...attempt(s, a.by) }] };
    case "reset": return init();
  }
}

/** The last result for this party in exactly the present setup. */
export const known = (s: State, p: Party) =>
  s.tries.findLast((t) => t.by === p && t.tool === s.tool && t.checkers.merchant === s.checkers.merchant && t.checkers.auditor === s.checkers.auditor);

/** Everybody who could have made a statement that passes, in the present setup. */
export const suspects = (s: State) => PARTIES.filter((p) => attempt(s, p).ok);

export function goals(s: State) {
  const any = (f: (t: Try) => boolean) => s.tries.some(f);
  return {
    hash: any((t) => t.tool === "hash" && t.by === "relay" && t.ok),
    stopped: any((t) => t.tool === "mac" && t.by === "relay" && !t.ok),
    merchant: any((t) => t.tool === "mac" && t.by === "merchant" && t.ok),
    alone: (["relay", "merchant", "auditor", "accounting"] as Party[]).every((p) =>
      any((t) => t.tool === "sig" && t.by === p && !t.ok && t.checkers.merchant && t.checkers.auditor)),
  };
}
