import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  CHOICES, FIELDS, GOOD, RIGHT_CENTS, WAY, WAYS, edgeProblems, init, isTrue, json, run, step, valueOf,
  type Action, type Payload, type State,
} from "../src/playgrounds/typescript-runtime-validation/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const field = (f: "seats" | "plan" | "renewsOn", value: string): Action => ({ type: "field", field: f, value });

const payloads: Payload[] = CHOICES.seats.values.flatMap((s) => CHOICES.plan.values.flatMap((p) =>
  CHOICES.renewsOn.values.map((r) => ({ seats: s.id, plan: p.id, renewsOn: r.id }))));

test("typescript-runtime-validation: the compiler emits exactly the code shown without types", () => {
  for (const w of WAYS) {
    const out = ts.transpileModule(WAY[w].code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
    assert.equal(out.trim(), WAY[w].runs, w);
    assert.doesNotMatch(out, /as Account|: Account|infer/);
  }
});

test("typescript-runtime-validation: a correct account gives the right bill in every way", () => {
  for (const w of WAYS) {
    const r = run(w, GOOD);
    assert.equal(r.sent, RIGHT_CENTS);
    assert.equal(r.stoppedAt, null);
    assert.ok(r.steps.every((s) => s.ok && s.ran));
  }
});

test("typescript-runtime-validation: seats as a string bills 51 seats with no error", () => {
  const s = go(init(), { type: "predict", value: "throws" }, field("seats", '"5"'));
  const r = run(s.way, s.payload);
  assert.equal(r.steps.find((x) => x.id === "seats")!.result, '"51"');
  assert.equal(r.sent, 45900);
  assert.equal(r.stoppedAt, null);
  assert.ok(r.cachedBad && s.done.includes("tenfold"));
  assert.equal(go(s, { type: "predict", value: "tenfold" }).predict, "throws", "locked after the reveal");
});

test("typescript-runtime-validation: null seats bill one seat, missing seats and unknown plans send null", () => {
  assert.equal(run("as", { ...GOOD, seats: "null" }).sent, 900);
  assert.equal(run("as", { ...GOOD, seats: "missing" }).sent, null);
  assert.equal(run("as", { ...GOOD, plan: '"team"' }).sent, null);
  assert.doesNotMatch(json({ ...GOOD, seats: "missing" }), /seats/);
});

test("typescript-runtime-validation: a wrong date charges the card and crashes afterwards", () => {
  for (const id of ["1801353600", "null"]) {
    const r = run("as", { ...GOOD, renewsOn: id });
    assert.equal(r.sent, RIGHT_CENTS);
    assert.equal(r.stoppedAt, "receipt");
    assert.match(r.steps.at(-1)!.result, /^TypeError/);
  }
});

test("typescript-runtime-validation: the schema stops every wrong account before any step runs", () => {
  for (const p of payloads) {
    const lies = FIELDS.filter((f) => !isTrue(f, valueOf(f, p)));
    const r = run("schema", p);
    assert.equal(edgeProblems("schema", p).length, lies.length);
    if (lies.length) {
      assert.equal(r.stoppedAt, "edge");
      assert.equal(r.sent, undefined);
      assert.ok(!r.cachedBad && r.steps.slice(1).every((s) => !s.ran));
    } else assert.equal(r.sent, RIGHT_CENTS);
  }
});

test("typescript-runtime-validation: checks by hand miss the field they were never told about", () => {
  const s = go(init(), { type: "way", value: "hand" }, field("renewsOn", "null"));
  assert.ok(s.done.includes("drift") && s.done.includes("late"));
  assert.equal(run("hand", { ...GOOD, seats: '"5"' }).stoppedAt, "edge");
  assert.equal(run("schema", s.payload).stoppedAt, "edge");
});

test("typescript-runtime-validation: every challenge can be reached", () => {
  const s = go(init(), field("seats", '"5"'), field("seats", "missing"), field("seats", "5"), field("renewsOn", "null"), { type: "way", value: "hand" }, { type: "way", value: "schema" });
  assert.equal(new Set(s.done).size, 5);
  assert.equal(go(s, field("seats", "nonsense")), s);
  assert.equal(go(s, { type: "erased", value: true }).erased, true);
  assert.deepEqual(go(s, { type: "reset" }), init());
});
