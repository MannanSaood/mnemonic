import { test } from "node:test";
import assert from "node:assert/strict";
import { DISK, df, du, init, refs, step, type Action, type State } from "../src/playgrounds/linux-vfs-and-file-descriptors/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const w = (fd: number, proc: "service" | "child" = "service"): Action => ({ type: "write", proc, fd });

test("vfs: rm frees nothing while the file is open, the last close does", () => {
  let s = run(init(), { type: "dup", proc: "service", fd: 3 }, { type: "rm" });
  assert.equal(df(s), 12);
  assert.equal(du(s), 4);
  assert.equal(s.held, 8);
  s = run(s, { type: "close", proc: "service", fd: 3 });
  assert.equal(df(s), 12, "the dup still holds it");
  s = run(s, { type: "close", proc: "service", fd: 4 });
  assert.equal(df(s), 4);
  assert.equal(s.freed, true);
  assert.equal(s.closes, 2);
});

test("vfs: a forked child also keeps a deleted file alive", () => {
  let s = run(init(), { type: "fork" }, { type: "rm" }, { type: "close", proc: "service", fd: 3 });
  assert.equal(df(s), 12);
  s = run(s, { type: "exit" });
  assert.equal(df(s), 4);
});

test("vfs: dup and fork share the offset, so writes follow each other", () => {
  const s = run(init(), { type: "dup", proc: "service", fd: 3 }, { type: "fork" }, w(4), w(3, "child"));
  assert.equal(refs(s, 1), 4);
  assert.equal(s.descs[1].offset, 12);
  assert.equal(s.inodes[71].cells.length, 12);
  assert.equal(s.overwritten, 0);
});

test("vfs: a second open starts at 0 and overwrites, unless it appends", () => {
  const bad = run(init(), { type: "open" }, w(4));
  assert.deepEqual(bad.inodes[71].cells, [2, 2, 1, 1, 1, 1, 1, 1]);
  assert.equal(bad.overwritten, 2);
  const ok = run(init(), { type: "append" }, { type: "open" }, w(4));
  assert.deepEqual(ok.inodes[71].cells, [1, 1, 1, 1, 1, 1, 1, 1, 2, 2]);
  assert.equal(ok.overwritten, 0);
});

test("vfs: after rm, writes still go to the old inode until ENOSPC, and open makes a new one", () => {
  let s = run(init(), { type: "rm" }, w(3), w(3), w(3), w(3));
  assert.equal(df(s), DISK);
  s = run(s, w(3));
  assert.match(s.events[0].text, /ENOSPC/);
  s = run(s, { type: "open" });
  assert.equal(s.name, 72);
  s = run(s, { type: "close", proc: "service", fd: 3 });
  assert.equal(df(s), 4);
});

test("vfs: emptying an open file frees space, and a plain offset leaves a hole", () => {
  let s = run(init(), { type: "rm" }, { type: "truncate", proc: "service", fd: 3 });
  assert.equal(df(s), 4);
  s = run(s, w(3));
  assert.equal(s.inodes[71].cells.length, 10);
  assert.equal(df(s), 6);
  assert.deepEqual(step(s, { type: "reset" }), init());
});

test("vfs: rm of a file nobody has open frees it at once", () => {
  const s = run(init(), { type: "close", proc: "service", fd: 3 }, { type: "rm" });
  assert.equal(df(s), 4);
  assert.equal(s.held, null);
});
