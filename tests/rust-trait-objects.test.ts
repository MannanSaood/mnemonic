import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, MAX_CHECKS, init, kinds, listType, problem, slotSize, step, table, type Action, type State } from "../src/playgrounds/rust-trait-objects/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const add = (kind: "amount" | "country" | "velocity" | "risk"): Action => ({ type: "add", kind });

test("rust-trait-objects: a list of one type refuses a second type", () => {
  const s = play(init(), add("country"));
  assert.equal(problem(s)?.code, "E0308");
  assert.match(problem(s)!.text, /expected `AmountLimit`, found `BlockedCountry`/);
  assert.ok(s.done.includes("refused"));
  assert.deepEqual(play(s, { type: "run" }), s, "nothing runs while it does not compile");
});

test("rust-trait-objects: dyn slots are 16 bytes whatever they point at, as the prediction says", () => {
  const s = play(init(), add("country"), { type: "mode", mode: "dyn" }, { type: "guess", guess: "pair" }, { type: "run" });
  assert.equal(ANSWER, "pair");
  assert.equal(problem(s), null);
  assert.equal(slotSize(s), 16);
  assert.equal(listType(s), "Vec<Box<dyn Check>>");
  assert.ok(s.revealed);
});

test("rust-trait-objects: a list of one type stores the values themselves and looks nothing up", () => {
  const s = play(init(), { type: "run" });
  assert.equal(slotSize(s), 8);
  assert.equal(s.run?.lookups, 0);
  assert.equal(s.revealed, false);
});

test("rust-trait-objects: the first check that blocks ends the run and is asked for its name", () => {
  const s = play(init(), { type: "mode", mode: "dyn" }, add("country"), add("velocity"), { type: "payment", payment: "country" }, { type: "run" });
  assert.equal(s.run?.blockedBy, "country");
  assert.equal(s.run?.lookups, 4, "passes on slots 0, 1 and 2, then name on slot 2");
  assert.equal(s.run?.skipped, 1);
  assert.ok(s.done.includes("mixed"));
});

test("rust-trait-objects: checks of one type share a table", () => {
  const s = play(init(), { type: "mode", mode: "dyn" }, add("country"), add("country"), { type: "run" });
  assert.equal(s.list.length, 4);
  assert.equal(kinds(s).length, 2);
  assert.ok(s.done.includes("share"));
});

test("rust-trait-objects: an enum mixes known types and has no place for one from another crate", () => {
  let s = play(init(), { type: "mode", mode: "enum" }, add("country"), { type: "run" });
  assert.equal(slotSize(s), 32);
  assert.equal(s.run?.lookups, 0);
  s = play(s, add("risk"));
  assert.ok(problem(s));
  s = play(s, { type: "mode", mode: "dyn" }, { type: "payment", payment: "risky" }, { type: "run" });
  assert.equal(s.run?.blockedBy, "risk");
  assert.ok(s.done.includes("open"));
});

test("rust-trait-objects: a generic method breaks dyn only, and where Self: Sized repairs it", () => {
  let s = play(init(), { type: "method", method: "generic" });
  assert.equal(problem(s), null, "fine without dyn");
  s = play(s, { type: "mode", mode: "dyn" });
  assert.equal(problem(s)?.code, "E0038");
  assert.ok(!s.done.includes("method"));
  s = play(s, { type: "method", method: "sized" });
  assert.equal(problem(s), null);
  assert.ok(s.done.includes("method"));
  assert.equal(table("amount", "sized").length, 5, "the exempt method is not in the table");
  assert.equal(table("amount", "plain").length, 6);
});

test("rust-trait-objects: list limits, removal and reset", () => {
  let s = init();
  for (let i = 0; i < 9; i++) s = step(s, add("amount"));
  assert.equal(s.list.length, MAX_CHECKS);
  for (const c of s.list) s = step(s, { type: "remove", id: c.id });
  assert.equal(slotSize(s), 0);
  assert.deepEqual(step(s, { type: "run" }), s);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
