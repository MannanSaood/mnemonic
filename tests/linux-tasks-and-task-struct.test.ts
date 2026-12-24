import { test } from "node:test";
import assert from "node:assert/strict";
import { FORK, MAIN, STUCK, group, inD, init, leader, listed, step, type Action, type State } from "../src/playgrounds/linux-tasks-and-task-struct/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("tasks: a thread shares memory, files and the process ID", () => {
  const s = run(init(), { type: "clone" }, { type: "count", tid: 4128 }, { type: "open", tid: 4128 });
  assert.deepEqual(listed(s), [MAIN]);
  assert.equal(group(s, MAIN).length, 2);
  assert.equal(s.mms[leader(s)!.mm], 1, "the main thread sees the write");
  assert.equal(s.files[leader(s)!.files], 4, "and the descriptor");
});

test("tasks: fork-like flags give a separate process with copies", () => {
  const s = run(init(), { type: "count", tid: MAIN }, { type: "flags", flags: FORK }, { type: "clone" }, { type: "count", tid: 4128 });
  assert.deepEqual(listed(s), [MAIN, 4128]);
  assert.equal(s.mms[leader(s)!.mm], 1);
  assert.equal(s.mms[leader(s, 4128)!.mm], 2, "started from a copy, then diverged");
});

test("tasks: the flag rules of clone(2)", () => {
  for (const flags of [["THREAD"], ["VM", "THREAD"], ["SIGHAND"]] as const) {
    const s = run(init(), { type: "flags", flags: [...flags] }, { type: "clone" });
    assert.equal(s.tasks.length, 1);
    assert.match(s.events[0].text, /EINVAL/);
  }
  const ok = run(init(), { type: "flags", flags: ["VM"] }, { type: "clone" });
  assert.deepEqual(listed(ok), [MAIN, 4128]);
  assert.equal(ok.tasks[0].mm, ok.tasks[1].mm, "two processes, one memory");
});

test("tasks: stuck workers are invisible in the main thread's state", () => {
  const s = run(init(), ...STUCK);
  assert.equal(leader(s)!.state, "S");
  assert.equal(inD(s), 4);
  assert.equal(s.hidden, 4);
});

test("tasks: kill -9 waits for D, then finishes when storage answers", () => {
  let s = run(init(), ...STUCK, { type: "kill" });
  assert.equal(leader(s)!.state, "Z");
  assert.equal(group(s, MAIN).filter((t) => t.killPending).length, 4);
  s = run(s, { type: "storage" });
  assert.equal(group(s, MAIN).length, 0);
});

test("tasks: kill -9 on a healthy process spares a forked child", () => {
  const s = run(init(), { type: "clone" }, { type: "flags", flags: FORK }, { type: "clone" }, { type: "kill" });
  assert.deepEqual(listed(s), [4129]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
