import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  FIRST_TRY, NET, TABLES, ask, buildError, builds, init, nans, program, step,
  type Action, type State, type TableId, type World,
} from "../src/playgrounds/typescript-index-signatures-and-records/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const js = (src: string) => ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
const WORLDS: World[] = [false, true].flatMap((offered) => [false, true].map((rated) => ({ offered, rated })));

function errors(sources: string[], flag: boolean): string[][] {
  const opts: ts.CompilerOptions = { strict: true, noEmit: true, noUncheckedIndexedAccess: flag, target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], types: [], moduleDetection: ts.ModuleDetectionKind.Force, module: ts.ModuleKind.ESNext };
  const names = sources.map((_, i) => `ix${i}.ts`);
  const host = ts.createCompilerHost(opts);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (n, o) => (names.includes(n) ? ts.createSourceFile(n, sources[names.indexOf(n)], o) : read(n, o));
  const prog = ts.createProgram(names, opts, host);
  return names.map((n) => {
    const file = prog.getSourceFile(n)!;
    return [...prog.getSyntacticDiagnostics(file), ...prog.getSemanticDiagnostics(file)].map((d) => ts.flattenDiagnosticMessageText(d.messageText, " "));
  });
}

test("typescript-index-signatures-and-records: the compiler says what the playground says", () => {
  for (const flag of [false, true]) {
    const ids = TABLES.map((t) => t.id).filter((id) => (id === "flag") === flag);
    const cases = ids.flatMap((id) => WORLDS.map((w) => ({ id, w })));
    const real = errors([...cases.map((c) => program(c.id, c.w)), ...ids.map((id) => program(id, { offered: false, rated: false }, true))], flag);
    cases.forEach((c, i) => {
      if (builds(c.id, c.w)) assert.deepEqual(real[i], [], `${c.id} ${JSON.stringify(c.w)}`);
      else { assert.equal(real[i].length, 1); assert.ok(real[i][0].startsWith(buildError(c.w))); }
    });
    ids.forEach((id: TableId, i) => {
      const got = real[cases.length + i], want = FIRST_TRY[id];
      if (want === null) assert.deepEqual(got, []);
      else assert.ok(got.length === 1 && got[0].startsWith(want), `${id}: ${got.join("; ")}`);
    });
  }
});

test("typescript-index-signatures-and-records: running each version gives the answers of the model", () => {
  for (const { id } of TABLES) for (const w of WORLDS) {
    if (!builds(id, w)) continue;
    const total = new Function(`${js(program(id, w))}; return total;`)() as (net: number, code: string) => number | null;
    for (const code of ["DE", "FR", "AT", "de", "XX", "constructor", "toString", "__proto__"]) {
      const got = total(NET, code), want = ask(id, code, w);
      const at = `${id} ${code} ${JSON.stringify(w)}`;
      if (want.kind === "total") assert.equal(got, want.total, at);
      else if (want.kind === "nan") assert.ok(Number.isNaN(got), at);
      else assert.equal(got, null, at);
    }
  }
});

test("typescript-index-signatures-and-records: a missing rate is NaN in the first table only", () => {
  const s = go(init(), { type: "predict", value: "throws" }, { type: "ask", code: "AT" });
  assert.deepEqual(TABLES.map((t) => ask(t.id, "AT", s).kind), ["nan", "refused", "refused", "refused"]);
  assert.ok(s.revealed && s.done.includes("nan"));
  assert.equal(go(s, { type: "predict", value: "nan" }).predict, "throws");
});

test("typescript-index-signatures-and-records: opening Austria stops one build, and the rate fixes it", () => {
  const s = go(init(), { type: "offer" });
  assert.deepEqual(TABLES.filter((t) => !builds(t.id, s)).map((t) => t.id), ["union"]);
  assert.ok(s.done.includes("build"));
  const t = go(s, { type: "rate" }, { type: "ask", code: "AT" });
  for (const { id } of TABLES) assert.deepEqual(ask(id, "AT", t), { kind: "total", total: 120 });
  assert.ok(t.done.includes("open"));
});

test("typescript-index-signatures-and-records: constructor gets past the check for undefined", () => {
  const s = go(init(), { type: "ask", code: "constructor" });
  assert.deepEqual(TABLES.map((t) => nans(t.id, s)), [1, 1, 0, 0]);
  assert.ok(s.done.includes("past"));
});

test("typescript-index-signatures-and-records: keys are trimmed, kept once and limited", () => {
  const s = go(init(), ...["a", "b", "c", "d", "e", "f", " f ", "  "].map((code): Action => ({ type: "ask", code })));
  assert.deepEqual(s.asked, ["f", "e", "d", "c", "b"]);
  assert.equal(go(s, { type: "draft", value: "x".repeat(40) }).draft.length, 16);
  assert.deepEqual(go(s, { type: "reset" }), init());
});
