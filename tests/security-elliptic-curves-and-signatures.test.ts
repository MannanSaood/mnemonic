import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BACKDROP, G, KEY, N, PUBLIC, add, crack, init, lastSearch, manifest, onCurve, repeatable, signWith, solved, step, times, verify,
  type Action, type State,
} from "../src/playgrounds/security-elliptic-curves-and-signatures/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const R: Action = { type: "release" }, B: Action = { type: "rebuild" }, S: Action = { type: "search" };

test("curve: points stay on it, N is prime, and N steps of G come back to zero", () => {
  for (const q of BACKDROP) assert.ok(onCurve(q));
  for (let i = 2; i * i <= N; i++) assert.notEqual(N % i, 0);
  assert.equal(times(N, G), null);
  assert.deepEqual(times(N + 1, G), G);
  assert.deepEqual(add(times(20, G), times(13, G)), times(33, G));
  assert.deepEqual(times(260, G), BACKDROP[259]);
});

test("curve: signatures verify, and do not fit another text", () => {
  for (let k = 1; k < 400; k++) {
    const sig = signWith(k * 163, KEY, manifest(k))!;
    assert.ok(verify(sig, manifest(k)));
    assert.equal(verify(sig, manifest(k + 1)), false);
  }
});

test("curve: fresh numbers never repeat here, builds differ, and the search finds nothing", () => {
  const s = run(init(), R, B, R, B, R, R, R, R, R, R, R, R, S);
  assert.equal(s.sigs.length, 12);
  assert.equal(new Set(s.sigs.map((x) => x.r)).size, 12);
  assert.equal(repeatable(s), false);
  assert.equal(lastSearch(s).found, null);
});

test("curve: a fixed number makes builds equal, and two versions give away the key (the predict answer)", () => {
  const one = run(init(), { type: "source", source: "fixed" }, R, B, S);
  assert.equal(repeatable(one), true);
  assert.equal(lastSearch(one).found, null);
  const two = run(one, R, S);
  const f = lastSearch(two).found!;
  assert.equal(f.d, KEY);
  assert.deepEqual(times(f.d, G), PUBLIC);
  const forged = step(two, { type: "forge" }).forged!;
  assert.equal(forged.ok, true);
  assert.ok(verify(forged, forged.text));
});

test("curve: the search works for every pair of versions", () => {
  const s = run(init(), { type: "source", source: "fixed" }, ...Array<Action>(12).fill(R));
  for (const a of s.sigs) for (const b of s.sigs) if (a.id < b.id) assert.equal(crack([a, b])!.d, KEY);
});

test("curve: a derived number repeats for one version and differs between versions", () => {
  const s = run(init(), { type: "source", source: "derived" }, R, B, R, B, R, R, R, R, R, S);
  assert.equal(repeatable(s), true);
  assert.equal(new Set(s.sigs.map((x) => x.r)).size, 7);
  assert.equal(lastSearch(s).found, null);
  assert.equal(solved(s), true);
});

test("curve: no forging without the key, and reset starts over", () => {
  const s = run(init(), R, S);
  assert.equal(step(s, { type: "forge" }), s);
  assert.equal(step(init(), B).sigs.length, 0);
  assert.equal(solved(s), false);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
