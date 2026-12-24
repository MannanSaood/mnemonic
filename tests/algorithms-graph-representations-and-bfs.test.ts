import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LINKS, SERVICES, START, TRUE, bytes, done, hopsOf, init, missed, shouldPage, step, storage, summary, waiting, wrongOnes,
  type Action, type State,
} from "../src/playgrounds/algorithms-graph-representations-and-bfs/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("bfs: the graph is well formed and everything is reachable", () => {
  const ids = SERVICES.map((s) => s.id);
  assert.equal(new Set(ids).size, 12);
  assert.equal(LINKS.length, 13);
  for (const l of LINKS) assert.ok(ids.includes(l.to));
  assert.ok(Object.values(TRUE).every(Number.isFinite));
  assert.equal(shouldPage(), 8);
});

test("bfs: oldest first writes the smallest hop count everywhere, in rising order", () => {
  const s = step(init(), { type: "finish", rule: "oldest" });
  assert.ok(done(s));
  for (const f of s.found) assert.equal(f.hops, TRUE[f.id], f.id);
  s.found.forEach((f, i) => assert.ok(i === 0 || f.hops >= s.found[i - 1].hops));
  assert.equal(s.skipped, 0);
  assert.match(summary(s), /all 8 owners/);
});

test("bfs: newest first reaches everything, with three wrong counts and two missed owners", () => {
  const s = step(init(), { type: "finish", rule: "newest" });
  assert.equal(s.found.length, 12);
  assert.deepEqual([hopsOf(s, "admin"), hopsOf(s, "reports"), hopsOf(s, "dashboards")], [4, 5, 6]);
  assert.deepEqual(wrongOnes(s).map((f) => f.id), ["admin", "reports", "dashboards"]);
  assert.deepEqual(missed(s).map((f) => f.id), ["admin", "reports"]);
  assert.match(summary(s), /3 services have the wrong hop count.*6 of 8 owners and misses admin and reports/);
});

test("bfs: any order within a level is still right, by hand", () => {
  let s = init();
  while (!done(s)) {
    const w = waiting(s), low = Math.min(...w.map((x) => x.hops));
    s = step(s, { type: "expand", id: w.filter((x) => x.hops === low).at(-1)!.id });
  }
  assert.equal(wrongOnes(s).length, 0);
  assert.equal(s.skipped, 0);
});

test("bfs: going deep once can be lucky, and the summary says so", () => {
  const s = run(init(), { type: "expand", id: START }, { type: "expand", id: "invoices" }, { type: "expand", id: "email" }, { type: "finish", rule: "oldest" });
  assert.equal(s.skipped, 1);
  assert.equal(wrongOnes(s).length, 0);
  assert.match(summary(s), /once, and every hop count came out right anyway/);
});

test("bfs: a late short way is reported and does not change the count", () => {
  const s = run(init(), ...["ledger", "payments", "checkout", "web-api", "payouts"].map((id): Action => ({ type: "expand", id })));
  assert.equal(hopsOf(s, "admin"), 4);
  assert.match(s.note, /admin already says 4, although this way is only 2 hops/);
});

test("bfs: storage for the three graphs", () => {
  assert.deepEqual([storage("large").list, storage("large").matrix], [96_000, 16_000_000]);
  assert.equal(bytes(storage("large").matrix), "16 MB");
  assert.ok(storage("mesh").matrix < storage("mesh").list);
  assert.ok(storage("here").matrix === 144 && storage("here").list === 100);
});

test("bfs: guards, prediction lock, restart and reset", () => {
  assert.equal(step(init(), { type: "expand", id: "admin" }).expanded.length, 0);
  let s = run(init(), { type: "predict", value: "new" }, { type: "finish", rule: "oldest" }, { type: "predict", value: "old" });
  assert.equal(s.prediction, "new");
  assert.equal(step(s, { type: "next", rule: "oldest" }), s);
  s = step(s, { type: "restart" });
  assert.ok(s.revealed && s.expanded.length === 0);
  assert.equal(summary(s), "");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
