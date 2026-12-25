import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import {
  APP, FORMS, SHAPE, SHAPES, count, init, left, step, verdict,
  type Action, type State,
} from "../src/playgrounds/typescript-modules-and-declarations/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mnemonic-decl-"));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const put = (name: string, text: string) => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
put("package.json", '{ "type": "module" }');

const OPTS: ts.CompilerOptions = { strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, lib: ["lib.es2022.d.ts"], types: [] };
function tsc(files: string[], extra: ts.CompilerOptions = {}): string[][] {
  const program = ts.createProgram(files, { ...OPTS, ...extra });
  return files.map((f) => ts.getPreEmitDiagnostics(program, program.getSourceFile(f)).map((d) => `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`));
}

test("typescript-modules-and-declarations: tsc judges the call by the .d.ts file and ignores tax.js", () => {
  const files = SHAPES.map((d) => {
    // The JavaScript next to it has another shape on purpose.
    put(`check-${d}/tax.js`, SHAPE[d === "number" ? "null" : "number"].js);
    put(`check-${d}/tax.d.ts`, SHAPE[d].dts);
    return put(`check-${d}/billing.ts`, APP);
  });
  assert.deepEqual(tsc(files), SHAPES.map((d) => (SHAPE[d].error ? [SHAPE[d].error] : [])));
});

test("typescript-modules-and-declarations: Node.js runs tax.js and gives the results shown", async () => {
  for (const c of SHAPES) {
    put(`run-${c}/tax.js`, SHAPE[c].js);
    const app = put(`run-${c}/billing.js`, ts.transpileModule(APP, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText);
    if (c === "renamed") await assert.rejects(import(pathToFileURL(app).href), { name: "SyntaxError", message: SHAPE[c].run });
    else assert.equal(String((await import(pathToFileURL(app).href)).total(10000, "CH")), SHAPE[c].run);
  }
});

test("typescript-modules-and-declarations: what is left of each import line", async () => {
  const dts = "export type Rate = number;";
  put("form/tax.js", "export function rateFor() { return 0.19; }");
  put("form/tax.d.ts", dts);
  const body = "\nexport const r: Rate = 0.19;\n";
  for (const f of FORMS) {
    const importLine = (js: string) => js.split("\n").find((l) => l.startsWith("import"))?.replace(/\{\s+/g, (m) => (/\{\s+\}/.test(js) ? "{" : m)).trim() ?? null;
    const emit = (v: boolean) => importLine(ts.transpileModule(f.text + body, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, verbatimModuleSyntax: v } }).outputText);
    assert.equal(emit(false), left(f.id, "tsc").output);
    const file = put(`form/${f.id}.ts`, f.text + body);
    const [errs] = tsc([file], { verbatimModuleSyntax: true });
    assert.deepEqual(errs, left(f.id, "verbatim").error ? [left(f.id, "verbatim").error] : []);
    if (!errs.length) assert.equal(emit(true), left(f.id, "verbatim").output);
    const stripped = stripTypeScriptTypes(f.text + body);
    assert.equal(importLine(stripped), left(f.id, "node").output);
    const run = import(pathToFileURL(put(`form/${f.id}.js`, stripped)).href);
    if (left(f.id, "node").error) await assert.rejects(run, { message: left(f.id, "node").error! });
    else assert.equal((await run).r, 0.19);
  }
});

test("typescript-modules-and-declarations: scenario 1, the code changes and the promise does not", () => {
  const s = go(init(), { type: "predict", value: "app" }, { type: "code", value: "null" }, { type: "release" });
  assert.equal(s.last!.verdict, "broken");
  assert.ok(s.revealed && s.done.includes("silent"));
  assert.equal(go(s, { type: "predict", value: "nothing" }).predict, "app", "locked after the reveal");
});

test("typescript-modules-and-declarations: scenario 2, a true declaration stops the release, a false one can block good code", () => {
  const s = go(init(), { type: "code", value: "null" }, { type: "decl", value: "null" }, { type: "release" });
  assert.equal(s.last!.verdict, "stopped");
  const t = go(s, { type: "code", value: "number" }, { type: "release" });
  assert.equal(t.last!.verdict, "alarm");
  assert.ok(t.done.includes("alarm"));
  assert.deepEqual([count(t, "stopped"), count(t, "alarm"), count(t, "broken")], [1, 1, 0]);
});

test("typescript-modules-and-declarations: scenario 3, a generated declaration never lies", () => {
  let s = go(init(), { type: "generated", value: true });
  for (const c of SHAPES) {
    s = go(s, { type: "code", value: c }, { type: "release" });
    assert.equal(s.decl, c);
    assert.equal(s.last!.verdict, c === "number" ? "works" : "stopped");
  }
  assert.equal(go(s, { type: "decl", value: "number" }).decl, "renamed", "it cannot be edited by hand");
  assert.ok(s.done.includes("generated"));
});

test("typescript-modules-and-declarations: all pairs and reset", () => {
  for (const c of SHAPES) for (const d of SHAPES)
    assert.equal(verdict(c, d), d === "number" ? (c === "number" ? "works" : "broken") : c === "number" ? "alarm" : "stopped");
  const s = go(init(), { type: "form", value: "type" });
  assert.ok(s.done.includes("import"));
  assert.deepEqual(go(s, { type: "reset" }), init());
});
