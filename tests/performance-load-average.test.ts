import { test } from "node:test";
import assert from "node:assert/strict";
import { hostView, init, look, met, revealed, step, stuck, trend, type Action, type State } from "../src/playgrounds/performance-load-average/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, eps = 0.1) => assert.ok(Math.abs(a - b) <= eps, `${a} is not close to ${b}`);

test("load: the same load of 30, one host busy and one idle", () => {
  const s = init(), a = hostView("a", s.hosts.a), b = hostView("b", s.hosts.b);
  assert.equal(a.count, 30);
  assert.equal(b.count, 30);
  assert.deepEqual([a.busy, a.queued, a.psiCpu, a.psiIo], [1, 22, 1, 0]);
  assert.deepEqual([b.busy, b.queued, b.psiCpu, b.psiIo], [0, 0, 0, 1]);
});

test("load: more CPUs help host A and do nothing for host B", () => {
  let s = run(init(), { type: "open", id: "a" }, { type: "open", id: "b" });
  assert.ok(revealed(s));
  s = run(s, { type: "cpus", id: "a" }, { type: "cpus", id: "b" });
  assert.equal(hostView("a", s.hosts.a).queued, 14);
  s = run(s, { type: "cpus", id: "a" }, { type: "cpus", id: "b" }, { type: "cpus", id: "b" });
  const a = hostView("a", s.hosts.a), b = hostView("b", s.hosts.b);
  assert.equal(s.hosts.b.cpus, 32);
  assert.deepEqual([a.count, a.queued, a.psiCpu], [30, 0, 0]);
  assert.deepEqual([b.count, stuck(b), b.busy], [30, 30, 0]);
  assert.equal(stuck(hostView("b", step(s, { type: "disk", id: "b" }).hosts.b)), 0);
});

test("load: pressure follows the kernel's formula, waiting tasks over min(tasks, CPUs)", () => {
  near(look({ cpu: 257, disk: 0 }, 256).psiCpu, 1 / 256, 1e-9);
  assert.equal(look({ cpu: 0, disk: 1 }, 8).psiIo, 1);
  assert.equal(look({ cpu: 7, disk: 1 }, 8).psiIo, 1 / 8);
});

test("load: after one minute the 1-minute number has covered 63% of a jump", () => {
  const s = run(init(), { type: "mix", patch: { disk: 30 } }, { type: "advance", seconds: 60 });
  near(s.lab.load[0], 19);
  near(s.lab.load[1], 5.5);
  near(s.lab.load[2], 1.9);
  assert.equal(trend(s.lab.load), "rising");
  assert.ok(s.lab.psiIo > 0.99);
});

test("load: the three misleading loads can be made", () => {
  let s = run(init(), { type: "mix", patch: { disk: 30 } }, { type: "advance", seconds: 10 });
  assert.deepEqual(s.goals, ["late"]);
  near(s.lab.load[0], 4.6);
  assert.ok(s.lab.psiIo > 0.6);
  s = run(s, { type: "advance", seconds: 600 });
  assert.ok(s.goals.includes("idle"));
  s = run(s, { type: "mix", patch: { disk: 0 } }, { type: "advance", seconds: 60 });
  assert.equal(s.goals.length, 3);
  assert.equal(trend(s.lab.load), "falling");
  assert.deepEqual(met(init().lab), []);
});

test("load: guesses lock after the reveal, closed hosts ignore actions, reset clears", () => {
  const s = run(init(), { type: "guess", value: "full" }, { type: "cpus", id: "a" }, { type: "open", id: "b" }, { type: "guess", value: "unknown" });
  assert.equal(s.guess, "full");
  assert.equal(s.hosts.a.cpus, 8);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
