import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  MEMBERS, RECIPES, init, result, runs, source, step,
  type Action, type Setup, type State,
} from "../src/playgrounds/typescript-conditional-types/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("typescript-conditional-types: every result is the type the TypeScript compiler computes (128 cases)", () => {
  const setups: Setup[] = [];
  for (const recipe of RECIPES) for (const wrapped of [false, true])
    for (let bits = 0; bits < 16; bits++) setups.push({ recipe, wrapped, members: MEMBERS.filter((_, i) => bits & (1 << i)) });
  const opts: ts.CompilerOptions = { strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], types: [] };
  const names = setups.map((_, i) => `cond${i}.ts`);
  const host = ts.createCompilerHost(opts);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (name, lang) => (names.includes(name) ? ts.createSourceFile(name, source(setups[names.indexOf(name)]), lang) : read(name, lang));
  const program = ts.createProgram(names, opts, host);
  setups.forEach((s, i) => {
    const file = program.getSourceFile(names[i])!;
    const errs = [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)].map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
    assert.deepEqual(errs, [], `${JSON.stringify(s)} gave ${result(s)}`);
  });
});

test("typescript-conditional-types: one by one removes null, wrapped keeps it", () => {
  const s = init();
  assert.equal(result(s), "Invoice");
  assert.equal(runs(s).length, 2);
  const w = go(s, { type: "predict", value: "invoice" }, { type: "wrapped", value: true });
  assert.equal(result(w), "Invoice | null");
  assert.equal(runs(w).length, 1);
  assert.ok(w.revealed);
  assert.equal(go(w, { type: "predict", value: "same" }).predict, "invoice", "locked after the reveal");
});

test("typescript-conditional-types: infer picks a part out in each run", () => {
  const s = go(init(), { type: "recipe", value: "unwrap" }, { type: "toggle", id: "pInvoice" }, { type: "toggle", id: "pRefund" });
  assert.equal(result(s), "Invoice | Refund | null");
  assert.deepEqual(runs(s).map((r) => r.infer), [null, "Invoice", "Refund", null]);
  assert.ok(s.done.includes("both"));
});

test("typescript-conditional-types: the wrapped unwrap is all or nothing", () => {
  const mixed = go(init(), { type: "recipe", value: "unwrap" }, { type: "wrapped", value: true }, { type: "toggle", id: "pInvoice" }, { type: "toggle", id: "pRefund" });
  assert.equal(result(mixed), "Invoice | Promise<Invoice> | Promise<Refund> | null");
  const pure = go(mixed, { type: "toggle", id: "invoice" }, { type: "toggle", id: "null" });
  assert.equal(result(pure), "Invoice | Refund");
  assert.ok(pure.done.includes("whole"));
});

test("typescript-conditional-types: lists split one by one and mix when wrapped", () => {
  const s = go(init(), { type: "recipe", value: "list" });
  assert.equal(result(s), "Invoice[] | null[]");
  assert.equal(result({ ...s, wrapped: true }), "(Invoice | null)[]");
});

test("typescript-conditional-types: no members means no runs, so never", () => {
  const s = go(init(), { type: "recipe", value: "ask" }, { type: "toggle", id: "invoice" }, { type: "toggle", id: "null" });
  assert.deepEqual(runs(s), []);
  assert.equal(result(s), "never");
  assert.equal(result({ ...s, wrapped: true }), '"empty"');
  assert.ok(s.done.includes("empty"));
  assert.deepEqual(go(s, { type: "reset" }), init());
});
