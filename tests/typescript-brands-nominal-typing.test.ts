import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  ATTEMPTS, count, doorJs, init, outcome, program, step,
  type Action, type AttemptId, type Outcome, type Setup, type State,
} from "../src/playgrounds/typescript-brands-nominal-typing/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const js = (src: string) => ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;

test("typescript-brands-nominal-typing: compiler and running code agree with every outcome (40 cases)", () => {
  const cases: { id: AttemptId; s: Setup; src: string }[] = [];
  for (const brand of [false, true]) for (const parse of [false, true]) for (const prefix of [false, true])
    for (const a of ATTEMPTS) { const s = { brand, parse, prefix }; cases.push({ id: a.id, s, src: program(a.id, s) }); }
  assert.equal(cases.length, 40);
  const opts: ts.CompilerOptions = { strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], types: [], moduleDetection: ts.ModuleDetectionKind.Force, module: ts.ModuleKind.ESNext };
  const names = cases.map((_, i) => `brand${i}.ts`);
  const host = ts.createCompilerHost(opts);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (name, o) => (names.includes(name) ? ts.createSourceFile(name, cases[names.indexOf(name)].src, o) : read(name, o));
  const prog = ts.createProgram(names, opts, host);
  cases.forEach((c, i) => {
    const file = prog.getSourceFile(names[i])!;
    const errs = [...prog.getSyntacticDiagnostics(file), ...prog.getSemanticDiagnostics(file)];
    const callLine = c.src.split("\n").findIndex((l) => l === `${ATTEMPTS.find((a) => a.id === c.id)!.code};`);
    for (const d of errs) assert.equal(file.getLineAndCharacterOfPosition(d.start!).line, callLine, ts.flattenDiagnosticMessageText(d.messageText, " "));
    let got: Outcome;
    if (errs.length) got = "compile";
    else {
      try {
        const r = new Function(`${js(c.src)}; return { rows, want };`)() as { rows: string[]; want: string };
        assert.notDeepEqual(r.rows, [r.want]);
        got = "wrong";
      } catch (e) { assert.match((e as Error).message, /^not a (user|workspace) id/); got = "stopped"; }
    }
    assert.equal(got, outcome(c.id, c.s).result, `${c.id} ${JSON.stringify(c.s)}`);
  });
});

test("typescript-brands-nominal-typing: a branded import with as stores a wrong row", () => {
  const s = go(init(), { type: "predict", value: "compile" }, { type: "try", id: "columns" });
  assert.equal(count(s, "wrong"), 1);
  assert.ok(s.revealed && s.done.includes("claim"));
  assert.equal(go(s, { type: "predict", value: "wrong" }).predict, "compile", "locked after the reveal");
});

test("typescript-brands-nominal-typing: brand plus check leaves one wrong row of five", () => {
  const s = go(init(), { type: "tryAll" }, { type: "set", part: { parse: true } });
  assert.deepEqual([count(s, "compile"), count(s, "stopped"), count(s, "wrong")], [2, 2, 1]);
  assert.ok(s.done.includes("best"));
});

test("typescript-brands-nominal-typing: bare UUIDs get swapped columns past the check", () => {
  const s = go(init(), { type: "set", part: { parse: true, prefix: false } }, { type: "try", id: "columns" }, { type: "try", id: "junk" });
  assert.deepEqual([count(s, "stopped"), count(s, "wrong")], [1, 1]);
  assert.ok(s.done.includes("limit"));
});

test("typescript-brands-nominal-typing: a check without brands can be bypassed", () => {
  const s = go(init(), { type: "set", part: { parse: true, brand: false } }, { type: "try", id: "raw" });
  assert.equal(count(s, "wrong"), 1);
  assert.ok(s.done.includes("split"));
  assert.deepEqual(go(s, { type: "reset" }), init());
});

test("typescript-brands-nominal-typing: the running code is the same with and without brands", () => {
  for (const parse of [false, true]) {
    const a = doorJs({ brand: true, parse, prefix: true });
    assert.equal(a, doorJs({ brand: false, parse, prefix: true }));
    assert.ok(!a.includes("as UserId"));
  }
});
