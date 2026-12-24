import { test } from "node:test";
import assert from "node:assert/strict";
import { MODELS, canMove, init, judge, op, step, strongest, type Action, type OpId, type State } from "../src/playgrounds/distributed-systems-consistency-models/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);
const set = (id: OpId, value: number): Action[] => [{ type: "select", id }, { type: "value", value }];
const verdicts = (s: State) => MODELS.map((m) => judge(s.ops, m).ok);

test("consistency: the opening history is sequential and not linearizable", () => {
  const s = init();
  assert.deepEqual(verdicts(s), [false, true, true, true]);
  assert.deepEqual([...judge(s.ops, "linearizable").core].sort(), ["aw", "bw", "c1"].sort(), "the stale read and the writes around it");
});

test("consistency: moving the stale read into the write makes the same values linearizable", () => {
  const s = run(init(), { type: "select", id: "c1" }, ...Array(3).fill({ type: "move", by: -1 }) as Action[]);
  assert.equal(op(s, "c1").start, 7, "overlaps the write at 6 to 8");
  assert.equal(strongest(s.ops), "linearizable");
  assert.ok(s.done.includes("fixed"));
});

test("consistency: two readers that disagree on the order pass only if the writes are unrelated", () => {
  const related = run(init(), ...set("d2", 500));
  assert.deepEqual(verdicts(related), [false, false, false, true]);
  assert.equal(judge(related.ops, "causal").client, "D");
  assert.ok(related.done.includes("cause"));
  const unrelated = run(related, ...set("br", 100));
  assert.deepEqual(verdicts(unrelated), [false, false, true, true]);
  assert.ok(unrelated.done.includes("split"));
});

test("consistency: a stronger model never allows what a weaker one rejects, and orders are valid", () => {
  const vals = [100, 500, 50];
  for (const b of [100, 500]) for (const c1 of vals) for (const c2 of vals) for (const d1 of vals) for (const d2 of vals) for (const back of [0, 4]) {
    let s = run(init(), ...set("br", b), ...set("c1", c1), ...set("c2", c2), ...set("d1", d1), ...set("d2", d2), { type: "select", id: "c1" });
    for (let i = 0; i < back; i++) s = step(s, { type: "move", by: -1 });
    const v = verdicts(s);
    for (let i = 1; i < 4; i++) assert.ok(!v[i - 1] || v[i], `${v}`);
    const j = judge(s.ops, "sequential");
    if (j.ok) {
      let now = 100;
      for (const id of j.order) { const o = op(s, id); if (o.kind === "w") now = o.value; else assert.equal(o.value, now); }
      assert.equal(j.order.length, 7);
    } else assert.ok(j.core.length >= 2);
  }
});

test("consistency: operations of one client never overlap or leave the timeline", () => {
  let s = run(init(), { type: "select", id: "c1" });
  for (let i = 0; i < 30; i++) s = step(s, { type: "move", by: 1 });
  assert.equal(op(s, "c1").start, 12);
  assert.equal(canMove(s, 1), false);
});

const req = (site: "east" | "west", kind: "w" | "r"): Action => ({ type: "request", site, kind });

test("cap: with the link up both rules answer everything correctly", () => {
  const { stores } = run(init(), req("east", "w"), req("west", "r"), req("west", "w"), req("east", "r")).cap;
  for (const s of [stores.majority, stores.local]) assert.deepEqual([s.answered, s.refused, s.stale], [4, 0, 0]);
});

test("cap: with the link cut, one rule refuses and the other gives an old value and drops a write", () => {
  const cut = run(init(), { type: "link" }, req("east", "w"), req("west", "r"), req("west", "w"), req("east", "r"));
  const { majority, local } = cut.cap.stores;
  assert.deepEqual([majority.answered, majority.refused, majority.stale], [2, 2, 0]);
  assert.deepEqual([local.answered, local.refused, local.stale], [4, 0, 2]);
  const healed = step(cut, { type: "link" }).cap;
  assert.equal(healed.stores.local.dropped, 1);
  assert.equal(healed.stores.majority.dropped, 0);
  assert.deepEqual(healed.stores.local.east, healed.stores.local.west);
  assert.equal(healed.stores.majority.west.value, 500);
});

test("cap: a write on one side only is not a conflict", () => {
  const s = run(init(), req("east", "w"), { type: "link" }, req("west", "w"), { type: "link" }).cap;
  assert.equal(s.stores.local.dropped, 0);
  assert.equal(s.stores.local.east.value, 50);
});
