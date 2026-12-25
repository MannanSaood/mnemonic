import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  HANDINGS, LINES, TYPINGS, count, everyone, init, outcome, program, step,
  type Action, type LineId, type Outcome, type Setup, type State,
} from "../src/playgrounds/typescript-readonly-and-immutability/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const js = (src: string) => ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;

test("typescript-readonly-and-immutability: compiler and running code agree with every outcome (48 cases)", () => {
  const cases: { id: LineId; s: Setup; src: string }[] = [];
  for (const t of TYPINGS) for (const h of HANDINGS) for (const l of LINES) {
    const s = { typing: t.id, handing: h.id };
    cases.push({ id: l.id, s, src: program(l.id, s) });
  }
  assert.equal(cases.length, 48);
  const opts: ts.CompilerOptions = { strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], types: [], moduleDetection: ts.ModuleDetectionKind.Force, module: ts.ModuleKind.ESNext };
  const names = cases.map((_, i) => `ro${i}.ts`);
  const host = ts.createCompilerHost(opts);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (n, o) => (names.includes(n) ? ts.createSourceFile(n, cases[names.indexOf(n)].src, o) : read(n, o));
  const prog = ts.createProgram(names, opts, host);
  cases.forEach((c, i) => {
    const file = prog.getSourceFile(names[i])!;
    const errs = [...prog.getSyntacticDiagnostics(file), ...prog.getSemanticDiagnostics(file)];
    const want = outcome(c.id, c.s);
    const at = `${c.id} ${JSON.stringify(c.s)}`;
    if (errs.length) {
      assert.equal(want.result, "compile", at);
      assert.equal(errs.length, 1);
      assert.equal(ts.flattenDiagnosticMessageText(errs[0].messageText, " "), want.why, at);
      return;
    }
    let got: Outcome;
    try {
      const r = new Function(`"use strict"; ${js(c.src)}; return { raw, plan };`)() as { raw: { seats: number; features: string[] }; plan: unknown };
      const fresh = { seats: 10, features: ["export", "api"] };
      got = JSON.stringify(r.raw) !== JSON.stringify(fresh) ? "all" : "own";
      if (got === "own") assert.notDeepEqual(r.plan, fresh, at);
    } catch (e) { assert.ok(e instanceof TypeError, String(e)); got = "throws"; }
    assert.equal(got, want.result, at);
  });
});

test("typescript-readonly-and-immutability: readonly fields stop one line of four", () => {
  const s = go(init(), { type: "predict", value: "compile" }, { type: "runAll" });
  assert.deepEqual([count(s, "compile"), count(s, "all")], [1, 3]);
  assert.deepEqual(everyone(s), { seats: 500, features: ["export", "api", "sso", "sso"] });
  assert.ok(s.revealed && s.done.includes("leak"));
  assert.equal(go(s, { type: "predict", value: "all" }).predict, "compile");
});

test("typescript-readonly-and-immutability: the strictest type leaves the helper and the loader", () => {
  const s = go(init(), { type: "runAll" }, { type: "set", part: { typing: "deep" } });
  assert.deepEqual([count(s, "compile"), count(s, "all")], [2, 2]);
  assert.ok(s.done.includes("typed"));
});

test("typescript-readonly-and-immutability: copies protect callers, and the loader still reaches everybody", () => {
  const s = go(init(), { type: "set", part: { handing: "copy", typing: "none" } }, { type: "runAll" });
  assert.deepEqual([count(s, "own"), count(s, "all")], [3, 1]);
});

test("typescript-readonly-and-immutability: freezing one level leaves the list open, freezing both closes it", () => {
  const outer = go(init(), { type: "set", part: { handing: "outer" } }, { type: "runAll" });
  assert.equal(count(outer, "all"), 2);
  assert.ok(!outer.done.includes("closed"));
  const s = go(outer, { type: "set", part: { handing: "frozen" } });
  assert.equal(count(s, "all"), 0);
  assert.ok(s.done.includes("closed") && !s.done.includes("early"));
  const best = go(s, { type: "set", part: { typing: "deep" } });
  assert.ok(best.done.includes("early"));
  assert.deepEqual(everyone(best), { seats: 10, features: ["export", "api"] });
  assert.deepEqual(go(best, { type: "reset" }), init());
});
