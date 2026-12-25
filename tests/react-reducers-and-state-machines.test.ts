import { test } from "node:test";
import assert from "node:assert/strict";
import { EVENTS, GOOD, NAIVE, STATES, broken, check, choices, init, play, step, type Action, type Rules, type State } from "../src/playgrounds/react-reducers-and-state-machines/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("react-reducers-and-state-machines: a late failure undoes a cancellation with the first rules", () => {
  const s = go(init(), { type: "predict", value: "cancelled" }, { type: "add", event: "cancel" }, { type: "add", event: "no" });
  assert.equal(play(s.rules, s.story).at(-1)!.status, "failed");
  assert.deepEqual(broken(play(s.rules, s.story)), ["cancelled"]);
  assert.ok(s.seen && go(s, { type: "predict", value: "failed" }).predict === "cancelled");
});

test("react-reducers-and-state-machines: the lesson's rules keep every promise in every story", () => {
  const good = check(GOOD), naive = check(NAIVE);
  assert.deepEqual([good.bad, good.example], [0, null]);
  assert.ok(good.stories > 150, String(good.stories));
  assert.ok(naive.bad > 100, String(naive.bad));
});

test("react-reducers-and-state-machines: ignoring a late success is not enough, a refund is", () => {
  const ignore: Rules = { ...GOOD, cancelled: { ...GOOD.cancelled, ok: "ignore" } };
  const r = check(ignore);
  assert.equal(r.promise, "money");
  assert.deepEqual(r.example, ["pay", "cancel", "ok"]);
});

test("react-reducers-and-state-machines: ignoring everything does not pass", () => {
  const none = Object.fromEntries(STATES.map((s) => [s, Object.fromEntries(EVENTS.map((e) => [e, "ignore"]))])) as unknown as Rules;
  assert.equal(check(none).promise, "works");
});

test("react-reducers-and-state-machines: a reader can click from the first rules to the good ones", () => {
  let s = go(init(), { type: "check" });
  for (const st of STATES) for (const e of EVENTS) while (s.rules[st][e] !== GOOD[st][e]) {
    assert.ok(choices(e).includes(GOOD[st][e]));
    s = go(s, { type: "rule", status: st, event: e });
  }
  s = go(s, { type: "check" });
  assert.ok(s.report!.bad === 0 && s.first!.bad > 100);
  s = go(s, { type: "load", story: ["pay", "ok", "cancel"] }, { type: "earlier", index: 2 });
  assert.deepEqual(s.story, ["pay", "cancel", "ok"]);
  assert.equal(play(s.rules, s.story).at(-1)!.status, "refund");
});
