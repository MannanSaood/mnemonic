import { test } from "node:test";
import assert from "node:assert/strict";
import { callsWithRead, fileSays, init, replay, sees, step, type Action, type State } from "../src/playgrounds/linux-mmap-and-shared-memory/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const world = (s: State) => replay(s.moves, s.mode);
const req = (worker: number, page: number): Action => ({ type: "request", worker, page });

test("mmap: with MAP_PRIVATE ten requests pass a limit of five and the file stays at 0", () => {
  const s = run(init(), { type: "predict", value: "10" }, { type: "burst" });
  const w = world(s);
  assert.equal(s.revealed, true);
  assert.equal(w.allowed[0], 10);
  assert.equal(fileSays(w, 0), 0);
  assert.equal(w.copies, 2);
  assert.deepEqual([w.major, w.minor], [1, 3], "one disk read, one mapping of the cached page, two copies");
});

test("mmap: with MAP_SHARED the same requests stop at five, and read() sees the count at once", () => {
  const w = world(run(init(), { type: "burst" }, { type: "mode", value: "shared" }));
  assert.equal(w.allowed[0], 5);
  assert.equal(w.refused, 5);
  assert.equal(fileSays(w, 0), 5);
  assert.equal(w.pages[0].disk, 0, "not on the disk yet");
  assert.equal(sees(w, 1, 0), 5);
  assert.deepEqual([w.copies, w.mmapCalls, callsWithRead(w)], [0, 2, 15]);
});

test("mmap: a restart loses private counts and keeps shared ones", () => {
  const s = run(init(), req(0, 1), req(0, 1), { type: "restart", worker: 0 }, req(0, 1));
  assert.equal(sees(world(s), 0, 1), 1);
  assert.equal(sees(world(step(s, { type: "mode", value: "shared" })), 0, 1), 3);
});

test("mmap: writeback cleans shared pages, and the next write faults once more", () => {
  let s = run(init(), { type: "mode", value: "shared" }, req(0, 0), req(0, 0));
  const before = world(s).minor;
  s = run(s, { type: "writeback" });
  assert.deepEqual([world(s).pages[0].disk, world(s).pages[0].dirty], [2, false]);
  s = run(s, req(0, 0), req(0, 0));
  assert.equal(world(s).minor, before + 1);
  assert.equal(world(s).pages[0].dirty, true);
});

test("mmap: a shorter file kills only the worker that touches the missing page", () => {
  for (const value of ["shared", "private"] as const) {
    let s = run(init(), { type: "mode", value }, req(0, 0), req(0, 2), { type: "truncate" });
    assert.equal(world(s).workers[0].dead, false, "nothing happens until a page is touched");
    s = run(s, req(1, 0), req(0, 2));
    assert.match(world(s).entries[0].text, /SIGBUS/);
    assert.deepEqual(world(s).workers.map((x) => x.dead), [true, false]);
    assert.equal(step(s, req(0, 0)), s);
  }
  assert.deepEqual(step(run(init(), { type: "burst" }), { type: "reset" }), init());
});
