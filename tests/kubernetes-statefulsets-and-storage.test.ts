import { test } from "node:test";
import assert from "node:assert/strict";
import { init, step, suffix, verdict, type Action, type State } from "../src/playgrounds/kubernetes-statefulsets-and-storage/model.ts";

const play = (...actions: Action[]): State => actions.reduce(step, init());
const wait = (minutes: number): Action => ({ type: "wait", minutes });

test("a deleted broker returns with its name and disk; the Deployment's copy starts empty", () => {
  const s = play({ type: "delete", i: 1 }, wait(1));
  assert.deepEqual([s.set[1].name, s.set[1].phase, s.set[1].gb], ["broker-1", "running", 40]);
  assert.notEqual(s.dep[1].name, `broker-${suffix(1)}`);
  assert.equal(s.dep[1].gb, 0);
  const later = step(s, wait(4));
  assert.equal(later.dep[1].phase, "running");
  assert.equal(later.totals.copied, 40);
  assert.ok(later.found.sameDisk);
});

test("ten minutes after a node goes silent the StatefulSet has started nothing, whatever the cause", () => {
  for (const truth of ["cut", "off"] as const) {
    const s = play({ type: "lose", truth }, wait(10));
    assert.equal(s.set[1].phase, "terminating");
    assert.equal(s.set[1].node, 2);
    assert.equal(s.totals.missing, 10);
    assert.equal(s.dep[1].node, 4);
    assert.equal(s.dep[1].gb, 30);
    assert.equal(verdict(s), "waiting");
    assert.ok(s.found.waited);
  }
});

test("the Deployment replaces its pod in minute 6 and not before", () => {
  assert.equal(play({ type: "lose", truth: "off" }, wait(5)).dep[1].phase, "unreachable");
  assert.equal(play({ type: "lose", truth: "off" }, wait(6)).dep[1].phase, "starting");
});

test("a force delete while the old broker still runs gives two of them", () => {
  const s = play({ type: "lose", truth: "cut" }, wait(6), { type: "free", how: "force" }, wait(10));
  assert.ok(s.ghost);
  assert.equal(s.set[1].phase, "running");
  assert.equal(s.totals.double, 4);
  assert.equal(verdict(s), "double");
  const healed = play({ type: "lose", truth: "cut" }, wait(6), { type: "free", how: "force" }, wait(10), { type: "back" });
  assert.ok(!healed.ghost);
});

test("the same force delete on a dead node works by luck", () => {
  const s = play({ type: "lose", truth: "off" }, wait(6), { type: "free", how: "force" }, wait(7));
  assert.equal(verdict(s), "lucky");
  assert.equal(s.totals.double, 0);
  assert.ok(!s.found.safe);
});

test("switch the machine off, then taint: back in a minute, once, with its disk", () => {
  const s = play({ type: "lose", truth: "cut" }, wait(1), { type: "powerOff" }, { type: "free", how: "taint" }, wait(1));
  assert.deepEqual([s.set[1].phase, s.set[1].node, s.set[1].gb], ["running", 4, 40]);
  assert.equal(verdict(s), "sure");
  assert.ok(s.found.safe);
});

test("a returning node releases the name", () => {
  const s = play({ type: "lose", truth: "cut" }, wait(8), { type: "back" }, wait(1));
  assert.deepEqual([s.set[1].phase, s.set[1].node], ["running", 2]);
  const early = play({ type: "lose", truth: "cut" }, wait(2), { type: "back" });
  assert.equal(early.set[1].phase, "running");
  assert.equal(early.dep[1].phase, "running");
});

test("ordered start: a stuck broker-1 keeps broker-2 from starting, and not broker-0", () => {
  const s = play({ type: "lose", truth: "off" }, wait(2), { type: "delete", i: 2 }, { type: "delete", i: 0 }, wait(3));
  assert.equal(s.set[2].phase, "queued");
  assert.equal(s.set[0].phase, "running");
  assert.ok(s.found.blocked);
  const t = [{ type: "back" } as Action, wait(3)].reduce(step, s);
  assert.equal(t.set[2].phase, "running");
});

test("no decision before the node is marked, and suffixes differ", () => {
  const s = play({ type: "lose", truth: "cut" }, { type: "free", how: "force" });
  assert.equal(s.incident?.freed, null);
  assert.equal(new Set(Array.from({ length: 20 }, (_, i) => suffix(i))).size, 20);
});
