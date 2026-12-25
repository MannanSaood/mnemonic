import { test } from "node:test";
import assert from "node:assert/strict";
import { CAPACITY, JOBS, act, childBlocked, copied, flow, fresh, init, step, stuck, type Action, type JobId, type State } from "../src/playgrounds/linux-pipes-sockets-and-ipc/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const move = (value: "wait" | "read" | "kill"): Action => ({ type: "move", value });

test("ipc: waiting first hangs as soon as the output is larger than the pipe", () => {
  for (const [size, hangs] of [[2, false], [64, false], [65, true], [300, true]] as const) {
    const r = act(fresh(size), "wait");
    assert.equal(stuck(r), hangs, `${size}`);
    assert.equal(childBlocked(r), hangs);
  }
});

test("ipc: a parent inside wait() cannot read, so nothing moves any more", () => {
  const r = act(fresh(65), "wait");
  assert.deepEqual(act(act(r, "read"), "wait"), r);
  assert.equal(r.inPipe, CAPACITY);
});

test("ipc: a small output waits in the pipe after the child is gone", () => {
  let r = act(fresh(64), "wait");
  assert.deepEqual([r.exited, r.parent, r.inPipe], [true, "ready", 64]);
  r = act(r, "read");
  assert.deepEqual([r.read, r.parent], [64, "done"]);
});

test("ipc: reading first gets everything, whatever the size", () => {
  for (const size of [2, 65, 300]) {
    const r = act(act(fresh(size), "read"), "wait");
    assert.deepEqual([r.read, r.inPipe, r.exited, r.parent], [size, 0, true, "done"]);
  }
});

test("ipc: killing the child ends the hang and loses what it had not written", () => {
  const r = act(act(fresh(300), "wait"), "kill");
  assert.deepEqual([r.parent, r.killed, r.inPipe, stuck(r), childBlocked(r)], ["ready", true, 64, false, false]);
  const done = act(r, "read");
  assert.deepEqual([done.read, done.parent], [64, "done"]);
  assert.deepEqual(act(done, "wait"), done);
  const small = fresh(2);
  assert.deepEqual(act(small, "kill"), small, "it has already exited");
});

test("ipc: a slow reader slows the writer, and the pipe stays at 64 KiB", () => {
  const f = flow(2);
  assert.deepEqual([f.writer, f.waiting, f.pipeKb, f.listMb, f.fullAfterMs], [2, "80%", 64, 80, 8]);
  assert.deepEqual(flow(20), { writer: 10, waiting: "0%", pipeKb: 0, listMb: 0, fullAfterMs: null });
  assert.equal(flow(10).listMb, 0);
});

test("ipc: each job has one best channel, and only copying decides for shared memory", () => {
  const best = (Object.keys(JOBS) as JobId[]).map((j) => JOBS[j].best);
  assert.deepEqual(best, ["pipe", "socket", "shared"]);
  assert.equal(copied("frames", "pipe"), 960);
  assert.equal(copied("frames", "shared"), 0);
  assert.ok(copied("auth", "socket") < 1);
});

test("ipc: guided run and controls", () => {
  let s = play(init(), { type: "predict", value: "never" }, move("wait"), { type: "predict", value: "all" });
  assert.deepEqual([s.hung, s.prediction, s.finished], [true, "never", false]);
  s = play(s, move("kill"), { type: "restart" }, move("read"), move("wait"));
  assert.equal(s.finished, true);
  s = play(s, { type: "size", value: 2 }, { type: "reader", value: 5 }, { type: "pick", job: "auth", value: "pipe" });
  assert.deepEqual([s.run.size, s.reader, s.picks.auth], [2, 5, "pipe"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
