import { test } from "node:test";
import assert from "node:assert/strict";
import { CUT, LAB, init, listing, revealed, run, step, verify, type Action, type Setup } from "../src/playgrounds/performance-ebpf-verifier/model.ts";

const port = (bound: 0 | 34 | 42): Setup => ({ prog: "port", bound, nullCheck: false });
const count = (nullCheck: boolean): Setup => ({ prog: "count", bound: 34, nullCheck });
const play = (...a: Action[]) => a.reduce(step, init());

test("ebpf verifier: a 34-byte check is refused although all lab packets work", () => {
  const l = listing(port(34)), v = verify(l);
  assert.ok(!v.ok);
  assert.equal(v.log, "invalid access to packet, off=36 size=2, R2(id=0,off=36,r=34)");
  assert.ok(LAB.every((p) => run(l, p).beyond === 0));
  assert.equal(run(l, CUT).beyond, 4);
});

test("ebpf verifier: 42 bytes prove every path, and the filter does its job", () => {
  const l = listing(port(42)), v = verify(l);
  assert.ok(v.ok);
  assert.equal(v.paths, 4);
  assert.deepEqual(LAB.map((p) => run(l, p).verdict), ["drop", "pass", "drop", "pass"]);
  assert.deepEqual(run(l, CUT), { verdict: "pass", beyond: 0 });
});

test("ebpf verifier: without a check the first read is refused", () => {
  const v = verify(listing(port(0)));
  assert.match(v.log, /off=23 size=1.*r=0/);
});

test("ebpf verifier: a map value needs a null check", () => {
  assert.equal(verify(listing(count(false))).log, "R0 invalid mem access 'map_value_or_null'");
  assert.ok(verify(listing(count(true))).ok);
});

test("ebpf verifier: every jump goes to a line that exists", () => {
  for (const s of [port(0), port(34), port(42), count(true), count(false)]) {
    const l = listing(s);
    for (const { insn } of l) if ("to" in insn) assert.equal(l[insn.to].insn.op, "ret");
  }
});

test("ebpf verifier: playing the scenarios", () => {
  let s = play({ type: "guess", value: "refused" });
  assert.ok(!revealed(s));
  s = step(s, { type: "load" });
  assert.ok(revealed(s));
  assert.ok(verify(listing(s.setup)).visits[s.at].error);
  s = step(s, { type: "bound", value: 42 });
  assert.ok(!s.loaded);
  s = step(s, { type: "load" });
  assert.equal(s.tried.length, 2);
  assert.equal(step(s, { type: "at", value: 999 }).at, s.at);
});
