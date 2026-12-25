import test from "node:test";
import assert from "node:assert/strict";
import { best, cancel, challenges, hint, init, isBug, perfect, run, step, why, PREDICT_ANSWER, type Action, type State } from "../src/playgrounds/testing-managed-and-unmanaged-dependencies/model.ts";

const play = (...as: Action[]): State => as.reduce(step, init());
const v = (r: ReturnType<typeof run>) => Object.fromEntries(r.lines.map((l) => [l.id, l.verdict]));

test("which changes are bugs is computed from what outsiders get", () => {
  const bugs = (f: boolean) => (["merge", "rename", "migration", "where", "method", "field", "twice"] as const).filter((c) => isBug(c, f));
  assert.deepEqual(bugs(false), ["migration", "where", "field", "twice"]);
  assert.deepEqual(bugs(true), ["rename", "migration", "where", "field", "twice"]);
});

test("the cancelled plan ends up in the rows and in one message", () => {
  const t = cancel(null);
  assert.equal(t.db.rows[0].status, "cancelled");
  assert.equal(t.db.rows[1].status, "active");
  assert.deepEqual(t.json, ['{"id":"sub_7","endsOn":"2027-04-30"}']);
  assert.ok(cancel("where").db.rows.every((r) => r.status === "cancelled"));
});

test("scenario 1: checking our own calls catches one bug of four and gives two false alarms", () => {
  const st = play({ type: "predict", value: "one" }, { type: "run" });
  assert.equal(st.last!.caught, 1); assert.equal(st.last!.bugs, 4); assert.equal(st.last!.alarms, 2);
  assert.deepEqual(v(st.last!), { merge: "alarm", rename: "quiet", migration: "missed", where: "missed", method: "alarm", field: "missed", twice: "caught" });
  assert.equal(PREDICT_ANSWER, "one");
});

test("scenario 2: rows at the end and the JSON that was sent give a perfect run", () => {
  const st = play({ type: "table", spot: "end" }, { type: "topic", spot: "wire" }, { type: "run" });
  assert.ok(perfect(st.last!)); assert.ok(challenges(st)[0].done); assert.ok(!challenges(st)[1].done);
});

test("scenario 3: swapping the two checks round is bad in both lanes", () => {
  const r = run({ table: "wire", topic: "end", finance: false });
  assert.equal(r.caught, 1); assert.equal(r.alarms, 2);
  assert.deepEqual(v(r), { merge: "alarm", rename: "alarm", migration: "missed", where: "caught", method: "quiet", field: "missed", twice: "missed" });
});

test("scenario 4: with Finance reading, the rename is a bug that only Finance's query shows", () => {
  let st = play({ type: "table", spot: "end" }, { type: "topic", spot: "wire" }, { type: "finance", on: true }, { type: "run" });
  assert.equal(v(st.last!).rename, "missed"); assert.equal(st.last!.caught, 4); assert.equal(st.last!.bugs, 5);
  st = step(step(st, { type: "table", spot: "reader" }), { type: "run" });
  assert.ok(perfect(st.last!)); assert.equal(st.last!.caught, 5); assert.ok(challenges(st)[1].done);
});

test("only one setup is perfect without Finance, and one with", () => {
  for (const finance of [false, true]) {
    const all = (["call", "wire", "end", ...(finance ? ["reader" as const] : [])] as const).flatMap((table) => (["call", "wire", "end"] as const).map((topic) => run({ table, topic, finance })));
    assert.equal(all.filter(perfect).length, 1);
    for (const r of all) { assert.ok(hint(r)); for (const l of r.lines) assert.doesNotMatch(why(l, r.setup), /somebody outside gets/); }
  }
});

test("Finance's place needs Finance, and state rules hold", () => {
  assert.equal(play({ type: "table", spot: "reader" }).setup.table, "call");
  const st = play({ type: "finance", on: true }, { type: "table", spot: "reader" }, { type: "finance", on: false });
  assert.equal(st.setup.table, "end");
  const ran = play({ type: "run" });
  assert.equal(step(ran, { type: "predict", value: "four" }).predict, null);
  assert.equal(step(ran, { type: "topic", spot: "wire" }).last, null);
  assert.equal(best(step(step(ran, { type: "topic", spot: "wire" }), { type: "run" }))!.setup.topic, "wire");
  assert.deepEqual(step(ran, { type: "reset" }), init());
});
