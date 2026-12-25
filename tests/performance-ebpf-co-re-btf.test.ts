import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILT, PID, TGID, init, load, lookup, readU32, revealed, right, step, type Action } from "../src/playgrounds/performance-ebpf-co-re-btf/model.ts";

test("co-re: tgid moves between the kernels", () => {
  assert.deepEqual((["A", "B", "C"] as const).map((k) => lookup(k, "tgid")), [16, 20, 12]);
  assert.equal(BUILT, 16);
});

test("co-re: a fixed offset reads another field and gives no error", () => {
  assert.equal(load("A", "fixed", "none").tgid, TGID);
  const b = load("B", "fixed", "none");
  assert.equal(b.tgid, PID);
  assert.equal(b.field, "pid");
  const c = load("C", "fixed", "none");
  assert.equal(c.field, "comm");
  assert.equal(c.tgid, new DataView(new TextEncoder().encode("node").buffer).getUint32(0, true));
  assert.equal(right("fixed", "none"), 1);
});

test("co-re: names give the right number everywhere", () => {
  for (const k of ["A", "B", "C"] as const) {
    const o = load(k, "core", "none");
    assert.equal(o.tgid, TGID);
    assert.equal(readU32(k, o.at!), TGID);
  }
});

test("co-re: a renamed field stops the load unless the program asks first", () => {
  assert.equal(load("C", "core", "state").tgid, null);
  assert.equal(right("core", "state"), 2);
  assert.equal(right("core", "checked"), 3);
});

test("co-re: playing the scenarios", () => {
  const play = (...a: Action[]) => a.reduce(step, init());
  let s = play({ type: "guess", value: "wrong" });
  assert.ok(!revealed(s));
  s = step(s, { type: "kernel", value: "B" });
  assert.ok(revealed(s));
  assert.equal(step(s, { type: "guess", value: "crash" }).guess, "wrong");
  assert.ok(!revealed(play({ type: "mode", value: "core" }, { type: "kernel", value: "B" })));
});
