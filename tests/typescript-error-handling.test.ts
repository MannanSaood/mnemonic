import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  CALLERS, EVENTS, compileError, errorsIn, init, outcome, program, step,
  type Action, type CallerId, type Setup, type State, type Style,
} from "../src/playgrounds/typescript-error-handling/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const js = (src: string) => ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;

test("typescript-error-handling: compiler and running code agree with every outcome", () => {
  const cases: { s: Setup; src: string; at: Record<CallerId, [number, number]>; head: number }[] = [];
  for (const style of ["throw", "null", "result"] as Style[]) for (const added of [false, true]) for (const handled of [false, true]) for (const texted of added ? [false, true] : [false]) {
    const s = { style, added, handled, texted };
    const p = program(s);
    let src = p.head;
    const head = src.split("\n").length;
    const at = {} as Record<CallerId, [number, number]>;
    for (const c of CALLERS) { const from = src.split("\n").length; src += `\n${p.callers[c.id]}`; at[c.id] = [from, src.split("\n").length - 1]; }
    cases.push({ s, src, at, head });
  }
  const opts: ts.CompilerOptions = { strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], types: [], moduleDetection: ts.ModuleDetectionKind.Force, module: ts.ModuleKind.ESNext };
  const names = cases.map((_, i) => `errs${i}.ts`);
  const host = ts.createCompilerHost(opts);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (name, o) => (names.includes(name) ? ts.createSourceFile(name, cases[names.indexOf(name)].src, o) : read(name, o));
  const prog = ts.createProgram(names, opts, host);
  cases.forEach((c, i) => {
    const file = prog.getSourceFile(names[i])!;
    const found = [...prog.getSyntacticDiagnostics(file), ...prog.getSemanticDiagnostics(file)]
      .map((d) => ({ line: file.getLineAndCharacterOfPosition(d.start!).line, text: ts.flattenDiagnosticMessageText(d.messageText, "\n") }));
    assert.deepEqual(found.filter((f) => f.line < c.head), [], JSON.stringify(c.s));
    for (const { id } of CALLERS) {
      const errs = found.filter((f) => f.line >= c.at[id][0] && f.line <= c.at[id][1]);
      const said = compileError(id, c.s);
      assert.equal(errs.length > 0, said !== null, `${id} ${JSON.stringify(c.s)}: ${errs[0]?.text}`);
      if (said) { const start = said.split("'{ ok: false")[0]; assert.ok(errs[0].text.includes(start), `${errs[0].text} vs ${said}`); continue; }
      const run = new Function("code", `${js(c.src)}; return ${id}(code);`) as (code: string) => string;
      for (const e of EVENTS) {
        if (e.id === "used" && !c.s.added) continue;
        let got: string | null;
        try { got = run(e.code); } catch (x) { got = null; if (e.id === "bug") assert.equal((x as Error).name, "TypeError"); }
        assert.equal(got, outcome(id, c.s, e.id).answer, `${id} ${e.id} ${JSON.stringify(c.s)}`);
      }
    }
  });
});

test("typescript-error-handling: a new throw changes no caller", () => {
  const s = go(init(), { type: "predict", value: "1" }, { type: "add", value: true });
  assert.deepEqual(errorsIn(s), []);
  assert.equal(s.event, "used");
  assert.equal(outcome("support", s, s.event).tone, "crash");
  assert.ok(s.revealed && s.done.includes("quiet"));
  assert.equal(go(s, { type: "predict", value: "0" }).predict, "1", "locked after the reveal");
});

test("typescript-error-handling: a new reason in the result names two callers", () => {
  const s = go(init(), { type: "add", value: true }, { type: "style", value: "result" });
  assert.deepEqual(errorsIn(s), ["checkout", "support"]);
  assert.ok(s.done.includes("list"));
  const f = go(s, { type: "fix" });
  assert.deepEqual(errorsIn(f), []);
  assert.equal(outcome("checkout", f, "used").answer, "You have used this code already.");
  assert.equal(outcome("renewal", f, "used").tone, "lost");
  assert.ok(f.done.includes("ignored"));
});

test("typescript-error-handling: fixing first and adding later asks for the new text only", () => {
  const s = go(init(), { type: "style", value: "result" }, { type: "fix" }, { type: "add", value: true });
  assert.deepEqual(errorsIn(s), ["checkout"]);
});

test("typescript-error-handling: null names the caller that forgot, and not the new reason", () => {
  const s = go(init(), { type: "style", value: "null" });
  assert.deepEqual(errorsIn(s), ["support"]);
  assert.deepEqual(errorsIn(go(s, { type: "fix" }, { type: "add", value: true })), []);
});

test("typescript-error-handling: a catch around the call hides a bug", () => {
  const s = go(init(), { type: "event", value: "bug" });
  assert.equal(outcome("checkout", s, "bug").tone, "hidden");
  assert.ok(s.done.includes("mask"));
  const r = go(s, { type: "style", value: "result" });
  assert.equal(outcome("checkout", r, "bug").tone, "reported");
});

test("typescript-error-handling: the used code needs the new rule, and reset starts over", () => {
  const s = go(init(), { type: "event", value: "used" });
  assert.equal(s.event, "expired");
  const back = go(init(), { type: "add", value: true }, { type: "add", value: false });
  assert.equal(back.event, "expired");
  assert.deepEqual(go(back, { type: "reset" }), init());
});
