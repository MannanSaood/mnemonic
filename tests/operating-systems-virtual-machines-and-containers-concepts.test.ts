import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, init, isRun, revealed, run, step, verdict, type Action, type State } from "../src/playgrounds/operating-systems-virtual-machines-and-containers-concepts/model.ts";

const T = "operating-systems-virtual-machines-and-containers-concepts: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test(T + "reads in a VM never reach the hypervisor and cost what they cost in a container", () => {
  const vm = run({ mode: "vm", op: "read" });
  assert.equal(String(vm.exits), ANSWER);
  assert.deepEqual(vm.path, ["program", "guest"]);
  assert.equal(vm.us, run({ mode: "box", op: "read" }).us);
});
test(T + "without hardware help 1,000 reads stop 2,000 times", () => {
  const old = run({ mode: "old", op: "read" });
  assert.equal(old.exits, 2000);
  assert.ok(old.us > 5 * run({ mode: "vm", op: "read" }).us);
});
test(T + "a disk write leaves the VM once", () => {
  const d = run({ mode: "vm", op: "disk" });
  assert.equal(d.exits, 1000);
  assert.deepEqual(d.path, ["program", "guest", "hyper", "host"]);
});
test(T + "a kernel bug opens three customers from a container and one from a VM", () => {
  assert.deepEqual(run({ mode: "box", op: "bug" }).open, ["A", "B", "C"]);
  assert.deepEqual(run({ mode: "vm", op: "bug" }).open, ["A"]);
  assert.equal(verdict({ mode: "box", op: "bug" }).good, false);
});
test(T + "the guided run", () => {
  const s = play(init(), { type: "guess", guess: "1000" }, { type: "run" });
  assert.ok(revealed(s) && isRun(s));
  assert.equal(step(s, { type: "guess", guess: "0" }).guess, "1000");
  assert.equal(play(s, { type: "op", op: "bug" }, { type: "run" }, { type: "mode", mode: "box" }, { type: "run" }).tried.length, 3);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
