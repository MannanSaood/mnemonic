import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, addMoves, backlog, init, revealed, say, step, takeMoves, type Action, type State,
} from "../src/playgrounds/python-sequences/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s);
const rows = (s: State) => s.table.table.map((id) => s.table.lists[id]);
const copy = (s: State) => s.table.copy!.map((id) => s.table.lists[id]);

test("python-sequences: the closed form equals adding up every move", () => {
  for (const add of ["front", "end"] as const) for (const take of ["front", "end"] as const) {
    let f = 0, e = 0;
    for (let i = 0; i < 1000; i++) f += addMoves(i, add);
    for (let i = 1000; i > 0; i--) e += takeMoves(i, take);
    const r = backlog({ add, take, n: 1000 });
    assert.deepEqual([r.filling, r.emptying], [f, e]);
  }
});

test("python-sequences: scenario, pop(0) on 200,000 jobs moves about 20 billion references", () => {
  const s = play(init(), { type: "guess", guess: "once" }, { type: "backlog" });
  assert.equal(s.latest!.emptying, 19_999_900_000);
  assert.equal(say(s.latest!.total), "about 20 billion");
  assert.ok(revealed(s) && s.latest!.oldestFirst);
  assert.equal(play(s, { type: "guess", guess: "square" }).guess, "once", "the guess is final");
});

test("python-sequences: scenario, one end moves nothing and gives the newest job first", () => {
  const s = play(init(), { type: "take-from", end: "end" }, { type: "backlog" });
  assert.equal(s.latest!.total, 0);
  assert.equal(s.latest!.oldestFirst, false);
  assert.ok(met(s, "zero"));
  assert.equal(play(s, { type: "take" }).last!.job, 6);
  const t = play(s, { type: "add-at", end: "front" }, { type: "backlog" });
  assert.ok(met(t, "both") && t.latest!.oldestFirst);
});

test("python-sequences: the small row shows the same moves as the count", () => {
  let s = play(init(), { type: "take" });
  assert.deepEqual([s.last!.job, s.last!.moved, s.jobs], [1, [2, 3, 4, 5, 6], [2, 3, 4, 5, 6]]);
  s = play(s, { type: "add" });
  assert.deepEqual([s.last!.job, s.last!.moved.length, s.moved], [7, 0, 5]);
  for (let i = 0; i < 20; i++) s = play(s, { type: "take" });
  assert.equal(s.jobs.length, 0);
  for (let i = 0; i < 20; i++) s = play(s, { type: "add" });
  assert.equal(s.jobs.length, 10);
});

test("python-sequences: scenario, * 3 repeats one row and a comprehension builds three", () => {
  const s = play(init(), { type: "hit", row: 0, col: 1 });
  assert.deepEqual(rows(s), [[0, 1, 0, 0], [0, 1, 0, 0], [0, 1, 0, 0]]);
  assert.ok(met(s, "rows"));
  const c = play(init(), { type: "build", build: "comprehension" }, { type: "hit", row: 0, col: 1 });
  assert.deepEqual(rows(c), [[0, 1, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  assert.equal(met(c, "rows"), false);
});

test("python-sequences: scenario, table[:] shares its rows and copying each row does not", () => {
  const base = play(init(), { type: "build", build: "comprehension" });
  const s = play(base, { type: "copy", copy: "slice" }, { type: "hit", row: 2, col: 0 });
  assert.equal(copy(s)[2][0], 1);
  assert.ok(s.seen.copyChanged && !met(s, "copy"));
  const d = play(base, { type: "hit", row: 2, col: 0 }, { type: "copy", copy: "rows" }, { type: "hit", row: 2, col: 0 });
  assert.deepEqual([rows(d)[2][0], copy(d)[2][0]], [2, 1]);
  assert.ok(met(d, "copy"));
  assert.deepEqual(play(d, { type: "reset" }), init());
});
