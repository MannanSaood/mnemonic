import { test } from "node:test";
import assert from "node:assert/strict";
import { contradictions, facts, init, listReads, lost, step, summary, type Action, type State } from "../src/playgrounds/databases-normalization-and-schema-design/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const answers = (s: State, q: string) => facts(s).find((f) => f.question === q)!;

test("schema: one email change on one subscription leaves two answers in one table", () => {
  const s = run(init(), { type: "guess", guess: "both" }, { type: "email", id: 1 });
  assert.deepEqual(answers(s, "Acme's email").flat, ["billing@acme", "ap@acme"]);
  assert.equal(answers(s, "Acme's email").split, "billing@acme");
  assert.equal(contradictions(s), 1);
  assert.equal(s.revealed, true);
  assert.deepEqual([s.flatWritten, s.splitWritten], [1, 1]);
  assert.match(s.said, /One table: 1 of 3 rows changed\. Split: 1 row changed/);
});

test("schema: a normal week makes two contradictions and loses a price", () => {
  const s = run(init(), { type: "week" });
  assert.equal(s.requests, 5);
  assert.equal(contradictions(s), 2);
  assert.equal(lost(s), 1);
  assert.equal(answers(s, "Acme's email").flat.length, 3);
  assert.deepEqual(answers(s, "Price of Starter"), { key: "p-Starter", question: "Price of Starter", flat: [], split: "$19" });
  assert.match(summary(s)!, /After your 5 requests, the one table has 2 contradictions and 1 lost fact\. The split design has none/);
});

test("schema: updating every copy still misses the sign-up with an old price", () => {
  const s = run(init(), { type: "careful", careful: "all" }, { type: "week" });
  assert.equal(contradictions(s), 1);
  assert.deepEqual(answers(s, "Price of Team").flat, ["$59", "$49"]);
  assert.equal(answers(s, "Price of Team").split, "$59");
  assert.equal(s.flatWritten, 3 + 4 + 1 + 1 + 3);
  assert.equal(s.splitWritten, 1 + 1 + 2 + 1 + 1);
});

test("schema: copies kept by the database make reads small again and writes larger", () => {
  let s = init();
  assert.deepEqual(listReads(s), { flat: 6, split: 12 });
  s = run(s, { type: "copies", copies: "kept" }, { type: "price", id: 1 });
  assert.deepEqual(listReads(s), { flat: 6, split: 6 });
  assert.equal(s.splitWritten, 5);
});

test("schema: requests for rows that are gone change nothing, and reset starts over", () => {
  const s = run(init(), { type: "cancel", id: 5 });
  assert.match(s.said, /last row in the one table that knew: Price of Starter/);
  assert.equal(run(s, { type: "cancel", id: 5 }), s);
  assert.equal(run(s, { type: "email", id: 5 }), s);
  const t = run(s, { type: "signup" });
  assert.equal(contradictions(t), 0);
  assert.equal(run(t, { type: "signup" }), t);
  assert.equal(summary(init()), null);
  assert.deepEqual(run(t, { type: "reset" }), init());
});
