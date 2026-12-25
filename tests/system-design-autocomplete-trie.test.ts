import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CATALOGUE, EXAMPLE, NEW_PHRASE, clean, init, missing, perKey, prepared, rank, reads, step,
  type Action, type State,
} from "../src/playgrounds/system-design-autocomplete-trie/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const next: Action = { type: "next" };
const typed = (text: string): Action => ({ type: "type", text });

test("autocomplete: 6,000 different phrases, most searched first", () => {
  assert.equal(CATALOGUE.length, 6_000);
  assert.equal(new Set(CATALOGUE.map((p) => p.text)).size, 6_000);
  assert.ok(CATALOGUE.every((p, i) => i === 0 || CATALOGUE[i - 1].times >= p.times));
  assert.ok(CATALOGUE[0].times < NEW_PHRASE.times);
});

test("autocomplete: the first letter costs most (the predict answer)", () => {
  const s = run(init(), next, next, next);
  assert.equal(s.typed, "wat");
  assert.ok(s.revealed);
  assert.deepEqual(perKey(s).map((k) => k.looked), [1_050, 450, 300]);
  assert.equal(reads(s), 3);
  for (const word of ["leather bag", "usb", "steel mug"]) {
    const costs = perKey(run(init(), typed(word))).map((k) => k.looked);
    assert.ok(costs.every((c, i) => i === 0 || c <= costs[i - 1]), word);
  }
});

test("autocomplete: both ways give the same answers while nothing has changed", () => {
  for (const word of ["w", "wat", "le", "zzz", "steel mug"]) {
    const s = run(init(), typed(word));
    assert.deepEqual(prepared(s), rank(word, false).best);
  }
});

test("autocomplete: a new phrase is missing until the lists are built again", () => {
  const s = run(init(), typed("wat"), { type: "rain" });
  assert.equal(rank("wat", true).best[0], NEW_PHRASE.text);
  assert.ok(missing(s));
  const t = run(s, { type: "build" });
  assert.ok(!missing(t));
  assert.equal(prepared(t)[0], NEW_PHRASE.text);
});

test("autocomplete: the list of rising searches shows it at once, for one more read a key", () => {
  const s = run(init(), typed("wat"), { type: "rain" }, { type: "rising", on: true });
  assert.equal(prepared(s)[0], NEW_PHRASE.text);
  assert.equal(prepared(s).length, 5);
  assert.equal(reads(s), 6);
  assert.deepEqual(prepared(run(s, typed("le"))), rank("le", false).best, "it does not appear where it does not match");
});

test("autocomplete: building before the rain changes nothing", () => {
  assert.ok(missing(run(init(), { type: "build" }, { type: "rain" }, typed("w"))));
});

test("autocomplete: input is cleaned, the example stops at its end, predictions lock, reset restores", () => {
  assert.equal(clean("  WaTer"), "water");
  assert.equal(run(init(), typed("xyz"), next).typed, "w");
  assert.equal(run(init(), ...Array(20).fill(next)).typed, EXAMPLE);
  const s = run(init(), { type: "predict", value: "last" }, typed("wat"), { type: "predict", value: "first" });
  assert.equal(s.prediction, "last");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
