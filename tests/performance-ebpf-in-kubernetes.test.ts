import { test } from "node:test";
import assert from "node:assert/strict";
import { CONNS, START, found, init, named, resolve, revealed, step, type Setup } from "../src/playgrounds/performance-ebpf-in-kubernetes/model.ts";

const n = (p: Partial<Setup>) => named({ ...START, ...p });

test("ebpf in kubernetes: process numbers miss the short commands, among them the suspect", () => {
  assert.equal(n({}), 4);
  assert.equal(found(START), false);
  assert.equal(n({ delay: 10000 }), 3);
});

test("ebpf in kubernetes: cgroup numbers name all, as long as the pod exists", () => {
  assert.equal(n({ record: "cgroup" }), 6);
  assert.equal(n({ record: "cgroup", delay: 10000 }), 4);
  assert.equal(found({ record: "cgroup", remember: false, delay: 10000 }), false);
});

test("ebpf in kubernetes: a memory closes the gap", () => {
  assert.equal(n({ record: "cgroup", remember: true, delay: 10000 }), 6);
  assert.equal(n({ record: "pid", remember: true, delay: 10000 }), 3); // remembering cgroups does not help a pid
});

test("ebpf in kubernetes: an event of the node itself has no pod", () => {
  assert.equal(resolve(CONNS[4], START).name, "the host");
});

test("ebpf in kubernetes: playing the scenarios", () => {
  let s = step(init(), { type: "guess", value: "short" });
  assert.ok(!revealed(s));
  s = step(s, { type: "look" });
  assert.ok(revealed(s));
  s = step(s, { type: "set", value: { record: "cgroup" } });
  assert.equal(s.tried.length, 2);
});
