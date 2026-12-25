import { test } from "node:test";
import assert from "node:assert/strict";
import { chain, frozen, init, run, step, type Action, type State } from "../src/playgrounds/web-platform-browser-event-loop/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test("loop: running code, then microtasks, then the next task", () => {
  const t = run([{ name: "code", tasks: [{ name: "timer" }], micro: [{ name: "promise", micro: [{ name: "promise 2" }] }] }, { name: "click" }]);
  assert.deepEqual(t.order, ["code", "promise", "promise 2", "click", "timer"]);
});

test("loop: a hundred awaits freeze the page as long as one loop", () => {
  assert.equal(frozen("loop", 1000), 1000);
  assert.equal(Math.round(frozen("micro", 1000)), 1000);
  assert.equal(frozen("task", 1000), 10);
  assert.equal(frozen("worker", 1000), 0);
  assert.equal(run([chain("task", 1000)]).gaps.length, 100);
});

test("loop: a press is kept with the way that was running", () => {
  let s = play(init(), { type: "start" }, { type: "click", waited: 700 }, { type: "done", way: "loop", total: 1000, gap: 1010 });
  assert.deepEqual(s.results.loop, { total: 1000, gap: 1010, click: 700 });
  s = play(s, { type: "click", waited: 2 });
  assert.equal(s.results.loop!.click, 700, "later presses do not count");
  const late = play(init(), { type: "start" }, { type: "done", way: "loop", total: 1000, gap: 1000 }, { type: "click", waited: 800 });
  assert.equal(late.results.loop!.click, 800, "a press that was delivered after the end still counts");
});

test("loop: the log reveals the answer when the timer has run", () => {
  let s = play(init(), { type: "predict", value: "promise" }, { type: "log", line: "end of the code" }, { type: "log", line: "promise" });
  assert.equal(s.ran, false);
  s = play(s, { type: "log", line: "timer" }, { type: "predict", value: "timer" });
  assert.equal(s.prediction, "promise");
  assert.equal(s.ran, true);
});

test("loop: nothing can be changed while a job runs, and reset clears all", () => {
  const s = play(init(), { type: "start" }, { type: "way", way: "worker" }, { type: "ms", ms: 400 });
  assert.equal(s.way, "loop");
  assert.equal(s.ms, 1000);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
