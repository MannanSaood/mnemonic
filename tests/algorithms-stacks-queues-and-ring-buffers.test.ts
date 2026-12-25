import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_OPS, SIZE, init, replay, step, summary, type Action, type Op, type Policy, type State, type Tell } from "../src/playgrounds/algorithms-stacks-queues-and-ring-buffers/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const write = (times: number): Action => ({ type: "op", op: "write", times });
const send = (times: number): Action => ({ type: "op", op: "send", times });

test("ring buffer: eight writes make a ring of slot numbers look empty", () => {
  const s = run(init(), write(8)), r = replay(s);
  assert.equal(r.read, r.write);
  assert.equal(r.says, 0);
  assert.equal(r.vanished, 8);
  assert.ok(s.revealed);
  assert.match(r.note, /8 unsent lines are gone/);
  assert.match(replay(run(s, send(1))).note, /says it is empty and sends nothing/);
  assert.match(summary(s), /8 lines vanished/);
});

test("ring buffer: the same traffic with one slot free, and with counts", () => {
  const s = run(init(), write(8));
  const spare = replay(run(s, { type: "tell", value: "spare" }));
  assert.deepEqual([spare.says, spare.dropped, spare.vanished], [7, 1, 0]);
  const count = replay(run(s, { type: "tell", value: "count" }));
  assert.deepEqual([count.says, count.dropped, count.vanished], [8, 0, 0]);
  assert.match(count.note, /8 written minus 0 taken out is 8/);
});

test("ring buffer: positions wrap and nothing moves", () => {
  const s = run(init(), write(8 - 2), send(4), write(4)), r = replay(s);
  assert.deepEqual([r.read, r.write, r.says], [4, 2, 6]);
  assert.deepEqual(r.slots, [9, 10, null, null, 5, 6, 7, 8]);
  assert.equal(r.moves, 5 + 4 + 3 + 2);
  assert.equal(r.wasFull, false);
});

test("ring buffer: a full ring gives up the oldest or the newest", () => {
  const s = run(init(), { type: "tell", value: "count" }, write(8), write(4));
  const old = replay(s);
  assert.equal(old.dropped, 4);
  assert.deepEqual([...old.slots].sort((a, b) => a! - b!), [5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(old.moves, 28);
  assert.match(summary(s), /You wrote 12 lines and sent 0.*28 times.*4 lines gave way.*the oldest/);
  const refuse = replay(run(s, { type: "policy", value: "newest" }));
  assert.deepEqual(refuse.slots, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(refuse.moves, 0);
});

test("ring buffer: every written line is accounted for, in every mode, and lines leave in order", () => {
  for (let seed = 0; seed < 600; seed++) {
    const ops: Op[] = Array.from({ length: 30 }, (_, i) => (((seed * 7919 + i * i * 31 + i * seed) >> 2) % 5 < 3 ? "write" : "send"));
    for (const tell of ["slots", "spare", "count"] as Tell[]) for (const policy of ["oldest", "newest"] as Policy[]) {
      const r = replay({ ops, tell, policy });
      assert.equal(r.written, r.sent + r.says + r.dropped + r.vanished);
      assert.ok(r.says <= r.capacity);
      if (tell !== "slots") {
        assert.equal(r.vanished, 0);
        assert.equal(r.slots.filter((x) => x !== null).length, r.says);
        const inOrder = Array.from({ length: r.says }, (_, i) => r.slots[(r.read + i) % SIZE]!);
        assert.deepEqual(inOrder, [...inOrder].sort((a, b) => a - b));
      } else assert.ok(r.says < SIZE);
    }
  }
});

test("ring buffer: the note's sum is always eight when a ring of counts fills up", () => {
  for (const policy of ["oldest", "newest"] as Policy[]) {
    const s = run(init(), { type: "tell", value: "count" }, { type: "policy", value: policy }, write(10), send(3), write(3));
    const m = replay(s).note.match(/(\d+) written minus (\d+) taken out is 8/)!;
    assert.equal(Number(m[1]) - Number(m[2]), 8);
  }
});

test("ring buffer: predictions lock, steps are limited, reset clears", () => {
  let s = run(init(), { type: "predict", value: "zero" }, write(8), { type: "predict", value: "unknown" });
  assert.equal(s.prediction, "zero");
  s = run(s, ...Array.from({ length: 10 }, () => write(8)));
  assert.equal(s.ops.length, MAX_OPS);
  assert.ok(step(s, { type: "again" }).revealed);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
