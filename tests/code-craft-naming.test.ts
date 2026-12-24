import { test } from "node:test";
import assert from "node:assert/strict";
import { LINES, WRONG, init, isWrong, readNames, step, verdict, type Action, type State } from "../src/playgrounds/code-craft-naming/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const committed = () => step(init(), { type: "submit" });

test("naming: vague names give a reader nothing to check on any line", () => {
  assert.equal(WRONG, 4);
  assert.deepEqual(readNames(init().names), { found: 0, reassured: 0, falseAlarms: 0, silent: 5 });
});

test("naming: honest names show all four bugs and clear the good line", () => {
  const s = step(committed(), { type: "all", style: "honest" });
  assert.deepEqual(readNames(s.names), { found: 4, reassured: 0, falseAlarms: 0, silent: 0 });
  for (const l of LINES) assert.equal(verdict(l, "honest") === "contradicts", isWrong(l), l.id);
});

test("naming: false names hide all four bugs and accuse the good line", () => {
  const s = step(committed(), { type: "all", style: "false" });
  assert.deepEqual(readNames(s.names), { found: 0, reassured: 4, falseAlarms: 1, silent: 0 });
});

test("naming: honest claims match the real value, false ones never do", () => {
  for (const l of LINES) {
    assert.equal(l.claims.honest, l.is);
    assert.notEqual(l.claims.false, l.is);
    assert.equal(l.claims.vague, null);
  }
});

test("naming: flags are scored once, before any rename", () => {
  const s = run(init(), { type: "flag", id: "timeout" }, { type: "flag", id: "age" }, { type: "flag", id: "fee" }, { type: "flag", id: "fee" }, { type: "submit" });
  assert.deepEqual(s.first, { hits: 1, falseAlarms: 1, missed: 3 });
  assert.equal(step(s, { type: "flag", id: "token" }), s);
  assert.equal(step(s, { type: "submit" }), s);
});

test("naming: names stay locked until the reader has submitted", () => {
  const s = run(init(), { type: "all", style: "honest" }, { type: "rename", id: "fee", style: "honest" }, { type: "pick", id: "fee" }, { type: "run" });
  assert.deepEqual(s, init());
});

test("naming: renaming one value changes what one line shows", () => {
  const s = step(committed(), { type: "rename", id: "timeout", style: "honest" });
  assert.deepEqual(readNames(s.names), { found: 1, reassured: 0, falseAlarms: 0, silent: 4 });
});

test("naming: running the lines uses the real values", () => {
  const out = Object.fromEntries(LINES.map((l) => [l.id, l.run()]));
  assert.match(out.timeout, /after 30 ms/);
  assert.match(out.fee, /\$500\.00 instead of \$5\.00/);
  assert.match(out.amount, /\$12\.00 sale is held/);
  assert.match(out.token, /only with expired tokens/);
  assert.match(out.age, /accepted, as intended/);
});

test("naming: reset restores the start", () => {
  assert.deepEqual(run(committed(), { type: "all", style: "honest" }, { type: "run" }, { type: "reset" }), init());
});
