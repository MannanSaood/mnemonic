import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, KEYS, LANES, NEW_HEIGHT, NEW_KEY, average, build, init, lost, path, revealed, step, type Action, type State } from "../src/playgrounds/concurrency-skiplists/model.ts";

const T = "concurrency-skiplists: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test(T + "every key is found with any number of lanes, and no other key", () => {
  for (const l of LANES) {
    const h = build(l);
    assert.ok(KEYS.every((k) => path(h, k).found));
    assert.ok(!path(h, 15).found && !path(h, 1000).found);
  }
});
test(T + "lanes save comparisons", () => {
  assert.deepEqual(LANES.map((l) => path(build(l), 310).looks), [31, 15, 10, 9]);
  assert.equal(average(1), 16.5);
  assert.ok(average(5) < 8);
});
test(T + "from the bottom, every moment of an insert is a correct list", () => {
  for (let n = 1; n <= NEW_HEIGHT; n++) {
    assert.deepEqual(lost("bottom", n), []);
    assert.ok(path(build(5, "bottom", n), NEW_KEY).found);
  }
  assert.equal(ANSWER, "found");
});
test(T + "from the top, old keys get lost for a while", () => {
  assert.deepEqual(lost("top", 1), [170, 180, 190, 200, 210, 220]);
  assert.ok(!path(build(5, "top", 3), NEW_KEY).found);
  assert.deepEqual(lost("top", NEW_HEIGHT), []);
});
test(T + "the guided run", () => {
  const s = play(init(), { type: "guess", guess: "missed" }, { type: "lanes", lanes: 5 }, { type: "link" });
  assert.ok(revealed(s));
  assert.equal(step(s, { type: "guess", guess: "found" }).guess, "missed");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
