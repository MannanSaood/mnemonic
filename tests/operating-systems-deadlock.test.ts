import { test } from "node:test";
import assert from "node:assert/strict";
import { BURSTS, CANCEL_AT, DESIGNS, POOL, connectionsOf, freezesAt, init, removes, simulate, step, type Action, type State } from "../src/playgrounds/operating-systems-deadlock/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);

test("three at once finish and four at once never do", () => {
  assert.deepEqual([simulate("asis", 3).done, simulate("asis", 3).last], [3, 40]);
  const o = simulate("asis", 4);
  assert.deepEqual([o.done, o.stuck, o.last], [0, 4, null]);
  assert.ok(o.reqs.every((r) => r.held === 1 && r.bars.at(-1)!.kind === "wait2"));
});

test("every design freezes exactly from the number it says", () => {
  for (const d of DESIGNS) for (const b of BURSTS) {
    const limit = freezesAt(d);
    assert.equal(simulate(d, b).stuck > 0, limit !== null && b >= limit, `${d} ${b}`);
  }
});

test("a bigger pool only moves the number, and each removed condition ends it", () => {
  assert.equal(freezesAt("five"), POOL + 1);
  assert.equal(removes("five"), null);
  for (const d of DESIGNS) assert.equal(removes(d) === null, freezesAt(d) !== null);
  assert.equal(connectionsOf("own"), connectionsOf("five"));
});

test("what each fix costs with six at once", () => {
  assert.equal(simulate("own", 6).last, 80);
  assert.equal(simulate("both", 6).last, 93);
  const limit = simulate("limit", 6);
  assert.deepEqual([limit.done, limit.errors, limit.last], [2, 4, 136]);
});

test("no more connections are out than exist, at any moment", () => {
  for (const d of DESIGNS) for (const b of BURSTS) {
    const o = simulate(d, b);
    for (let t = 0; t < 140; t++) {
      let held = 0;
      for (const r of o.reqs) {
        const bar = r.bars.find((x) => x.from <= t && t < x.to);
        if (!bar || bar.kind === "wait1") continue;
        held += d === "both" ? 2 : bar.kind === "audit" ? 2 : 1;
      }
      assert.ok(held <= connectionsOf(d), `${d} ${b} at ${t}: ${held}`);
    }
  }
});

test("cancelling one request frees the other three", () => {
  const s = run(init(), { type: "burst", burst: 4 }, { type: "cancel", id: 1 });
  assert.deepEqual(s.freed, { burst: 4, cancelled: 1, done: 3 });
  const o = simulate("asis", 4, [1]);
  assert.equal(o.reqs[1].fate, "cancelled");
  assert.equal(o.last, CANCEL_AT + 20);
});

test("with a request waiting outside, the freed connection goes to it and the service freezes again", () => {
  const once = run(init(), { type: "burst", burst: 5 }, { type: "cancel", id: 0 });
  assert.equal(once.freed, null);
  assert.equal(simulate("asis", 5, [0]).stuck, 4);
  const twice = step(once, { type: "cancel", id: 1 });
  assert.deepEqual(twice.freed, { burst: 5, cancelled: 2, done: 3 });
});

test("state: tries, freezing, wrong cancels, reset", () => {
  const s = run(init(), { type: "guess", guess: "4" }, { type: "burst", burst: 4 }, { type: "design", design: "own" });
  assert.deepEqual(s.froze, { design: "asis", burst: 4 });
  assert.equal(s.tried.length, 3);
  assert.equal(step(s, { type: "cancel", id: 0 }), s);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
