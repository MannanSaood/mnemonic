// Curve signatures: the reader signs releases, then looks for the signing key as an outsider.
//
// After this, the reader can answer: every ECDSA signature uses up a secret number of its own.
// Why does using one number for two releases give away the signing key? (One signature is one
// equation with two unknowns, the key and the number. A second signature with the same number is
// a second equation with the same two unknowns, and that can be solved.) And: how can signatures
// be repeatable without that? (Derive the number from the key and the message.)
//
// The arithmetic is real ECDSA on a real curve, y^2 = x^3 - 3x + 157 over the prime 65519. It has
// 65629 points, a prime number of them. Real curves have about 2^256.
// Pure state + step, tested in tests/security-elliptic-curves-and-signatures.test.ts.

import { sha256 } from "../security-hash-functions/model.ts";

export const P = 65519, A = -3, B = 157, N = 65629;
export type Point = { x: number; y: number } | null; // null is the zero of the addition
export const G: Point = { x: 2, y: 36698 };

export const mod = (x: number, m: number) => ((x % m) + m) % m;
// Every product stays below 2^33, so plain numbers are exact.
export function inv(a: number, m: number): number {
  let [r0, r1, s0, s1] = [m, mod(a, m), 0, 1];
  while (r1) { const q = Math.floor(r0 / r1); [r0, r1, s0, s1] = [r1, r0 - q * r1, s1, s0 - q * s1]; }
  return mod(s0, m);
}
export const onCurve = (q: Point) => !q || mod(q.y * q.y, P) === mod(mod(q.x * q.x, P) * q.x + A * q.x + B, P);

export function add(a: Point, b: Point): Point {
  if (!a) return b;
  if (!b) return a;
  if (a.x === b.x && mod(a.y + b.y, P) === 0) return null;
  const slope = a.x === b.x
    ? mod(mod(3 * mod(a.x * a.x, P) + A, P) * inv(2 * a.y, P), P)
    : mod(mod(b.y - a.y, P) * inv(b.x - a.x, P), P);
  const x = mod(slope * slope - a.x - b.x, P);
  return { x, y: mod(slope * mod(a.x - x, P) - a.y, P) };
}
export function times(k: number, q: Point): Point {
  let r: Point = null;
  for (; k > 0; k = Math.floor(k / 2), q = add(q, q)) if (k % 2) r = add(r, q);
  return r;
}

/** A hash of some text as a number from 1 to N - 1. */
export const toNumber = (text: string) => 1 + (sha256(text)[0] % (N - 1));

/** The secret signing key. Outsiders see only PUBLIC. */
export const KEY = toNumber("release signing key");
export const PUBLIC = times(KEY, G);

export type Source = "fresh" | "fixed" | "derived";
export const manifest = (minor: number) => `gateway 4.${minor}`;

export interface Sig { r: number; s: number }
/** null when this number cannot be used, which real code answers by taking another one. */
export function signWith(k: number, d: number, text: string): (Sig & { at: { x: number; y: number } }) | null {
  const at = times(k, G)!;
  const r = at.x % N, s = mod(inv(k, N) * mod(toNumber(text) + r * d, N), N);
  return r && s ? { r, s, at } : null;
}
export function verify(sig: Sig, text: string): boolean {
  const w = inv(sig.s, N);
  const q = add(times(mod(toNumber(text) * w, N), G), times(mod(sig.r * w, N), PUBLIC));
  return !!q && q.x % N === sig.r;
}

function pick(source: Source, text: string, count: number): number {
  const seed = source === "fresh" ? `system random ${count}` : source === "fixed" ? "the number in the build script" : `${KEY}/${text}`;
  return toNumber(seed);
}

export interface Signed extends Sig { id: number; minor: number; source: Source; at: { x: number; y: number } }
export interface Found { a: Signed; b: Signed; k: number; d: number }

/** What an outsider does: find two signatures with one r over different texts, and solve for k and d. */
export function crack(sigs: Signed[]): Found | null {
  for (const b of sigs) for (const a of sigs) {
    if (a.id >= b.id || a.r !== b.r || a.minor === b.minor) continue;
    const za = toNumber(manifest(a.minor)), zb = toNumber(manifest(b.minor));
    if (a.s === b.s) continue;
    const k = mod(mod(za - zb, N) * inv(a.s - b.s, N), N);
    const d = mod(mod(a.s * k - za, N) * inv(a.r, N), N);
    return { a, b, k, d };
  }
  return null;
}

export interface State {
  source: Source; next: number; sigs: Signed[];
  /** the outsider's searches: how many signatures there were, and whether one had the key */
  searches: { seen: number; found: Found | null }[];
  forged: (Sig & { text: string; ok: boolean }) | null;
}
export type Action =
  | { type: "source"; source: Source }
  | { type: "release" } // sign the next version
  | { type: "rebuild" } // sign the latest version once more
  | { type: "search" }
  | { type: "forge" }
  | { type: "reset" };

export const init = (): State => ({ source: "fresh", next: 1, sigs: [], searches: [], forged: null });

function sign(s: State, minor: number): Signed {
  const text = manifest(minor), id = s.sigs.length + 1;
  const r = signWith(pick(s.source, text, id), KEY, text)!;
  return { id, minor, source: s.source, ...r };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "source": return { ...init(), source: a.source };
    case "release": return s.sigs.length >= 12 ? s : { ...s, sigs: [...s.sigs, sign(s, s.next)], next: s.next + 1 };
    case "rebuild": return !s.sigs.length || s.sigs.length >= 12 ? s : { ...s, sigs: [...s.sigs, sign(s, s.next - 1)] };
    case "search": return s.sigs.length ? { ...s, searches: [...s.searches, { seen: s.sigs.length, found: crack(s.sigs) }] } : s;
    case "forge": {
      const f = s.searches[s.searches.length - 1]?.found;
      if (!f) return s;
      const text = "gateway 9.9 (not yours)", sig = signWith(toNumber("the outsider's own number"), f.d, text)!;
      return { ...s, forged: { r: sig.r, s: sig.s, text, ok: verify(sig, text) } };
    }
    case "reset": return init();
  }
}

/** Do two builds of one version give the same signature? null when none was built twice. */
export function repeatable(s: State): boolean | null {
  const again = s.sigs.filter((b) => s.sigs.some((a) => a.id < b.id && a.minor === b.minor));
  return again.length ? again.every((b) => s.sigs.every((a) => a.minor !== b.minor || (a.r === b.r && a.s === b.s))) : null;
}
export const versions = (s: State) => new Set(s.sigs.map((x) => x.minor)).size;
export const lastSearch = (s: State) => s.searches[s.searches.length - 1];
/** Repeatable, more than one version signed, and a search over all of it found nothing. */
export const solved = (s: State) => {
  const l = lastSearch(s);
  return s.source === "derived" && repeatable(s) === true && versions(s) > 1 && !!l && !l.found && l.seen === s.sigs.length;
};

/** Some points of the curve for the drawing. */
export const BACKDROP: { x: number; y: number }[] = (() => {
  const out: { x: number; y: number }[] = [];
  let q: Point = G;
  for (let i = 0; i < 260; i++) { out.push(q!); q = add(q, G); }
  return out;
})();
