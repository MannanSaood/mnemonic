import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHANGES, PATTERNS, challengeDone, changedLines, codeAfter, codeBefore, count, edits, finished, init, step, toFix,
  type Action, type State,
} from "../src/playgrounds/software-architecture-data-access-patterns/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const text = (c: Record<string, string[]>) => Object.values(c).flat().join("\n");

test("data access: a rename touches one file under the mapper and more under every other version", () => {
  assert.deepEqual(PATTERNS.map((p) => count(p, "rename", false).files), [3, 4, 2, 1]);
  for (const p of PATTERNS) assert.ok(!text(codeAfter(p, "rename", false)).includes("due_date"), p);
});

test("data access: an alias brings gateway and Active Record down to one file, and scattered SQL stays at three", () => {
  assert.deepEqual(PATTERNS.map((p) => count(p, "rename", true).files), [3, 1, 1, 1]);
  for (const p of PATTERNS) assert.ok(text(codeAfter(p, "rename", true)).includes("due_on"), p);
});

test("data access: every place that names the old column is edited", () => {
  for (const p of PATTERNS) for (const f of edits(p, "rename", false)) {
    f.before.forEach((line, i) => assert.equal(f.old[i], line.includes("due_date"), `${p} ${f.file} line ${i + 1}`));
  }
});

test("data access: a new field costs the mapper the most lines", () => {
  assert.deepEqual(PATTERNS.map((p) => count(p, "field", false).lines), [2, 2, 2, 5]);
});

test("data access: separate lines reach every caller of the gateway, and no caller of the record or the mapper", () => {
  const touched = (p: (typeof PATTERNS)[number]) => edits(p, "lines", false).filter((f) => f.lines).map((f) => f.file);
  assert.equal(touched("gateway").length, 5);
  assert.deepEqual(touched("record"), ["invoice.py", "invoice_line.py"]);
  assert.deepEqual(touched("mapper"), ["invoice.py", "invoice_mapper.py"]);
});

test("data access: only the scattered version has SQL outside its data access file, and mapper objects have none", () => {
  const files = (p: (typeof PATTERNS)[number]) => Object.entries(codeBefore(p)).filter(([, l]) => /SELECT|UPDATE|WHERE|paid_at IS/.test(l.join())).map(([f]) => f);
  assert.equal(files("sql").length, 3);
  assert.deepEqual(files("gateway"), ["invoices_table.py"]);
  assert.deepEqual(files("record"), ["invoice.py"]);
  assert.deepEqual(files("mapper"), ["invoice_mapper.py"]);
});

test("data access: line comparison marks only what differs", () => {
  assert.deepEqual(changedLines(["a", "b", "c"], ["a", "x", "b", "c"]), [false, true, false, false]);
});

test("data access: the guided path reveals the answer and fills the table", () => {
  let s = run(init(), { type: "predict", value: "gateway" }, { type: "fix", file: "page.py" }, { type: "fix", file: "reminders.py" });
  assert.equal(finished(s), false);
  s = run(s, { type: "fix", file: "payments.py" });
  assert.deepEqual(s.done["sql/rename"], { files: 3, lines: 6, alias: false });
  assert.equal(s.revealed, false);
  s = run(s, { type: "pattern", pattern: "mapper" }, { type: "fixAll" });
  assert.equal(s.revealed, true);
  s = run(s, { type: "pattern", pattern: "gateway" }, { type: "alias", on: true }, { type: "fixAll" });
  assert.ok(challengeDone(s, "one"));
  for (const change of CHANGES) for (const pattern of PATTERNS) s = run(s, { type: "change", change }, { type: "pattern", pattern }, { type: "fixAll" });
  assert.ok(challengeDone(s, "dear") && challengeDone(s, "shape"));
  assert.deepEqual(run(s, { type: "reset" }), init());
});

test("data access: a file that needs no change cannot be edited, and switching version starts over", () => {
  let s = run(init(), { type: "pattern", pattern: "mapper" }, { type: "fix", file: "page.py" });
  assert.deepEqual(s.fixed, []);
  s = run(s, { type: "fix", file: toFix(s)[0] }, { type: "pattern", pattern: "sql" });
  assert.deepEqual(s.fixed, []);
});
