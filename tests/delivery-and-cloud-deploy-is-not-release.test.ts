import { test } from "node:test";
import assert from "node:assert/strict";
import { FLAG, both, fnv1a, init, on, programs, step, type Action, type State } from "../src/playgrounds/delivery-and-cloud-deploy-is-not-release/model.ts";

const play = (...a: Action[]): State => a.reduce(step, init());

test("the hash is FNV-1a, as in the lesson's code", () => {
  assert.equal(fnv1a(""), 0x811c9dc5);
  assert.equal(fnv1a("a"), 0xe40c292c);
  assert.equal(fnv1a("foobar"), 0xbf9cf968);
});

test("dice move customers between versions, a hash never does", () => {
  const d = play({ type: "share", value: 25 }, { type: "request" });
  assert.ok(d.flipped > 0 && d.seen.flip);
  const h = play({ type: "method", value: "flag" }, { type: "share", value: 25 }, { type: "request" });
  assert.equal(h.flipped, 0);
});

test("raising the share keeps everybody who has it", () => {
  for (const m of ["user", "flag"] as const) {
    const a = on(m, FLAG, 5, 0), b = on(m, FLAG, 25, 0);
    assert.ok(a.every((x, i) => !x || b[i]));
    assert.ok(a.filter(Boolean).length >= 1 && b.filter(Boolean).length > 12 && b.filter(Boolean).length < 40);
  }
  assert.equal(on("flag", FLAG, 100, 0).filter(Boolean).length, 100);
});

test("a hash of the customer alone always picks the same people for every feature", () => {
  assert.equal(both("user", 0), on("user", FLAG, 5, 0).filter(Boolean).length);
  assert.ok(both("flag", 0) < both("user", 0));
});

test("5 failed orders with the flag, 340 for everybody with a rollback", () => {
  assert.equal(play({ type: "watch" }, { type: "off" }).failed, 5);
  const s = play({ type: "share", value: 100 }, { type: "watch" }, { type: "rollback" });
  assert.equal(s.failed, 340);
  assert.equal(s.minutes, 17);
});

test("flags double the programs, and removing one halves them", () => {
  let s = init();
  for (let i = 0; i < 4; i++) s = step(s, { type: "addFlag" });
  assert.equal(programs(s.flags.length), 32);
  s = step(s, { type: "removeFlag", name: "new-checkout" });
  assert.equal(programs(s.flags.length), 16);
});
