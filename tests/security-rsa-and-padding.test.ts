import { test } from "node:test";
import assert from "node:assert/strict";
import { constants, createPrivateKey, privateDecrypt } from "node:crypto";
import {
  CUTS, E, PRIMES, currentGuess, currentOpened, goals, guess, init, inverse, modulus, open, rivalBid, seal, step, undercut,
  type Action, type Bits, type State,
} from "../src/playgrounds/security-rsa-and-padding/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const b64 = (x: bigint) => { const h = x.toString(16); return Buffer.from(h.length % 2 ? "0" + h : h, "hex").toString("base64url"); };

test("rsa: sizes are what they say, and Node opens our OAEP", () => {
  for (const bits of [2048, 3072] as Bits[]) {
    const { p, q } = PRIMES[bits], n = modulus(bits), d = inverse(E, (p - 1n) * (q - 1n));
    assert.equal(n.toString(2).length, bits);
    const key = createPrivateKey({ format: "jwk", key: { kty: "RSA", n: b64(n), e: b64(E), d: b64(d), p: b64(p), q: b64(q), dp: b64(d % (p - 1n)), dq: b64(d % (q - 1n)), qi: b64(inverse(q, p)) } });
    const c = Buffer.from(seal(312_000, bits, "oaep", "x").toString(16).padStart(bits / 4, "0"), "hex");
    assert.equal(privateDecrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, c).toString(), "312000");
  }
});

test("rsa: the buyer opens what was sealed; padding makes equal prices look different", () => {
  for (const padding of ["none", "oaep"] as const) assert.equal(open(seal(187_000, 2048, padding, "a"), 2048, padding), 187_000);
  assert.equal(seal(5, 2048, "none", "a"), seal(5, 2048, "none", "b"));
  assert.notEqual(seal(5, 2048, "oaep", "a"), seal(5, 2048, "oaep", "b"));
});

test("rsa: without padding every rival is read and undercut, at both key sizes (the predict answer)", () => {
  let s = init();
  for (let round = 1; round <= 5; round++) {
    s = run(s, { type: "set", patch: { bits: round % 2 ? 2048 : 3072 } }, { type: "guess" }, { type: "undercut", cut: CUTS[round % 3] });
    const o = currentOpened(s)!;
    assert.equal(currentGuess(s)!.price, o.rival);
    assert.equal(o.mine, (o.rival * (100 - o.cut)) / 100);
    s = step(s, { type: "next" });
    assert.equal(currentGuess(s), undefined);
  }
});

test("rsa: the number of tries does not depend on the key size", () => {
  const t = ([2048, 3072] as Bits[]).map((bits) => guess(seal(312_000, bits, "none", ""), bits, "none"));
  assert.deepEqual(t[0], { tries: 213, price: 312_000 });
  assert.deepEqual(t[1], t[0]);
});

test("rsa: with OAEP guessing finds nothing and a multiplied bid does not open", () => {
  const s = run(init(), { type: "set", patch: { padding: "oaep" } });
  assert.deepEqual(guess(rivalBid(s), 2048, "oaep"), { tries: 401, price: null });
  for (const cut of CUTS) assert.equal(open(undercut(rivalBid(s), 2048, cut), 2048, "oaep"), null);
});

test("rsa: the guided scenarios complete every goal", () => {
  const s = run(init(), { type: "guess" }, { type: "undercut", cut: 10 },
    { type: "set", patch: { bits: 3072 } }, { type: "guess" }, { type: "undercut", cut: 10 },
    { type: "set", patch: { padding: "oaep" } }, { type: "guess" }, { type: "undercut", cut: 10 });
  assert.deepEqual(goals(s), { read: true, undercut: true, longer: true, padded: true });
  assert.deepEqual(step(s, { type: "reset" }), init());
});
