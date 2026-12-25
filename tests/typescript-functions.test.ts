import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  FNS, PASSES, init, message, received, revealed, run, silent, source, step, wrong,
  type Action, type Case, type State,
} from "../src/playgrounds/typescript-functions/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const pairs = FNS.flatMap((fn) => PASSES.map((pass) => ({ fn, pass })));

test("typescript-functions: the compiler says what the model says", () => {
  const opts: ts.CompilerOptions = { strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], types: [], moduleDetection: ts.ModuleDetectionKind.Force };
  const names = pairs.map((_, i) => `fn${i}.ts`);
  const host = ts.createCompilerHost(opts);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (name, lang) => (names.includes(name) ? ts.createSourceFile(name, source(pairs[names.indexOf(name)].fn, pairs[names.indexOf(name)].pass), lang) : read(name, lang));
  const program = ts.createProgram(names, opts, host);
  pairs.forEach(({ fn, pass }, i) => {
    const found = program.getSemanticDiagnostics(program.getSourceFile(names[i])!).map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
    const expected = message(fn, pass);
    assert.equal(found.length, expected ? 1 : 0, `${fn} ${pass}: ${found}`);
    if (expected) assert.ok(found[0].includes(expected), found[0]);
  });
});

test("typescript-functions: running the program gives the totals of the model", () => {
  for (const { fn, pass } of pairs) for (const count of [1, 3] as const) {
    const code = source(fn, pass).replace("const ids = data.map((d) => d.id);", `const ids = data.map((d) => d.id).slice(0, ${count});`);
    const js = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const call = new Function(`"use strict";\n${js}\nreturn totals;`);
    const o = run({ fn, pass, count });
    if (o.kind === "throws") assert.throws(() => call(), { name: "TypeError", message: o.message });
    else assert.deepEqual(call(), o.totals, `${fn} ${pass} ${count}`);
  }
});

test("typescript-functions: two functions go wrong in silence, and an arrow never does", () => {
  const all = pairs.map((p): Case => ({ ...p, count: 3 }));
  assert.deepEqual(all.filter(silent).map((k) => k.fn), ["back", "method"]);
  assert.ok(all.filter((k) => k.pass === "arrow").every((k) => wrong(k) === 0));
});

test("typescript-functions: the index reaches the new parameter", () => {
  assert.deepEqual(received({ fn: "back", pass: "direct" }, 2)[1], { name: "versionsBack", value: "2", used: true });
  assert.equal(received({ fn: "id", pass: "direct" }, 2)[1].used, false);
  assert.equal(received({ fn: "back", pass: "arrow" }, 2).length, 1);
});

test("typescript-functions: playing the scenarios", () => {
  let s = go(init(), { type: "run" });
  assert.equal(wrong(s), 0);
  assert.ok(!revealed(s));
  s = go(s, { type: "predict", value: "ignored" }, { type: "fn", value: "back" }, { type: "count", value: 1 }, { type: "run" });
  assert.equal(wrong(s), 0, "one invoice hides it");
  assert.ok(s.done.includes("one") && !revealed(s));
  s = go(s, { type: "count", value: 3 }, { type: "run" });
  assert.equal(wrong(s), 2);
  assert.ok(revealed(s));
  assert.equal(go(s, { type: "predict", value: "old" }).predict, "ignored", "locked after the reveal");
  s = go(s, { type: "pass", value: "arrow" }, { type: "run" });
  assert.ok(wrong(s) === 0 && s.done.includes("arrow"));
  s = go(s, { type: "pass", value: "direct" }, { type: "fn", value: "method" }, { type: "run" });
  assert.equal(run(s).kind, "throws");
  assert.ok(s.done.includes("silent"));
  s = go(s, { type: "fn", value: "options" }, { type: "run" });
  assert.ok(s.done.includes("refuse"));
  assert.equal(s.done.length, 4);
  assert.deepEqual(go(s, { type: "run" }), s);
  assert.deepEqual(go(s, { type: "reset" }), init());
});
