import { test } from "node:test";
import assert from "node:assert/strict";
import { TOKENS, init, missed, parse, step, type Action, type Mode, type State } from "../src/playgrounds/compilers-error-reporting-and-recovery/model.ts";

const id = (line: number, text: string) => TOKENS.find((t) => t.line === line && t.text === text)!.id;
const count = (gone: number[], mode: Mode) => parse(gone, mode).messages.length;
const play = (...ids: number[]) => ids.map((i): Action => ({ type: "toggle", id: i })).reduce<State>(step, init());

test("error recovery: a correct file gives no message in any parser", () => {
  for (const m of ["stop", "next", "semi", "boundary"] as const) assert.deepEqual(parse([], m), { messages: [], skipped: [], unread: [], settings: 4 });
});

test("error recovery: one missing semicolon gives five messages without skipping", () => {
  const gone = [id(2, ";")];
  assert.equal(count(gone, "next"), 5);
  assert.deepEqual(parse(gone, "next").messages.map((m) => m.real), [true, false, false, false, false]);
  assert.equal(count(gone, "stop"), 1);
  const good = parse(gone, "boundary");
  assert.deepEqual(good.messages, [{ line: 2, text: "expected ;, got set", real: true }]);
  assert.equal(good.settings, 3);
  assert.equal(parse(gone, "semi").settings, 2);
});

test("error recovery: skipping to a semicolon only hides the next line", () => {
  const gone = [id(2, ";"), id(3, "=")];
  assert.deepEqual(missed(gone, parse(gone, "stop")), [3]);
  assert.deepEqual(missed(gone, parse(gone, "semi")), [3]);
  assert.deepEqual(missed(gone, parse(gone, "boundary")), []);
  assert.equal(count(gone, "boundary"), 2);
});

test("error recovery: one message per broken line for any single deletion in each line", () => {
  for (const t of TOKENS) {
    const r = parse([t.id], "boundary");
    assert.equal(r.messages.length, 1, `${t.text} on ${t.line}`);
    assert.deepEqual(missed([t.id], r), [], `${t.text} on ${t.line}`);
  }
});

test("error recovery: two mistakes in one statement give one message", () => {
  const gone = [id(3, "timeout"), id(3, "30")];
  for (const m of ["semi", "boundary"] as const) assert.equal(count(gone, m), 1);
});

test("error recovery: guided scenarios reach their goals", () => {
  let s = play(id(2, ";"));
  assert.equal(s.goals.noise, true);
  s = step(s, { type: "toggle", id: id(3, "=") });
  assert.ok(s.goals.hidden && s.goals.swallow);
  s = [id(1, "="), id(4, "set")].reduce((x, i) => step(x, { type: "toggle", id: i }), s);
  assert.equal(s.goals.all, true);
  assert.deepEqual(step(s, { type: "repair" }).gone, []);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
