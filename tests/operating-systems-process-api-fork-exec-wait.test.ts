import { test } from "node:test";
import assert from "node:assert/strict";
import { callsOf, init, step, verdict, type Call, type State } from "../src/playgrounds/operating-systems-process-api-fork-exec-wait/model.ts";

const run = (s: State, ...calls: [number, Call][]) => calls.reduce((q, [who, call]) => step(q, { type: "call", pid: 100 + who, call }), s);
const pipeTask = () => step(init(), { type: "task", task: "pipe" });

test("fork, redirect in the child, exec, wait: the file has the lines and the shell is untouched", () => {
  const s = run(init(), [0, "fork"], [1, "outFile"], [1, "execGrep"], [0, "wait"]);
  assert.equal(verdict(s)?.good, true);
  assert.equal(s.errors?.length, 3);
  assert.equal(s.procs[0].fds[1], "terminal");
  assert.deepEqual(s.terminal, ["$ "]);
  assert.equal(s.solved.file, 4);
});

test("waiting before the child has run works too: the shell wakes when it exits", () => {
  const s = run(init(), [0, "fork"], [0, "wait"], [1, "outFile"], [1, "execGrep"]);
  assert.equal(verdict(s)?.good, true);
});

test("exec before the redirect: the child makes no more calls, and the lines hit the terminal", () => {
  let s = run(init(), [0, "fork"], [1, "execGrep"]);
  assert.deepEqual(callsOf(s, s.procs[1]), []);
  s = run(s, [1, "outFile"], [0, "wait"]);
  assert.match(verdict(s)!.title, /on the terminal/);
  assert.equal(s.errors, null);
});

test("redirecting the shell sends its own prompt into the file", () => {
  const s = run(init(), [0, "outFile"], [0, "fork"], [1, "execGrep"], [0, "wait"]);
  assert.match(verdict(s)!.title, /prompt went into/);
  assert.deepEqual(s.errors, ["ERROR line 1", "ERROR line 2", "ERROR line 3", "$ "]);
  assert.deepEqual(s.terminal, []);
});

test("exec without fork replaces the shell", () => {
  const s = run(init(), [0, "execGrep"]);
  assert.match(verdict(s)!.title, /shell is gone/);
  assert.equal(s.misses, 1);
});

const wired: [number, Call][] = [
  [0, "pipe"], [0, "fork"], [0, "fork"],
  [1, "outPipe"], [1, "closeEnds"], [1, "execGrep"],
  [2, "inPipe"], [2, "closeEnds"], [2, "execWc"],
];

test("the pipeline works when the shell closes its ends, in either order with wc", () => {
  const s = run(pipeTask(), ...wired, [0, "closeEnds"], [0, "wait"]);
  assert.equal(verdict(s)?.good, true);
  assert.deepEqual(s.terminal, ["3", "$ "]);
  assert.equal(s.solved.pipe, 11);
  const early = run(pipeTask(), ...wired.slice(0, 3), [0, "closeEnds"], ...wired.slice(3), [0, "wait"]);
  assert.equal(verdict(early)?.good, true);
});

test("a shell that keeps its write end hangs with wc", () => {
  const s = run(pipeTask(), ...wired, [0, "wait"]);
  assert.match(verdict(s)!.title, /Nothing moves/);
  assert.match(s.procs[2].note, /Shell holds/);
});

test("wc hangs on its own copy of the write end", () => {
  const s = run(pipeTask(), ...wired.filter(([w, c]) => !(w === 2 && c === "closeEnds")), [0, "closeEnds"], [0, "wait"]);
  assert.match(verdict(s)!.title, /waits for itself/);
});

test("a child forked before pipe() has no pipe, and reset clears everything", () => {
  const s = run(pipeTask(), [0, "fork"], [0, "pipe"]);
  assert.deepEqual(callsOf(s, s.procs[1]), ["execGrep", "execWc"]);
  const bad = run(s, [1, "execWc"], [0, "wait"]);
  assert.match(verdict(bad)!.title, /keyboard/);
  assert.deepEqual(step(bad, { type: "reset" }), init());
});
