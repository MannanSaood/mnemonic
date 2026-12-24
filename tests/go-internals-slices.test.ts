import { test } from "node:test";
import assert from "node:assert/strict";
import { clip, init, live, nextCap, sent, step, wrong, type Action, type State } from "../src/playgrounds/go-internals-slices/model.ts";

const run = (acts: Action[], from: State = init()) => acts.reduce(step, from);
const A: Action = { type: "tenant", who: "acme" }, G: Action = { type: "tenant", who: "globex" }, I: Action = { type: "tenant", who: "initech" };

test("the start state is the change request: 4 headers in a 6-slot array", () => {
  assert.deepEqual([init().base.len, init().base.cap], [4, 6]);
});

test("growth doubles below 256, then eases toward 1.25x", () => {
  assert.equal(nextCap(3, 4), 6);
  assert.equal(nextCap(256, 257), 512);
  assert.equal(nextCap(512, 513), 832); // the runtime then rounds up to a size class
  assert.equal(nextCap(4, 20), 20);
});

test("two plain appends share a slot, and the first tenant sends the second one's key", () => {
  const s = run([A, G]);
  assert.deepEqual(sent(s, "acme"), ["h1", "h2", "h3", "h4", "globex"]);
  assert.ok(wrong(s, "acme") && !wrong(s, "globex") && s.found.leak);
  assert.equal(live(s).length, 1);
  assert.equal(s.copied, 0);
  assert.equal(s.last!.overwrote, "acme");
});

test("the same code with a literal base is right by luck", () => {
  const s = run([{ type: "literal", n: 3 }, A, G]);
  assert.ok(!wrong(s, "acme") && !wrong(s, "globex") && s.found.lucky);
  assert.equal(live(s).length, 3);
  assert.equal(s.copied, 6);
});

test("the three-index slice makes every append move", () => {
  const s = run([{ type: "how", how: "capped" }, A, G, I]);
  assert.ok((["acme", "globex", "initech"] as const).every((t) => !wrong(s, t)) && s.found.fixed);
  assert.equal(s.copied, 12);
  assert.equal(s.base.cap, 6);
  assert.deepEqual(clip(s.base), { arr: s.base.arr, len: 4, cap: 4 });
});

test("a later append to base also overwrites a tenant's key", () => {
  const s = run([A, { type: "share" }]);
  assert.equal(sent(s, "acme")!.at(-1), "h5");
  assert.ok(wrong(s, "acme"));
});

test("writing an existing element is visible through every slice of that array", () => {
  const s = run([A, { type: "rewrite", who: "acme" }]);
  assert.equal(s.arrays.find((x) => x.id === s.base.arr)!.cells[0], "h1*");
  assert.ok(s.found.front);
  const moved = run([{ type: "how", how: "capped" }, A, { type: "rewrite", who: "acme" }]);
  assert.equal(moved.arrays.find((x) => x.id === moved.base.arr)!.cells[0], "h1");
  assert.ok(!moved.found.front);
});

test("the base never outgrows the drawing", () => {
  const s = run([{ type: "literal", n: 6 }, ...Array.from({ length: 20 }, (): Action => ({ type: "share" }))]);
  assert.deepEqual([s.base.len, s.base.cap], [12, 12]);
  assert.deepEqual(run([{ type: "reset" }], s), init());
});
