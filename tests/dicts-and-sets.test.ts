import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DUMMY, EMPTY, JOBS, distinctJobs, hashOf, heldFor, init, liveEntries, lookup, newDict, probePath, resize, sawStaleLookup, stale, step, takeaway, usableFor,
  type Action, type State,
} from "../src/playgrounds/dicts-and-sets/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const full = () => run(init(), { type: "arriveAll" });

test("dicts-and-sets: the probe follows CPython's recurrence with perturb", () => {
  // i = h & mask; perturb >>= 5; i = (5i + perturb + 1) & mask
  assert.deepEqual(probePath(403, 8, 4), [3, 4, 5, 2]);
  // with perturb already 0 the recurrence is 5i+1 mod 8: 0 → 1 → 6 → 7 → 4 → 5 → 2 → 3, as in the dictobject.c comment
  assert.deepEqual(probePath(0, 8, 8), [0, 1, 6, 7, 4, 5, 2, 3]);
  // a 5i+1 walk visits every slot of a power-of-two table
  assert.equal(new Set(probePath(0, 16, 16)).size, 16);
});

test("dicts-and-sets: an 8-slot table holds 5 entries; the sixth insert resizes to 16 and keeps order", () => {
  assert.equal(usableFor(8), 5);
  assert.equal(usableFor(16), 10);
  const five = run(init(), ...[0, 1, 2, 3, 4].map((job) => ({ type: "arrive", job }) as Action));
  const u5 = five.worlds.unsafe;
  assert.equal(u5.dict.size, 8);
  assert.equal(u5.dict.usable, 0);
  assert.deepEqual(u5.dict.indices, [3, 4, 1, 0, EMPTY, EMPTY, 2, EMPTY], "collisions on slots 2 and 3 push keys along their probe paths");
  const six = step(five, { type: "arrive", job: 5 });
  const u = six.worlds.unsafe;
  assert.deepEqual(u.trace?.resized, { from: 8, to: 16 });
  assert.equal(u.dict.size, 16);
  assert.deepEqual(liveEntries(u.dict).map(({ e }) => u.objs[e.obj!].job), [0, 1, 2, 3, 4, 5], "entries stay in insertion order");
  assert.equal(u.dict.indices.filter((x) => x >= 0).length, 6);
});

test("dicts-and-sets: resize rebuilds the indices from stored hashes and compacts deleted entries", () => {
  let d = newDict();
  d = { ...d, entries: [{ obj: 1, hash: 403, msg: 1 }, { obj: null, hash: 618, msg: 2 }, { obj: 3, hash: 211, msg: 3 }], used: 2, usable: 2 };
  const r = resize(d);
  assert.equal(r.size, 8, "3 * 2 live entries = 6 → minimum size 8");
  assert.equal(r.entries.length, 2);
  assert.equal(r.indices[403 & 7], 0);
  assert.equal(r.usable, 5 - 2);
});

test("dicts-and-sets: a duplicate message is dropped while keys are unchanged", () => {
  const s = step(full(), { type: "arrive", job: 0 });
  for (const w of Object.values(s.worlds)) {
    assert.equal(w.stats.dropped, 1);
    assert.equal(w.stats.duplicates, 0);
    assert.equal(liveEntries(w.dict).length, 6);
  }
});

test("dicts-and-sets: mutating an unsafe_hash key makes `in` say False for the stored object", () => {
  const s = run(full(), { type: "retry", job: 0 }, { type: "contains", job: 0 });
  const u = s.worlds.unsafe;
  const held = heldFor(u, 0)!;
  assert.equal(u.dict.entries[held.ix].hash, JOBS[0].base, "the entry keeps the hash from insertion");
  assert.equal(hashOf("unsafe", held.obj), JOBS[0].base + 37, "the object hashes differently now");
  assert.equal(u.trace?.found, null);
  assert.equal(u.trace?.probes.at(-1)?.verdict, "empty", "the probe stops at an EMPTY slot");
  assert.ok(!u.trace!.probes.some((p) => p.ix === held.ix), "it never reaches the key's slot");
  assert.deepEqual(stale(u), [held.ix]);
  assert.ok(sawStaleLookup(s));
  // the frozen design finds it
  assert.equal(s.worlds.frozen.trace?.found, 0);
  assert.equal(s.worlds.frozen.stats.misses, 0);
});

test("dicts-and-sets: a fresh equal message finds the old slot but == fails, so the job is queued twice", () => {
  const s = run(full(), { type: "retry", job: 0 }, { type: "arrive", job: 0 });
  const u = s.worlds.unsafe;
  assert.ok(u.trace!.probes.some((p) => p.verdict === "neq"), "same stored hash, but == compares attempts 1 with 0");
  assert.equal(u.stats.duplicates, 1);
  assert.equal(liveEntries(u.dict).length, 7);
  assert.equal(distinctJobs(u), 6);
  const f = s.worlds.frozen;
  assert.equal(f.stats.duplicates, 0);
  assert.equal(f.stats.dropped, 1);
});

test("dicts-and-sets: del raises KeyError and the entry stays; the frozen key deletes and leaves DUMMY", () => {
  const s = run(full(), { type: "retry", job: 0 }, { type: "done", job: 0 });
  const u = s.worlds.unsafe;
  assert.equal(u.stats.keyErrors, 1);
  assert.equal(liveEntries(u.dict).length, 6);
  const f = s.worlds.frozen;
  assert.equal(f.stats.finished, 1);
  assert.equal(liveEntries(f.dict).length, 5);
  assert.equal(f.dict.indices.filter((x) => x === DUMMY).length, 1);
  // a key further along a probe path is still found past the DUMMY
  const k = heldFor(f, 2)!;
  assert.notEqual(lookup(f, k.obj).found, null);
});

test("dicts-and-sets: the takeaway uses the reader's numbers", () => {
  assert.equal(takeaway(full()), null);
  const s = run(full(), { type: "retry", job: 0 }, { type: "contains", job: 0 }, { type: "arrive", job: 0 }, { type: "done", job: 0 });
  const t = takeaway(s)!;
  assert.match(t, /your 1 retry left 1 key unfindable/);
  assert.match(t, /1 job ran twice and 1 del raised KeyError/);
  assert.match(t, /len\(pending\) is 7 for 6 distinct jobs/);
  assert.match(t, /with 0 failures/);
});

test("dicts-and-sets: reset clears everything", () => {
  const s = run(full(), { type: "retry", job: 0 }, { type: "reset" });
  assert.deepEqual(s, init());
});
