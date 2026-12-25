import { test } from "node:test";
import assert from "node:assert/strict";
import { START, change, firstRows, init, judge, reconcile, revealed, step, type KeyKind, type Move, type Row, type Seen, type State } from "../src/playgrounds/react-identity-and-keys/model.ts";

/** Plays a change the way the View does: move the list, pair the rows, report them. */
function play(s: State, rows: Row[], move: Move): [State, Row[]] {
  const n = step(s, { type: "move", move });
  const next = reconcile(rows, n.list, n.kind, n.round);
  const removedNote = move === "first" && rows.some((r) => r.note && r.owner === s.list[0].name);
  const seen: Seen = { move, kind: n.kind, rows: next, notesBefore: rows.filter((r) => r.note).length, removedNote };
  return [step(n, { type: "seen", seen }), next];
}
const start = (kind: KeyKind): [State, Row[]] => [step(init(), { type: "kind", value: kind }), firstRows(kind)];

test("react-identity-and-keys: the four changes give the lists they say", () => {
  assert.deepEqual(change(START, "wait", 0).map((c) => c.name), ["Ben", "Dev", "Amara", "Chloe"]);
  assert.deepEqual(change(START, "first", 0).length, 3);
  assert.equal(change(START, "add", 0)[0].name, "Elif");
});

test("react-identity-and-keys: with the index, Ben gets the note for Amara", () => {
  const [s, rows] = play(...start("index"), "wait");
  assert.deepEqual([rows[0].now, rows[0].owner, rows[0].note], ["Ben", "Amara", "refund promised"]);
  assert.ok(revealed(s) && judge(s.seen!).wrong === 4);
  assert.equal(step(s, { type: "predict", value: "stay" }).predict, null);
});

test("react-identity-and-keys: with the id, all changes keep every note right", () => {
  let [s, rows] = start("id");
  for (const m of ["wait", "add", "first", "first", "name"] as Move[]) { [s, rows] = play(s, rows, m); assert.deepEqual([judge(s.seen!).wrong, judge(s.seen!).lost], [0, 0], m); }
  assert.ok(s.done.includes("right"));
});

test("react-identity-and-keys: a random key loses all notes, and removing the first is not a loss", () => {
  const [s] = play(...start("random"), "wait");
  assert.equal(judge(s.seen!).lost, 4);
  assert.ok(s.done.includes("gone"));
  const [t] = play(...start("index"), "first");
  assert.deepEqual([judge(t.seen!).wrong, judge(t.seen!).lost], [3, 0]);
});

test("react-identity-and-keys: a draft for the wrong customer, then a key", () => {
  let s = step(init(), { type: "sent", to: "Ben", draftFor: "Amara" });
  s = step(step(s, { type: "formKey" }), { type: "switched" });
  assert.ok(s.misSent && s.done.includes("draft"));
});
