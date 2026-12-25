import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EXTRA, PUZZLES, allMatches, branches, comparisons, deciding, init, keepTable, safeMove, step, summary, under, words,
  type Action, type Name, type State,
} from "../src/playgrounds/algorithms-string-matching-and-tries/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const names = Object.keys(PUZZLES) as Name[];
const play = (name: Name, size: (s: State) => number) => {
  let s = run(init(), { type: "puzzle", name }, { type: "read" });
  while (!s.done) { assert.ok(deciding(s)); s = step(s, { type: "move", size: size(s) }); }
  return s;
};

test("strings: after FFF then F, a move of 1 keeps two letters and finds the match", () => {
  const s = run(init(), { type: "predict", value: "keep" }, { type: "read" });
  assert.equal(s.matched, 3);
  assert.ok(s.mismatch && !s.revealed);
  const t = step(s, { type: "move", size: 1 });
  assert.match(t.note, /end in FF, and the pattern starts with it, so 2 still match\. Found at 2/);
  assert.equal(t.back, 0);
  assert.ok(t.revealed);
});

test("strings: moving past everything jumps over that match", () => {
  const s = run(init(), { type: "read" }, { type: "move", size: 3 });
  assert.deepEqual(s.skipped, [1]);
  assert.match(s.note, /jumped over a match at 2/);
  assert.match(summary(play("fails", (x) => x.matched)), /because a move was too large/);
});

test("strings: the table finds every match, never goes back and needs the counted comparisons", () => {
  for (const name of names) {
    const { text, pattern } = PUZZLES[name], safe = play(name, (s) => safeMove(pattern, s.matched));
    assert.deepEqual(safe.found, allMatches(text, pattern));
    assert.equal(safe.back, 0);
    assert.equal(safe.compared, comparisons(text, pattern, true));
    assert.ok(safe.compared <= 2 * text.length);
    assert.match(summary(safe), /went back 0 places.*works on a stream/);
    const one = run(init(), { type: "puzzle", name }, { type: "rest", by: "one" });
    assert.deepEqual(one.found, safe.found);
    assert.equal(one.compared, comparisons(text, pattern, false));
    assert.ok(one.back > 0 && one.compared > safe.compared);
    assert.equal(run(init(), { type: "puzzle", name }, { type: "rest", by: "table" }).compared, safe.compared);
  }
  assert.deepEqual([comparisons(PUZZLES.fails.text, "FFFL", false), comparisons(PUZZLES.fails.text, "FFFL", true)], [44, 25]);
});

test("strings: tables, checked against the definition", () => {
  assert.deepEqual(keepTable("FFFL"), [0, 1, 2, 0]);
  assert.deepEqual(keepTable("FLFLR"), [0, 0, 1, 2, 0]);
  assert.deepEqual(keepTable("LRFO"), [0, 0, 0, 0]);
  for (let bits = 0; bits < 256; bits++) {
    const p = bits.toString(2).padStart(8, "0");
    keepTable(p).forEach((k, i) => {
      const known = p.slice(0, i + 1);
      const want = Array.from({ length: i + 1 }, (_, n) => n).filter((n) => known.endsWith(p.slice(0, n))).at(-1);
      assert.equal(k, want);
    });
  }
});

test("strings: a small move re-reads, a pattern without repeats moves past everything", () => {
  const s = run(init(), { type: "puzzle", name: "mixed" }, { type: "read" });
  assert.equal(s.matched, 3);
  assert.equal(safeMove("LRFO", 3), 3);
  const t = step(s, { type: "move", size: 1 });
  assert.equal(t.back, 2);
  assert.match(t.note, /to read known letters again/);
});

test("tries: the steps depend on the word, not on the number of words", () => {
  const walk: Action[] = [..."payee"].map((ch) => ({ type: "letter", ch }));
  const few = run(init(), ...walk), many = run(init(), { type: "extra", on: true }, ...walk);
  assert.equal(few.prefix, "payee");
  assert.equal(many.prefix, "payee");
  assert.equal(words(0).length, 8);
  assert.equal(words(EXTRA).length, 10_008);
  assert.deepEqual(under(words(0), "pay"), ["pay", "payee", "payout"]);
  assert.deepEqual(branches(words(0), ""), [["p", 7], ["r", 1]]);
  assert.deepEqual(branches(words(0), "pay"), [["e", 1], ["o", 1]]);
  assert.equal(step(few, { type: "letter", ch: "z" }), few);
  assert.equal(step(few, { type: "up" }).prefix, "paye");
});

test("strings: guards, prediction lock, restart and reset", () => {
  const a = init();
  assert.equal(step(a, { type: "move", size: 1 }), a);
  assert.equal(step(a, { type: "up" }), a);
  assert.equal(summary(a), "");
  let s = run(a, { type: "predict", value: "past" }, { type: "read" });
  assert.equal(step(s, { type: "read" }), s);
  assert.equal(step(s, { type: "move", size: 4 }), s);
  s = run(s, { type: "move", size: 1 }, { type: "predict", value: "keep" });
  assert.equal(s.prediction, "past");
  assert.equal(step(s, { type: "restart" }).compared, 0);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
