import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHANGED_DAY, LAST_EMPTY, LAST_WEEK, SLOTS, distinct, edits, encryptBlock, files, init, seen, step, visibleEdits,
  type Action, type State,
} from "../src/playgrounds/security-block-ciphers-and-modes/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const mode = (m: State["mode"]): Action => ({ type: "mode", mode: m });
const day = (cells: number[], d: number) => cells.slice(d * SLOTS, (d + 1) * SLOTS);

test("block-ciphers: the toy cipher gives every block its own output", () => {
  const out = new Set<number>();
  for (let x = 0; x < 65536; x++) out.add(encryptBlock(x));
  assert.equal(out.size, 65536);
});

test("block-ciphers: block by block leaves two values, far enough apart to see, and one day of a single value", () => {
  const cells = seen(init());
  assert.equal(distinct(cells), 2);
  const [a, b] = [...new Set(cells)];
  assert.ok(Math.abs(a - b) / 65535 > 0.3, `${a} ${b}`);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].filter((d) => distinct(day(cells, d)) === 1), [LAST_EMPTY]);
  assert.equal(day(cells, LAST_EMPTY)[0], cells[0], "the same value as at night");
});

test("block-ciphers: counter mode hides one file, even with a nonce that will be repeated", () => {
  for (const m of ["same", "fresh"] as const) {
    const cells = seen(run(init(), mode(m)));
    assert.equal(distinct(cells), 56, m);
  }
});

test("block-ciphers: the same nonce twice shows exactly the records that differ", () => {
  const s = run(init(), mode("same"), { type: "view", view: "compare" });
  const lit = seen(s).flatMap((v, i) => (v ? [i] : []));
  assert.deepEqual(lit, [CHANGED_DAY * SLOTS + 3, CHANGED_DAY * SLOTS + 4]);
  assert.equal(distinct(seen(s)), 2, "zero, and the XOR of the two words");
  const t = run(s, { type: "toggle", index: 40 }, { type: "toggle", index: 41 }, { type: "toggle", index: 40 });
  assert.deepEqual([edits(t), visibleEdits(t)], [3, 3]);
});

test("block-ciphers: a fresh nonce makes all records of both files look different", () => {
  const s = run(init(), mode("fresh"), { type: "view", view: "compare" });
  assert.equal(visibleEdits(s), 56);
  assert.equal(edits(s), 2);
  assert.equal(distinct(seen(s)), 56);
  const { last, now } = files(s);
  assert.equal(distinct([...last, ...now]), 112);
});

test("block-ciphers: the prediction locks with the answer, and reset restores the start", () => {
  const s = run(init(), { type: "predict", value: "nothing" }, { type: "empty", day: 5 }, { type: "predict", value: "day" }, { type: "toggle", index: 0 }, { type: "open" }, { type: "odd", day: 2 });
  assert.equal(s.prediction, "nothing");
  assert.equal(LAST_WEEK[0], false, "last week is never edited");
  assert.deepEqual(run(s, { type: "reset" }), init());
  assert.equal(run(init(), { type: "view", view: "compare" }, mode("ecb")).view, "one");
});
