import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CASES, CHALLENGES, init, leaf, step, tally, verdict, type Action, type CaseId, type State,
} from "../src/playgrounds/structural-typing/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const ok = (s: State, id: CaseId) => verdict(id, s).ok;

test("structural-typing: plain TypeScript accepts the alias mix-ups, extra fields and the variable typo", () => {
  const s = init();
  assert.equal(ok(s, "userAsOrder"), true, "UserId and OrderId are both string");
  assert.equal(ok(s, "dollars"), true, "Cents is just number");
  assert.equal(ok(s, "row"), true, "extra columns are fine on a non-literal");
  assert.equal(ok(s, "draft"), true, "a typo in an optional property passes through a variable");
  assert.equal(ok(s, "literalTypo"), false, "the same object as a fresh literal hits the excess property check");
  assert.equal(ok(s, "missing"), false, "a required property is missing");
  assert.deepEqual(tally(s).bugsCompile, ["userAsOrder", "dollars", "draft"]);
  assert.deepEqual(tally(s).goodRejected, []);
});

test("structural-typing: the check is explained field by field", () => {
  const s = init();
  const draft = verdict("draft", s);
  assert.deepEqual(draft.rows.map((r) => [r.field, r.status]), [
    ["orderId", "ok"], ["amount", "ok"], ["currency", "ok"], ["idempotencyKey", "optional"], ["idempotencyKy", "extra"],
  ]);
  const lit = verdict("literalTypo", s);
  assert.equal(lit.rows.find((r) => r.field === "idempotencyKy")?.status, "excess");
  assert.match(lit.error ?? "", /Object literal may only specify known properties.*'idempotencyKy'.*Did you mean to write 'idempotencyKey'/);
  const miss = verdict("missing", s);
  assert.equal(miss.rows.find((r) => r.field === "currency")?.status, "missing");
  assert.match(miss.error ?? "", /Property 'currency' is missing/);
  const row = verdict("row", s);
  assert.deepEqual(row.rows.filter((r) => r.status === "extra").map((r) => r.field), ["customerEmail", "createdAt"]);
});

test("structural-typing: brands make the id and money mix-ups fail, and nothing else changes", () => {
  const s = go(init(), { type: "brands" });
  assert.equal(ok(s, "userAsOrder"), false);
  assert.match(verdict("userAsOrder", s).rows[0].note, /\[userIdBrand\], not \[orderIdBrand\]/);
  assert.equal(ok(s, "dollars"), false);
  assert.match(verdict("dollars", s).rows[0].note, /plain number has no \[centsBrand\]/);
  assert.equal(ok(s, "row"), true, "a row whose fields are branded still fits");
  assert.equal(ok(s, "draft"), true, "brands do not catch a typo in an optional property");
  assert.deepEqual(tally(s).bugsCompile, ["draft"]);
});

test("structural-typing: a brand is still its base type, but a base value is not the brand", () => {
  assert.equal(leaf({ k: "ref", name: "OrderId" }, { k: "prim", p: "string" }, true).ok, true);
  assert.equal(leaf({ k: "prim", p: "string" }, { k: "ref", name: "OrderId" }, true).ok, false);
  assert.equal(leaf({ k: "ref", name: "Cents" }, { k: "prim", p: "string" }, true).ok, false);
});

test("structural-typing: satisfies moves the excess check to the draft, so brands + satisfies reach zero bugs", () => {
  let s = go(init(), { type: "satisfies" });
  assert.equal(ok(s, "draft"), false);
  s = go(s, { type: "brands" });
  assert.deepEqual(tally(s).bugsCompile, []);
  assert.deepEqual(tally(s).goodRejected, []);
  assert.ok(CHALLENGES.every((c) => c.id === "predict" || c.done(s)));
});

test("structural-typing: nominal rules reject every bug, and the harmless row too", () => {
  const s = go(init(), { type: "mode", mode: "nominal" });
  for (const c of CASES) assert.equal(ok(s, c.id), false, c.id);
  assert.deepEqual(tally(s).bugsCompile, []);
  assert.deepEqual(tally(s).goodRejected, ["row"]);
  assert.match(verdict("literalTypo", s).error ?? "", /no field named `idempotencyKy`/);
  assert.match(verdict("row", s).error ?? "", /expected `ChargeRequest`, found `OrderRow`/);
  // brands do not matter under nominal rules
  assert.deepEqual(go(s, { type: "brands" }).mode, "nominal");
  assert.deepEqual(tally(go(s, { type: "brands" })).goodRejected, ["row"]);
});

test("structural-typing: predictions lock, score against the verdict at the time, and advance", () => {
  let s = go(init(), { type: "predict", id: "userAsOrder", guess: "reject" });
  assert.deepEqual(s.predictions.userAsOrder, { guess: "reject", answer: "accept" });
  assert.equal(s.selected, "dollars");
  s = go(s, { type: "predict", id: "userAsOrder", guess: "accept" });
  assert.equal(s.predictions.userAsOrder?.guess, "reject", "first guess is locked");
  s = go(s, { type: "predict", id: "literalTypo", guess: "reject" });
  assert.equal(tally(s).predicted, 2);
  assert.equal(tally(s).right, 1);
  for (const c of CASES) s = step(s, { type: "predict", id: c.id, guess: "accept" });
  assert.equal(tally(s).predicted, CASES.length);
  assert.ok(CHALLENGES[0].done(s));
  assert.deepEqual(go(s, { type: "reset" }), init());
});
