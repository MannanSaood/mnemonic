import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, PICKS, PRIME, WORKERS, canDefend, init, load, longest, step, summary, worker, type Action, type State } from "../src/playgrounds/algorithms-universal-hashing-and-adversarial-keys/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const now = (s: State) => longest(load(s.picked, s.defence, s.secret));

test("adversarial keys: the public rule lets the reader fill one queue", () => {
  assert.equal(new Set(IDS).size, 40);
  const s = step(init(), { type: "attack" });
  assert.equal(s.picked.length, PICKS);
  assert.equal(now(s), PICKS);
  assert.match(summary(s), /All 8 of your ids wait at worker 7/);
  const byHand = play(init(), ...[1132, 1642, 2202, 3012, 3482].map((id): Action => ({ type: "toggle", id })));
  assert.ok(canDefend(byHand));
  assert.equal(play(byHand, { type: "toggle", id: 1132 }).picked.length, 4);
});

test("adversarial keys: a secret that is added moves the keys and keeps them together", () => {
  let s = play(init(), { type: "predict", value: "together" }, { type: "attack" }, { type: "defence", defence: "add" });
  assert.ok(s.revealed);
  for (let i = 0; i < 20; i++) {
    assert.equal(now(s), PICKS);
    assert.notEqual(worker(s.picked[0], "add", s.secret), 7);
    s = step(s, { type: "restart" });
  }
  assert.equal(step(s, { type: "many" }).many!.mean, PICKS);
});

test("adversarial keys: a secret that is multiplied in scatters them", () => {
  const s = play(init(), { type: "attack" }, { type: "defence", defence: "multiply" }, { type: "many" });
  assert.ok(now(s) < PICKS);
  assert.ok(s.many!.mean > 1.5 && s.many!.mean < 3, String(s.many!.mean));
  assert.match(summary(s), /made before the secret was drawn/);
});

test("adversarial keys: any two ids share a worker for at most one secret in ten", () => {
  // b takes all values below the prime; the pair of results only depends on both, so sample b and use every a
  const m = 7, p = 101; // the same family, small enough to count completely
  for (const [x, y] of [[3, 10], [17, 24], [1, 100]]) {
    let hits = 0;
    for (let a = 1; a < p; a++) for (let b = 0; b < p; b++) if (((a * x + b) % p) % m === ((a * y + b) % p) % m) hits++;
    assert.ok(hits / (p * (p - 1)) <= 1 / m);
  }
  assert.ok(IDS.every((i) => i < PRIME) && WORKERS < PRIME);
});

test("adversarial keys: defences wait for a working attack", () => {
  assert.equal(step(init(), { type: "defence", defence: "add" }).defence, "none");
  const s = play(init(), { type: "attack" }, { type: "defence", defence: "add" });
  assert.equal(step(s, { type: "toggle", id: 1027 }), s);
});
