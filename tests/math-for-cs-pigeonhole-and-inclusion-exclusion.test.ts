import { test as t } from "node:test";
import assert from "node:assert/strict";
import { CUSTOMERS, OUTAGE, counts, init, loads, spread, step, tally, total, totals, type Action, type State } from "../src/playgrounds/math-for-cs-pigeonhole-and-inclusion-exclusion/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const ALL = { lists: true, pairs: true, all: true };

t("overlap: no placement of 7, 6 and 5 names on 12 customers has fewer than 6 repeats", () => {
  // walk through many different placements, not only the tidy ones
  for (let a = 0; a < 12; a++) for (let b = 1; b < 12; b += 2) for (let c = 0; c < 12; c++) {
    const from = (start: number, stride: number, n: number) => Array.from({ length: n }, (_, i) => (start + i * stride) % CUSTOMERS);
    const s = { sizes: [7, 6, 5], lists: [from(a, 1, 7), from(b, 1, 6), from(c, 5, 5)] }, x = totals(s);
    assert.ok(s.lists.every((l) => new Set(l).size === l.length));
    assert.ok(x.repeats >= 6 && x.forced === 6);
  }
});

t("overlap: spreading out reaches the limit for every choice of sizes", () => {
  for (let a = 1; a <= 12; a++) for (let b = 1; b <= 12; b++) for (let c = 1; c <= 12; c++) {
    const x = totals({ sizes: [a, b, c], lists: spread([a, b, c]) });
    assert.ok(x.full);
    assert.equal(x.repeats, x.forced);
    assert.equal(Math.max(...loads({ lists: spread([a, b, c]) })), Math.ceil(x.names / CUSTOMERS));
  }
});

t("overlap: the full formula counts each customer once, whatever the lists", () => {
  for (const k of [1, 2, 3]) assert.equal(tally(k, ALL), 1);
  assert.equal(tally(0, ALL), 0);
  for (let m = 0; m < 4096; m += 7) {
    const lists = [m, (m * 31) % 4096, (m * 57 + 9) % 4096].map((bits) => Array.from({ length: 12 }, (_, i) => i).filter((i) => (bits >> i) & 1));
    const c = counts({ lists });
    assert.equal(c.lists - c.pairs + c.all, new Set(lists.flat()).size);
    assert.equal(total({ lists, terms: ALL }), new Set(lists.flat()).size);
  }
});

t("overlap: the guided path", () => {
  let s = play(init(), { type: "predict", value: "yes" }, { type: "toggle", list: 0, customer: 3 });
  assert.ok(!s.revealed);
  s = play(s, { type: "fill", how: "spread" });
  assert.ok(s.revealed && s.done.spread && !s.done.once);
  assert.deepEqual(totals(s), { names: 18, placed: 18, reached: 12, repeats: 6, forced: 6, full: true });

  s = play(s, { type: "fill", how: "outage" });
  assert.deepEqual(counts(s), { lists: 18, pairs: 9, all: 2 });
  assert.equal(totals(s).reached, 11);
  assert.equal(total(s), 18);
  s = play(s, { type: "term", id: "pairs" });
  assert.equal(total(s), 9);
  assert.deepEqual(loads(s).map((k) => tally(k, s.terms)).filter((n, i) => n === 0 && loads(s)[i] === 3).length, 2);
  assert.ok(s.done.short && !s.done.once);
  s = play(s, { type: "term", id: "all" });
  assert.equal(total(s), 11);
  assert.ok(s.done.once && !s.done.free);

  // a full list keeps its size when a new customer is chosen
  s = play(s, { type: "toggle", list: 0, customer: 11 });
  assert.equal(s.lists[0].length, 7);
  assert.ok(s.lists[0].includes(11) && !s.lists[0].includes(0));
  for (let i = 0; i < 6; i++) s = play(s, { type: "size", list: 0, by: -1 });
  assert.equal(s.sizes[0], 1);
  assert.ok(s.done.free);
  assert.equal(OUTAGE[0].length, 7, "the preset is not changed by play");
  assert.deepEqual(play(s, { type: "reset" }), init());
});
