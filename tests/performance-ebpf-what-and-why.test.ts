import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CALLERS, PROCESSES, PROGS, RATES,
  copyOut, countInKernel, crashed, crashes, init, rejected, revealed, step,
  type Action, type State,
} from "../src/playgrounds/performance-ebpf-what-and-why/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("ebpf: at 200 events both designs give the same answer", () => {
  assert.deepEqual(copyOut(200).counts, countInKernel(200).counts);
  assert.equal(copyOut(200).lost, 0);
});

test("ebpf: at 400,000 events the copy loses 37.5% and reports too little", () => {
  const a = copyOut(400_000), b = countInKernel(400_000);
  assert.equal(a.crossed, 250_000);
  assert.equal(a.lost, 150_000);
  assert.equal(b.counts[0].n, 220_000);
  assert.equal(a.counts[0].n, 137_500);
  assert.ok(Math.abs(a.kernelCpu + a.toolCpu - 1.4) < 1e-9);
  assert.ok(b.kernelCpu + b.toolCpu < 0.041);
});

test("ebpf: what crosses does not grow with events when the kernel counts", () => {
  for (const r of RATES) {
    assert.equal(countInKernel(r).crossed, PROCESSES);
    assert.equal(countInKernel(r).lost, 0);
  }
});

test("ebpf: cheap is not free, two million events cost 20% of a core", () => {
  assert.ok(Math.abs(countInKernel(2_000_000).kernelCpu - 0.2) < 1e-9);
});

test("ebpf: the check stops the two dangerous programs and accepts the wrong one", () => {
  const all = (checked: boolean) => run(init(), ...PROGS.map((p): Action => ({ type: "load", id: p.id, checked })));
  assert.equal(rejected(all(true)), 2);
  assert.equal(crashes(all(true)), 0);
  assert.equal(crashes(all(false)), 2);
  assert.ok(PROGS.find((p) => p.id === "wrong")!.passes);
  for (const p of PROGS) assert.equal(p.passes, p.unchecked.ok);
  assert.ok(!crashed(null));
});

test("ebpf: the prediction is revealed by the first lossy run, then locked", () => {
  let s = run(init(), { type: "guess", value: "busy" }, { type: "rate", value: 20_000 });
  assert.ok(!revealed(s));
  s = run(s, { type: "rate", value: 400_000 }, { type: "guess", value: "loses" });
  assert.ok(revealed(s));
  assert.equal(s.guess, "busy");
  assert.equal(run(s, { type: "rate", value: 400_000 }).ran.length, 3);
  assert.deepEqual(step(s, { type: "reset" }), init());
  assert.ok(Math.abs(CALLERS.reduce((a, c) => a + c.share, 0) - 1) < 1e-9);
});
