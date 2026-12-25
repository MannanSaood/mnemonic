import { test } from "node:test";
import assert from "node:assert/strict";
import { count, init, revealed, settled, shown, step, wrong, type Action, type Mode, type State } from "../src/playgrounds/react-optimistic-updates/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const start = (mode: Mode) => go(init(), { type: "mode", value: mode }, { type: "tick", id: "lamp" }, { type: "tick", id: "bulbs" }, { type: "tick", id: "cable" });
const answer = (n: number, ok: boolean): Action => ({ type: "answer", n, ok });

test("react-optimistic-updates: putting the old list back removes the third tick too", () => {
  let s = start("restore");
  assert.equal(count(shown(s)), 3);
  s = go(s, answer(1, true), answer(2, false));
  assert.deepEqual(shown(s), { lamp: true, bulbs: false, cable: false });
  assert.ok(!revealed(s));
  s = go(s, answer(3, true));
  assert.ok(settled(s) && revealed(s));
  assert.deepEqual(wrong(s), ["cable"]);
  assert.deepEqual(wrong(go(s, { type: "reload" })), []);
});

test("react-optimistic-updates: dropping one change keeps the others, in any order", () => {
  let s = go(start("drop"), answer(1, true), answer(2, false), answer(3, true));
  assert.deepEqual([shown(s), wrong(s), s.done], [{ lamp: true, bulbs: false, cable: true }, [], ["kept"]]);
  s = go(start("drop"), answer(3, true), answer(2, false), answer(1, true));
  assert.deepEqual([wrong(s), s.done], [[], ["kept", "order"]]);
});

test("react-optimistic-updates: tick, untick, and the second is refused", () => {
  const s = go(init(), { type: "mode", value: "drop" }, { type: "tick", id: "lamp" }, { type: "tick", id: "lamp" }, answer(1, true), answer(2, false));
  assert.ok(shown(s).lamp && s.done.includes("twice"));
});

test("react-optimistic-updates: waiting shows nothing before the answer", () => {
  let s = start("wait");
  assert.equal(count(shown(s)), 0);
  assert.equal(go(s, { type: "tick", id: "lamp" }).pending.length, 3);
  s = go(s, answer(1, true), answer(2, false), answer(3, true));
  assert.deepEqual([count(shown(s)), wrong(s), s.done], [2, [], []]);
});
