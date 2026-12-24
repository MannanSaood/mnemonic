import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYS, MISSING, init, mayContain, read, step, summary, type Action, type Bits, type State } from "../src/playgrounds/databases-lsm-trees/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const press = (key: number): Action => ({ type: "press", key });
const mode = (m: State["mode"]): Action => ({ type: "mode", mode: m });
const outcomes = (s: State) => s.last!.probes.map((p) => p.outcome);

test("lsm: a terminal that never reported costs a read of every file, and none with filters", () => {
  let s = run(init(), { type: "guess", guess: "all" }, press(MISSING));
  assert.equal(s.files.length, 4);
  assert.equal(s.revealed, true);
  assert.deepEqual(outcomes(s), ["absent", "absent", "absent", "absent"]);
  s = run(s, { type: "bits", bits: 10 });
  assert.deepEqual(outcomes(s), ["filtered", "filtered", "filtered", "filtered"]);
  assert.match(summary(s)!, /16 reports made 4 files.*T6 costs 4 files without filters and 0 files with 10 bits/);
});

test("lsm: small filters give false alarms, and never hide a key", () => {
  const s = init();
  const alarms = (bits: Bits) => s.files.flatMap((f) => KEYS.filter((k) => !f.entries.some((e) => e.key === k) && mayContain(f, k, bits))).length;
  assert.ok(alarms(2) > alarms(10));
  // T9: with 2 bits per key the newest file is read for nothing, with 10 it is skipped
  assert.deepEqual([read(s, 9, 0).filesRead, read(s, 9, 2).filesRead, read(s, 9, 10).filesRead], [3, 2, 1]);
  for (const bits of [2, 10] as Bits[]) for (const f of s.files) for (const e of f.entries) assert.equal(mayContain(f, e.key, bits), true);
});

test("lsm: writing touches memory only, and the fourth terminal makes one new file", () => {
  let s = run(init(), mode("write"), press(6), press(6), press(2), press(3));
  assert.equal(s.files.length, 4);
  assert.equal(s.mem.length, 3);
  const old = s.files;
  s = run(s, press(5));
  assert.equal(s.mem.length, 0);
  assert.equal(s.files.length, 5);
  assert.deepEqual(s.files.slice(1), old);
  assert.deepEqual(s.files[0].entries.map((e) => e.key), [2, 3, 5, 6]);
  assert.equal(s.files[0].entries[3].version, 18);
});

test("lsm: the newest version wins, and older ones stay in their files", () => {
  const s = run(init(), press(4));
  assert.equal(s.last!.entry!.version, 14);
  assert.equal(s.files.flatMap((f) => f.entries).filter((e) => e.key === 4).length, 3);
  assert.deepEqual(outcomes(s), ["found", "later", "later", "later"]);
  assert.equal(run(init(), press(2)).last!.filesRead, 2);
});

test("lsm: a delete is a write, and merging removes the marker with the old versions", () => {
  let s = run(init(), mode("delete"), press(4), mode("read"), press(4));
  assert.equal(s.last!.memory, true);
  assert.equal(s.last!.entry!.dead, true);
  s = run(s, mode("write"), press(6), press(2), press(3), mode("read"), press(4));
  assert.deepEqual(outcomes(s).slice(0, 2), ["deleted", "later"]);
  s = run(s, { type: "merge" }, press(4));
  assert.equal(s.files.length, 1);
  assert.equal(s.last!.entry, null);
  assert.equal(s.last!.filesRead, 1);
  assert.equal(s.files[0].entries.length, 11);
});

test("lsm: merging changes no answer", () => {
  const s = run(init(), { type: "more" }), m = run(s, { type: "merge" });
  assert.equal(s.files.length, 6);
  assert.equal(m.files.length, 1);
  for (const k of KEYS) assert.deepEqual(read(m, k, 0).entry, read(s, k, 0).entry);
  assert.match(run(init(), { type: "merge" }).said, /4 files became 1\. Of 16 entries, 5 were old/);
  assert.equal(run(m, { type: "merge" }), m);
  assert.deepEqual(run(m, { type: "reset" }), init());
});
