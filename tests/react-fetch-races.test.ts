import { test } from "node:test";
import assert from "node:assert/strict";
import { LAPTOP, MOBILE, find, init, outcome, revealed, saved, step, work, wrong, type Action, type State } from "../src/playgrounds/react-fetch-races/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const ask = (id: number, query: string, delay: number): Action[] => [{ type: "query", value: query }, { type: "asked", id, query, delay }];
const three = [...ask(1, "a", 2000), ...ask(2, "an", 1200), ...ask(3, "ann", 400)];

test("react-fetch-races: the slowest reply wins without a guard", () => {
  assert.equal(outcome(MOBILE, "none"), "a");
  assert.equal(outcome(LAPTOP, "none"), "ann");
  assert.equal(outcome(MOBILE, "ignore"), "ann");
  assert.equal(outcome([900, 900, 400], "none"), "an");
  let s = go(init(), ...three, { type: "replied", id: 3, used: true }, { type: "replied", id: 2, used: true });
  assert.ok(!revealed(s));
  s = go(s, { type: "replied", id: 1, used: true });
  assert.ok(wrong(s) && s.shownFor === "a" && revealed(s) && s.wrongRuns === 1);
});

test("react-fetch-races: replies in order hide the bug", () => {
  const s = go(init(), { type: "delays", value: LAPTOP }, ...three, ...[1, 2, 3].map((id): Action => ({ type: "replied", id, used: true })));
  assert.deepEqual(s.done, ["lucky"]);
});

test("react-fetch-races: ignoring is right and saves nothing, cancelling saves work", () => {
  let s = go(init(), { type: "guard", value: "ignore" }, ...three, { type: "replied", id: 3, used: true }, { type: "replied", id: 2, used: false }, { type: "replied", id: 1, used: false });
  assert.deepEqual([s.done, wrong(s), work(s), saved(s)], [["ignore"], false, 3600, 0]);
  s = go(init(), { type: "guard", value: "cancel" }, ...three, { type: "cancelled", id: 1, after: 300 }, { type: "cancelled", id: 2, after: 300 }, { type: "replied", id: 3, used: true });
  assert.deepEqual([s.done, work(s), saved(s)], [["cancel"], 1000, 2600]);
});

test("react-fetch-races: reports of an old run are dropped", () => {
  const s = go(init(), ...three, { type: "clear" }, { type: "replied", id: 1, used: true }, { type: "cancelled", id: 2, after: 1 });
  assert.deepEqual([s.asked, s.shownFor], [[], null]);
  assert.deepEqual(find("ann"), ["Ann Berg", "Anna Costa"]);
});
