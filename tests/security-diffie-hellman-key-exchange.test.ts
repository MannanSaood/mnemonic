import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GROUPS, goals, init, modPow, step, tonight,
  type Action, type State,
} from "../src/playgrounds/security-diffie-hellman-key-exchange/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const last = (s: State) => s.nights[s.nights.length - 1];
const both: Action = { type: "swap", patch: { up: true, down: true } };
const none: Action = { type: "swap", patch: { up: false, down: false } };

test("dh: modPow, and g generates the whole group for each size", () => {
  assert.equal(modPow(2, 10, 467), 1024 % 467);
  for (const { p, g } of GROUPS) {
    assert.equal(modPow(g, p - 1, p), 1);
    let m = p - 1;
    for (let d = 2; d * d <= m; d++) if (m % d === 0) { assert.notEqual(modPow(g, (p - 1) / d, p), 1); while (m % d === 0) m /= d; }
    if (m > 1) assert.notEqual(modPow(g, (p - 1) / m, p), 1);
  }
});

test("dh: untouched messages give both sides one key, for every size and many nights", () => {
  for (const { digits } of GROUPS) {
    let s = run(init(), { type: "set", patch: { digits, fresh: true } });
    for (let i = 0; i < 20; i++) {
      s = step(s, { type: "run" });
      const n = last(s);
      assert.equal(n.agentKey, n.vaultKey);
      assert.equal(n.withAgent, null);
      assert.equal(n.outcome, "stored");
      assert.deepEqual(n.read, []);
    }
  }
});

test("dh: swapping both numbers gives the relay a key with each side, and nobody notices (the predict answer)", () => {
  const s = run(init(), both, { type: "run" });
  const n = last(s);
  assert.equal(n.agentKey, n.withAgent);
  assert.equal(n.vaultKey, n.withVault);
  assert.notEqual(n.agentKey, n.vaultKey);
  assert.equal(n.outcome, "stored");
  assert.deepEqual(n.read, ["middle"]);
});

test("dh: swapping one number breaks the backup, and only the vault's number lets the relay read it", () => {
  const up = last(run(init(), { type: "swap", patch: { up: true } }, { type: "run" }));
  assert.equal(up.outcome, "broken");
  assert.deepEqual(up.read, []);
  assert.notEqual(up.agentKey, up.withVault);
  const down = last(run(init(), { type: "swap", patch: { down: true } }, { type: "run" }));
  assert.equal(down.outcome, "broken");
  assert.deepEqual(down.read, ["middle"]);
});

test("dh: with a signature, any swap is refused and an untouched exchange still works", () => {
  const signed = run(init(), { type: "set", patch: { signed: true } });
  for (const patch of [{ up: true }, { down: true }, { up: true, down: true }]) {
    const n = last(run(signed, { type: "swap", patch }, { type: "run" }));
    assert.equal(n.outcome, "refused");
    assert.equal(n.agentKey, null);
    assert.deepEqual(n.read, []);
  }
  assert.equal(last(step(signed, { type: "run" })).outcome, "stored");
});

test("dh: the search opens a 3-digit night, and a million tries do not open a 10-digit one", () => {
  const small = run(init(), { type: "run" }, { type: "search", count: 1000 });
  const n = last(small);
  assert.equal(small.search!.found, n.a);
  assert.equal(modPow(n.B, small.search!.found!, n.group.p), n.agentKey);
  assert.deepEqual(n.read, ["search"]);
  assert.equal(small.tries, n.a);
  assert.equal(step(small, { type: "search", count: 1000 }), small);
  for (let nights = 1; nights <= 5; nights++) {
    let s = run(init(), { type: "set", patch: { digits: 10 } });
    for (let i = 0; i < nights; i++) s = step(s, { type: "run" });
    s = step(s, { type: "search", count: 1_000_000 });
    assert.equal(s.search!.found, null);
    assert.equal(s.tries, 1_000_000);
  }
});

test("dh: a search continues where it stopped", () => {
  const s = run(init(), { type: "set", patch: { digits: 7 } }, { type: "run" });
  const parts = run(s, ...Array.from({ length: 1001 }, (): Action => ({ type: "search", count: 1000 })));
  assert.equal(parts.search!.found, last(s).a);
});

test("dh: a stolen disk opens every recorded night of a fixed pair and none of the fresh ones", () => {
  const three: Action[] = [{ type: "run" }, { type: "run" }, { type: "run" }];
  const fixed = run(init(), ...three, { type: "steal" });
  assert.deepEqual(fixed.thefts, [{ nights: 3, opened: 3, fresh: false }]);
  // The stolen number really does rebuild each night's key.
  for (const n of fixed.nights) assert.equal(modPow(n.A, fixed.nights[0].b, n.group.p), n.agentKey);
  const fresh = run(init(), { type: "set", patch: { fresh: true } }, ...three, { type: "steal" });
  assert.deepEqual(fresh.thefts, [{ nights: 3, opened: 0, fresh: true }]);
  assert.notEqual(fresh.nights[0].b, fresh.nights[1].b);
});

test("dh: turning fresh pairs on does not save the nights before it", () => {
  const s = run(init(), { type: "run" }, { type: "run" }, { type: "set", patch: { fresh: true } }, { type: "run" }, { type: "steal" });
  assert.equal(s.thefts[0].opened, 2);
  assert.equal(step(init(), { type: "steal" }).thefts.length, 0);
});

test("dh: the guided scenarios complete every goal", () => {
  let s = run(init(), { type: "run" }, { type: "search", count: 1000 }, both, { type: "run" }, { type: "set", patch: { signed: true } }, { type: "run" });
  assert.deepEqual(goals(s), { listen: true, search: true, middle: true, refused: true, fresh: false });
  s = run(init(), { type: "set", patch: { signed: true, fresh: true } }, none, { type: "run" }, { type: "run" }, { type: "run" }, { type: "steal" });
  assert.equal(goals(s).fresh, true);
  assert.equal(tonight(s).night, 4);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
