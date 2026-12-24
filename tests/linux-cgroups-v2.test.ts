import { test } from "node:test";
import assert from "node:assert/strict";
import { cpus, divide, init, memOf, run, step, type Action, type State } from "../src/playgrounds/linux-cgroups-v2/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);

test("cgroups: a weight changes nothing while every thread has a CPU", () => {
  const r = run(init());
  near(r.leaf.ledger.got, 4);
  near(r.leaf.export.got, 4);
  assert.equal(r.contended, false);
});

test("cgroups: a limit on the parent stops a child that has no limit, with CPUs idle", () => {
  const r = run(play(init(), { type: "set", node: "payments", key: "cpuMax", value: 2 }));
  assert.equal(r.leaf.ledger.by, "payments");
  near(r.leaf.ledger.stopAt, 25);
  near(r.leaf.ledger.got, 1);
  near(r.leaf.export.got, 1);
  near(r.idle, 6);
});

test("cgroups: under contention, weights divide per level, among siblings only", () => {
  const busy = play(init(), { type: "threads", leaf: "index", value: 8 });
  const r = run(busy);
  near(r.leaf.index.got, 4);
  near(r.leaf.ledger.got, 3);
  near(r.leaf.export.got, 1);
  const big = run(play(busy, { type: "set", node: "ledger", key: "weight", value: 1000 }));
  near(big.leaf.index.got, 4);
  assert.ok(big.leaf.ledger.got <= 4);
  const slice = run(play(busy, { type: "set", node: "payments", key: "weight", value: 300 }));
  near(slice.leaf.index.got, 2);
});

test("cgroups: the lower of two limits wins, and freed CPU goes to the others", () => {
  let s = play(init(), { type: "set", node: "ledger", key: "cpuMax", value: 1 }, { type: "set", node: "payments", key: "cpuMax", value: 4 });
  let r = run(s);
  assert.equal(r.leaf.ledger.by, "ledger");
  near(r.leaf.ledger.got, 1);
  near(r.leaf.export.got, 3);
  s = play(init(), { type: "threads", leaf: "index", value: 8 }, { type: "set", node: "payments", key: "cpuMax", value: 1 });
  r = run(s);
  near(r.leaf.ledger.got + r.leaf.export.got, 1);
  near(r.leaf.index.got, 7);
});

test("cgroups: memory is charged upwards and the parent's limit kills inside the parent", () => {
  let s = play(init(), { type: "set", node: "payments", key: "memMax", value: 4 }, { type: "alloc", leaf: "ledger" }, { type: "alloc", leaf: "ledger" });
  assert.equal(memOf(s, "payments"), 4);
  s = step(s, { type: "alloc", leaf: "export" });
  assert.deepEqual(s.kill, { asked: "export", at: "payments", victim: "ledger" });
  assert.equal(s.mem.ledger, 0);
  assert.equal(s.mem.export, 2);
  assert.equal(s.mem.index, 1, "the other slice is not touched");
  let own = play(init(), { type: "set", node: "index", key: "memMax", value: 2 }, { type: "alloc", leaf: "index" }, { type: "alloc", leaf: "index" });
  assert.deepEqual(own.kill, { asked: "index", at: "index", victim: "index" });
  own = play(init(), ...Array(14).fill({ type: "alloc", leaf: "index" }));
  assert.equal(own.kill!.at, "root");
});

test("cgroups: divide hands spare share to those who want it, and labels read well", () => {
  assert.deepEqual(divide(8, [{ want: 1, weight: 100 }, { want: 8, weight: 100 }]), [1, 7]);
  assert.deepEqual(divide(8, [{ want: 0, weight: 100 }]), [0]);
  assert.equal(cpus(1), "1 CPU");
  assert.equal(cpus(1.5), "1.50 CPUs");
  assert.equal(cpus(4), "4 CPUs");
});
