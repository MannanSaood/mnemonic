import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_ON, attempt, init, race, step, type Action, type Buf, type Fd, type How, type State } from "../src/playgrounds/operating-systems-kernel-boundary-and-system-calls/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("boundary: asking with a kernel address returns EFAULT, touching it kills", () => {
  const ask = attempt({ how: "write", fd: "sock", buf: "kernel" }, ALL_ON);
  assert.equal(ask.code, "EFAULT");
  assert.equal(ask.alive, true);
  const touch = attempt({ how: "direct", fd: "sock", buf: "kernel" }, ALL_ON);
  assert.equal(touch.code, "SIGSEGV");
  assert.equal(touch.alive, false);
});

test("boundary: with every check on, no request breaks protection or crashes the kernel", () => {
  for (const how of ["direct", "write", "read"] as How[])
    for (const fd of ["sock", "conf", "closed"] as Fd[])
      for (const buf of ["own", "unmapped", "kernel"] as Buf[]) {
        const k = attempt({ how, fd, buf }, ALL_ON).kind;
        assert.ok(k !== "breach" && k !== "crash", `${how} ${fd} ${buf}: ${k}`);
      }
});

test("boundary: each check, switched off, lets one real failure through", () => {
  const off = (id: "fd" | "range" | "copy") => ({ ...ALL_ON, [id]: false });
  assert.equal(attempt({ how: "write", fd: "sock", buf: "kernel" }, off("range")).kind, "breach");
  assert.equal(attempt({ how: "read", fd: "sock", buf: "kernel" }, off("range")).kind, "breach");
  assert.equal(attempt({ how: "write", fd: "conf", buf: "own" }, off("fd")).kind, "breach");
  assert.equal(attempt({ how: "write", fd: "closed", buf: "own" }, off("fd")).kind, "crash");
  assert.equal(attempt({ how: "write", fd: "sock", buf: "unmapped" }, off("copy")).kind, "crash");
});

test("boundary: the descriptor is checked before the address, and a read-only file can be read", () => {
  assert.equal(attempt({ how: "write", fd: "closed", buf: "kernel" }, ALL_ON).code, "EBADF");
  assert.equal(attempt({ how: "write", fd: "conf", buf: "own" }, ALL_ON).code, "EBADF");
  assert.equal(attempt({ how: "read", fd: "conf", buf: "own" }, ALL_ON).kind, "ok");
});

test("boundary: only a swap between check and open leaks the key", () => {
  assert.equal(race("outside", "between").sent, "secret");
  for (const swap of ["before", "after"] as const) assert.notEqual(race("outside", swap).sent, "secret");
  for (const swap of ["before", "between", "after"] as const) assert.notEqual(race("gate", swap).sent, "secret");
});

test("boundary: the prediction is revealed by the asked call only, and reset clears", () => {
  let s = run(init(), { type: "toggle", check: "range" }, { type: "go" });
  assert.equal(s.sawKernelWrite, false);
  assert.equal(s.tally.breach, 1);
  s = run(s, { type: "toggle", check: "range" }, { type: "go" });
  assert.equal(s.sawKernelWrite, true);
  assert.equal(s.tally.refused, 1);
  s = run(s, { type: "swap", swap: "between" }, { type: "swap", swap: "between" });
  assert.equal(s.races.length, 1);
  assert.equal(run(s, { type: "reset" }).tally.refused, 0);
});
