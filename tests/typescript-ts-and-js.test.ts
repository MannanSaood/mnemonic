import { test } from "node:test";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import ts from "typescript";
import {
  FAILURES, RUNNERS, WAYS, checker, init, output, revealed, right, run, source, step, thrown,
  type Action, type State,
} from "../src/playgrounds/typescript-ts-and-js/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const squash = (code: string) => code.replace(/\s+/g, "").replace(/export\{\};?/g, "");
const compile = (code: string) => ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const strip = (nodeModule as unknown as { stripTypeScriptTypes?: (code: string) => string }).stripTypeScriptTypes;

test("typescript-ts-and-js: the checker says what the model says", () => {
  const opts: ts.CompilerOptions = { strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], types: [], moduleDetection: ts.ModuleDetectionKind.Force };
  const names = WAYS.map((w) => `erase-${w}.ts`);
  const host = ts.createCompilerHost(opts);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (name, lang) => (names.includes(name) ? ts.createSourceFile(name, source(WAYS[names.indexOf(name)]), lang) : read(name, lang));
  const program = ts.createProgram(names, opts, host);
  WAYS.forEach((w, i) => {
    const found = program.getSemanticDiagnostics(program.getSourceFile(names[i])!).map((d) => ts.flattenDiagnosticMessageText(d.messageText, " "));
    assert.deepEqual(found, checker(w), w);
  });
});

test("typescript-ts-and-js: tsc emits what the model shows, also for the file with an error", () => {
  for (const w of WAYS) assert.equal(squash(compile(source(w))), squash(output(w, "tsc")!.join("\n")), w);
});

test("typescript-ts-and-js: Node strips what the model shows and refuses the short form", { skip: !strip }, () => {
  for (const w of WAYS) {
    const js = output(w, "strip");
    if (js) assert.equal(squash(strip!(source(w))), squash(js.join("\n")), w);
    else assert.throws(() => strip!(source(w)), /parameter property is not supported in strip-only mode/);
  }
});

test("typescript-ts-and-js: running the output gives the waits of the model", () => {
  for (const way of WAYS) for (const failure of FAILURES) {
    const o = run({ way, runner: "tsc", failure });
    const call = new Function("attempt", `${compile(source(way))}\nreturn waitMs(${thrown(way, failure)}, attempt);`);
    if (o.kind === "throws") assert.throws(() => call(1), { name: "ReferenceError", message: o.message });
    else if (o.kind === "waits") assert.deepEqual([1, 2, 3, 4, 5].map((n) => call(n)), o.ms, `${way} ${failure}`);
    else assert.fail(way);
  }
});

test("typescript-ts-and-js: only the property and the written-out class are right everywhere", () => {
  const always = WAYS.filter((way) => RUNNERS.every((runner) => FAILURES.every((failure) => right({ way, runner, failure }))));
  assert.deepEqual(always, ["property", "class"]);
});

test("typescript-ts-and-js: playing the scenarios", () => {
  let s = go(init(), { type: "predict", value: "throws" }, { type: "run" });
  assert.ok(revealed(s) && s.cut && !right(s));
  assert.ok(s.done.includes("silent"));
  assert.equal(go(s, { type: "predict", value: "none" }).predict, "throws", "locked after the reveal");
  s = go(s, { type: "way", value: "interface" }, { type: "run" });
  assert.ok(s.done.includes("anyway"));
  s = go(s, { type: "way", value: "class" }, { type: "run" }, { type: "failure", value: "limited" }, { type: "run" });
  assert.ok(right(s) && !s.done.includes("both"));
  s = go(s, { type: "runner", value: "strip" }, { type: "run" });
  assert.ok(right(s) && s.done.includes("both"));
  s = go(s, { type: "way", value: "short" }, { type: "run" });
  assert.equal(run(s).kind, "refused");
  s = go(s, { type: "runner", value: "tsc" }, { type: "run" });
  assert.ok(right(s) && s.done.includes("one"));
  assert.deepEqual(go(s, { type: "run" }), s, "a second run changes nothing");
  assert.deepEqual(go(s, { type: "reset" }), init());
});
