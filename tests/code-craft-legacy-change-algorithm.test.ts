import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCOUNTS, MOVES, REQUESTS, allSolved, bill, init, step, type Move, type Request, type State } from "../src/playgrounds/code-craft-legacy-change-algorithm/model.ts";

const go = (s: State, request: Request, move: Move) => step(step(s, { type: "pick", request }), { type: "do", move });
const wrong = (s: State, r: Request) => s.last[r]!.wrong.map((w) => w.name);

test("legacy: today's bill", () => {
  assert.deepEqual(bill(ACCOUNTS[0], {}), { total: 48000, abroadNote: false, copied: false });
  assert.deepEqual(bill(ACCOUNTS[5], {}), { total: 50200, abroadNote: true, copied: false });
});

test("legacy: the copy for Finance is right only when it is wrapped or covered", () => {
  assert.deepEqual(wrong(go(init(), "copy", "inside"), "copy"), ["Account 3"]);
  assert.deepEqual(wrong(go(init(), "copy", "sprout"), "copy"), ["Account 3"]);
  const s = go(init(), "copy", "wrap");
  assert.deepEqual([s.solved.copy, s.untested], ["wrap", 0]);
});

test("legacy: a sprout's test finds the padded number that an inside edit misses", () => {
  assert.deepEqual(wrong(go(init(), "billed", "inside"), "billed"), ["Account 4"]);
  assert.equal(go(init(), "billed", "sprout").solved.billed, "sprout");
  assert.equal(go(init(), "billed", "wrap").last.billed!.fits, false);
});

test("legacy: a tested sprout still charges charities 2.00, and covering catches it", () => {
  const s = go(init(), "charity", "sprout");
  assert.deepEqual(s.last.charity!.wrong.map((w) => [w.name, w.got.total - w.want.total]), [["Account 7", 200], ["Account 8", 200]]);
  const c = go(s, "charity", "cover");
  assert.deepEqual([c.solved.charity, c.sent, c.untested], ["cover", 2, 4]);
});

test("legacy: covering is paid once and serves the other requests", () => {
  let s = go(init(), "copy", "cover");
  s = go(go(s, "billed", "inside"), "charity", "sprout");
  assert.equal(allSolved(s), true);
  assert.deepEqual([s.sent, s.untested], [0, 3]);
});

test("legacy: choosing by what the old code does with the result sends nothing wrong", () => {
  const s = go(go(go(init(), "copy", "wrap"), "billed", "sprout"), "charity", "cover");
  assert.deepEqual([allSolved(s), s.sent, s.untested], [true, 0, 4]);
  // and a finished request cannot be shipped again
  for (const r of REQUESTS) for (const m of MOVES) assert.equal(go(s, r, m).sent, 0);
});
