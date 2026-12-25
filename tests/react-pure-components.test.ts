import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, ORDER, SPECIMENS, init, inputChanged, isGuilty, newWorld, outputWrong, step, wanted, type Action, type Id, type State } from "../src/playgrounds/react-pure-components/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const render: Action = { type: "render" };
const fees = (s: State) => s.shown!.rows.filter((r) => r.text === "Shipping").length;

test("react-pure-components: the fee grows with each render, and doubles with the second call", () => {
  assert.equal(fees(go(init(), render)), 1);
  assert.equal(fees(go(init(), render, render, render)), 3);
  const s = go(init(), { type: "predict", value: "one" }, { type: "twice" }, render);
  assert.equal(fees(s), 2);
  assert.ok(s.seenTwice && s.calls === 2 && s.renders === 1);
  assert.equal(go(s, { type: "predict", value: "two" }).predict, "one");
});

test("react-pure-components: sorting in place looks right in the invoice and changes the other list", () => {
  for (const twice of [false, true]) {
    const s = go(init(), { type: "choose", id: "sort" }, ...(twice ? [{ type: "twice" } as Action] : []), render, render);
    assert.ok(!outputWrong(s) && inputChanged(s));
  }
});

test("react-pure-components: every repaired component gives the same answer for any number of calls", () => {
  for (const id of IDS) {
    const line = SPECIMENS[id].guilty ?? ("none" as const);
    let s = go(init(), { type: "twice" }, { type: "choose", id }, { type: "pick", line }, { type: "repair" });
    assert.ok(s.solved.includes(id) && isGuilty(id, line));
    for (let i = 0; i < 5; i++) { s = go(s, render); assert.deepEqual(s.shown, wanted(id)); assert.deepEqual(s.world.lines, ORDER); }
  }
});

test("react-pure-components: the wrong line does not unlock the repair, and step does not change its input", () => {
  const s = go(init(), { type: "pick", line: 2 }, { type: "repair" });
  assert.deepEqual([s.solved, s.repaired], [[], []]);
  const before = JSON.stringify(s);
  go(s, render, render);
  assert.equal(JSON.stringify(s), before);
  assert.deepEqual(newWorld().lines, ORDER);
  for (const id of ["counter"] as Id[]) assert.equal(go(init(), { type: "choose", id }, render, render).shown!.title, "Invoice 2");
});
