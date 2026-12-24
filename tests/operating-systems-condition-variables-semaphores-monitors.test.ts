import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BAD, ORDERS, VERSIONS, badOrders, fresh, init, move, step, stuck, wakeCalls,
  type Action, type State, type Who,
} from "../src/playgrounds/operating-systems-condition-variables-semaphores-monitors/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const play = (s: State, ...who: Who[]) => who.reduce(move, s);

test("just sleep: the wake lands in the gap and the event is stuck until the next one", () => {
  const s = play(init(), ...BAD);
  assert.equal(stuck(s), true);
  assert.equal(s.waiting, 1);
  assert.deepEqual(s.stuckIn, ["blind"]);
  const t = play(s, "request", "request", "writer", "writer");
  assert.equal(stuck(t), false);
  assert.equal(t.written, 2);
});

test("sleep if unchanged: the kernel refuses, and the event is shipped", () => {
  for (const v of ["compare", "mark"] as const) {
    const s = run(init(), { type: "version", version: v }, { type: "bad" });
    assert.equal(s.writer, "look");
    assert.deepEqual(s.refused, [v]);
    assert.equal(play(s, "writer", "writer").written, 1);
  }
});

test("one of the six orders is bad, and only for the blind sleep", () => {
  assert.equal(ORDERS.length, 6);
  assert.deepEqual(VERSIONS.map(badOrders), [1, 0, 0]);
});

test("no long random schedule gets stuck when the kernel compares", () => {
  let x = 11, blindStuck = 0;
  for (let k = 0; k < 400; k++) {
    const order: Who[] = Array.from({ length: 30 }, () => { x = (x * 48271) % 2147483647; return x % 2 ? "writer" : "request"; });
    for (const v of VERSIONS) {
      let s = fresh(v);
      for (const w of order) {
        s = move(s, w);
        if (v === "blind") blindStuck += stuck(s) ? 1 : 0;
        else assert.equal(stuck(s), false);
      }
      const sent = order.filter((w) => w === "request").length;
      assert.equal(s.written + s.waiting, Math.ceil(sent / 2)); // no event disappears
    }
  }
  assert.ok(blindStuck > 0);
});

test("the mark saves the wake call when nobody sleeps, and still wakes a sleeper", () => {
  const nobody = play(fresh("mark"), "request", "request");
  assert.equal(nobody.calls, 0);
  assert.equal(play(fresh("compare"), "request", "request").calls, 1);
  const asleep = play(fresh("mark"), "writer", "writer", "request", "request");
  assert.equal(asleep.writer, "look");
  assert.equal(asleep.calls, 2);
});

test("wake calls for 1,000 events", () => {
  assert.deepEqual([wakeCalls("compare", "quiet"), wakeCalls("compare", "busy")], [1000, 1000]);
  assert.deepEqual([wakeCalls("mark", "quiet"), wakeCalls("mark", "busy")], [1000, 1]);
});

test("changing the version restarts the threads and keeps what the reader found, reset clears it", () => {
  const s = run(init(), { type: "guess", guess: "kept" }, { type: "bad" }, { type: "version", version: "compare" });
  assert.deepEqual(s.stuckIn, ["blind"]);
  assert.equal(s.steps, 0);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
