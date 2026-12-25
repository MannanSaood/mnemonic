import { test } from "node:test";
import assert from "node:assert/strict";
import { CONFLICTS, allAnswered, init, lost, revealed, step, type Action, type State } from "../src/playgrounds/git-solving-conflicts/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const solve = (pick: (id: string) => number): Action[] => CONFLICTS.map((c) => ({ type: "answer", id: c.id, option: pick(c.id) }));

test("conflicts: each has one answer that keeps both wishes, and it is on neither side", () => {
  for (const c of CONFLICTS) {
    const good = c.options.filter((o) => o.keepsOurs && o.keepsTheirs);
    assert.equal(good.length, 1);
    assert.ok(good[0].code !== c.ours && good[0].code !== c.theirs);
    assert.ok(c.ours !== c.base && c.theirs !== c.base);
  }
});

test("conflicts: picking a side loses the other side's wish", () => {
  const s = run(init(), { type: "answer", id: "retry", option: 0 });
  assert.deepEqual(lost(s).map((l) => l.who), ["their"]);
  assert.deepEqual(lost(run(init(), ...solve(() => 2))), []);
  assert.equal(revealed(s), false);
  assert.ok(revealed(run(s, { type: "base" })));
});

test("conflicts: rerere fills in the answers, without it you start again", () => {
  const off = run(init(), ...solve(() => 2), { type: "again" });
  assert.equal(allAnswered(off), false);
  const on = run(init(), { type: "rerere" }, ...solve(() => 2), { type: "again" });
  assert.ok(allAnswered(on));
  assert.equal(on.filled, 3);
  assert.equal(on.typed, 3);
  const wrong = run(init(), { type: "rerere" }, ...solve(() => 0), { type: "again" });
  assert.equal(lost(wrong).length, 3, "a wrong answer is repeated as well");
  assert.deepEqual(run(on, { type: "reset" }), init());
});
