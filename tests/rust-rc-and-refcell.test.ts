import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, init, leaked, step, type Action, type State } from "../src/playgrounds/rust-rc-and-refcell/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const S1 = "session 1";

test("rust-rc-and-refcell: Rc back pointers leave the count at 2 and leak, as the prediction says", () => {
  const s0 = init();
  assert.equal(s0.heap[S1].strong, 3, "the table and two subscriptions");
  const s = play(s0, { type: "guess", guess: "2" }, { type: "disconnect", id: S1 });
  assert.equal(String(s.heap[S1].strong), ANSWER);
  assert.equal(s.heap[S1].alive, true);
  assert.equal(leaked(s).length, 1);
  assert.ok(s.revealed && s.done.includes("leak"));
  assert.deepEqual(play(s, { type: "disconnect", id: S1 }), s, "it cannot be closed twice");
});

test("rust-rc-and-refcell: Weak back pointers free the session and its subscriptions", () => {
  const s = play(init(), { type: "back", back: "weak" });
  const id = s.sessions[0].id;
  assert.deepEqual([s.heap[id].strong, s.heap[id].weak], [1, 2]);
  const d = play(s, { type: "disconnect", id });
  assert.ok(Object.values(d.heap).every((n) => !n.alive && n.strong === 0));
  assert.equal(d.heap[id].weak, 0);
  assert.equal(leaked(d).length, 0);
  assert.ok(d.done.includes("freed"));
});

test("rust-rc-and-refcell: without a subscription there is no cycle, so Rc is freed too", () => {
  const s = play(init(), { type: "connect" }, { type: "disconnect", id: "session 2" });
  assert.equal(s.heap["session 2"].alive, false);
  assert.ok(s.done.includes("norc"));
  assert.ok(!s.done.includes("freed"));
});

test("rust-rc-and-refcell: a slow client panics when the borrow is held through the loop", () => {
  const s = play(init(), { type: "publish", id: S1, slow: true });
  assert.equal(s.down, true);
  assert.deepEqual(s.trace.map((t) => t.flag), ["writing", "writing", "panic"]);
  assert.deepEqual(s.tally.held, { slow: 1, panics: 1 });
  assert.deepEqual(play(s, { type: "connect" }), s, "a crashed worker takes no clients");
  assert.equal(play(s, { type: "restart" }).down, false);
});

test("rust-rc-and-refcell: a client that keeps up never shows the bug", () => {
  const s = play(init(), { type: "publish", id: S1, slow: false });
  assert.equal(s.down, false);
  assert.ok(s.trace.every((t) => t.flag !== "panic"));
  assert.equal(s.sessions[0].subs.length, 2);
});

test("rust-rc-and-refcell: ending the borrow first survives the slow client and unsubscribes it", () => {
  let s = play(init(), { type: "scope", scope: "short" });
  const id = s.sessions[0].id;
  s = play(s, { type: "publish", id, slow: true });
  assert.equal(s.down, false);
  assert.equal(s.sessions[0].subs.length, 0);
  assert.equal(s.heap[id].strong, 1, "the removed subscriptions gave back their Rcs");
  assert.ok(s.done.includes("survive"));
  assert.deepEqual(s.tally.short, { slow: 1, panics: 0 });
  assert.equal(play(s, { type: "disconnect", id }).heap[id].alive, false, "no subscriptions, no cycle");
});

test("rust-rc-and-refcell: tallies survive a code change, reset clears them", () => {
  const s = play(init(), { type: "disconnect", id: S1 }, { type: "back", back: "weak" }, { type: "disconnect", id: "session 2" });
  assert.deepEqual(s.tally.rc, { closed: 1, leaked: 1 });
  assert.deepEqual(s.tally.weak, { closed: 1, leaked: 0 });
  assert.deepEqual(play(s, { type: "reset" }), init());
});
