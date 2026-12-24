import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  LINES, PRESETS, derive, init, program, propText, source, step, verdict,
  type Action, type Mod, type Recipe, type State,
} from "../src/playgrounds/typescript-mapped-types/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("typescript-mapped-types: the compiler agrees with every type and every verdict (72 recipes)", () => {
  const mods: Mod[] = ["keep", "add", "remove"];
  const cases: { r: Recipe; added: boolean; src: string; from: number }[] = [];
  for (const ro of mods) for (const opt of mods) for (const val of ["same", "string"] as const)
    for (const deep of [false, true]) for (const added of [false, true]) {
      const r = { ro, opt, val, deep };
      const p = program(r, added);
      cases.push({ r, added, src: [p.head, ...LINES.map((l) => p.lines[l.id])].join("\n"), from: p.head.split("\n").length });
    }
  assert.equal(cases.length, 72);
  const opts: ts.CompilerOptions = { strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], types: [] };
  const names = cases.map((_, i) => `mapped${i}.ts`);
  const host = ts.createCompilerHost(opts);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (name, lang) => (names.includes(name) ? ts.createSourceFile(name, cases[names.indexOf(name)].src, lang) : read(name, lang));
  const prog = ts.createProgram(names, opts, host);
  cases.forEach((c, i) => {
    const file = prog.getSourceFile(names[i])!;
    const bad = new Map<number, string>();
    for (const d of [...prog.getSyntacticDiagnostics(file), ...prog.getSemanticDiagnostics(file)])
      bad.set(file.getLineAndCharacterOfPosition(d.start!).line, ts.flattenDiagnosticMessageText(d.messageText, " "));
    for (let l = 0; l < c.from; l++) assert.equal(bad.get(l), undefined, `${JSON.stringify(c.r)} head line ${l}: ${c.src}`);
    LINES.forEach((l, j) => assert.equal(!bad.has(c.from + j), verdict(l.id, c.r, c.added).ok, `${l.id} ${JSON.stringify(c.r)} added=${c.added}: ${bad.get(c.from + j)}`));
  });
});

test("typescript-mapped-types: a new field is in all three versions", () => {
  for (const p of PRESETS) {
    assert.ok(derive(p.recipe, source(true)).some((x) => x.key === "timeoutMs"), p.id);
    assert.ok(!derive(p.recipe, source(false)).some((x) => x.key === "timeoutMs"));
  }
});

test("typescript-mapped-types: the form asks for the new field and the patch does not", () => {
  const patch = go(init(), { type: "predict", value: "both" }, { type: "add", value: true });
  assert.ok(verdict("old", patch.recipe, true).ok);
  assert.ok(!patch.revealed);
  assert.deepEqual(patch.done, ["reach"]);
  const form = go(patch, { type: "preset", id: "form" });
  assert.match(verdict("old", form.recipe, true).why, /timeoutMs/);
  assert.ok(form.revealed && form.done.includes("asks"));
  assert.equal(go(form, { type: "predict", value: "form" }).predict, "both", "locked after the reveal");
});

test("typescript-mapped-types: a view is read-only at the top level only", () => {
  const view = go(init(), { type: "preset", id: "view" });
  assert.ok(!verdict("write", view.recipe, false).ok);
  assert.ok(verdict("nestedWrite", view.recipe, false).ok);
  assert.ok(view.done.includes("shallow"));
  assert.ok(!verdict("nestedWrite", { ...view.recipe, deep: true }, false).ok);
});

test("typescript-mapped-types: a deep patch accepts one nested field", () => {
  const s = init();
  assert.match(verdict("nestedPatch", s.recipe, false).why, /backoffMs/);
  assert.ok(go(s, { type: "part", part: { deep: true } }).done.includes("deep"));
});

test("typescript-mapped-types: modifiers of the source are kept unless you change them", () => {
  const form = derive(PRESETS[2].recipe, source(false)).map(propText);
  assert.deepEqual(form, ["readonly id: string", "url: string", "note?: string", "retry: string"]);
  assert.deepEqual(derive({ ...PRESETS[2].recipe, ro: "remove", opt: "remove" }, source(false)).map(propText).slice(0, 3), ["id: string", "url: string", "note: string"]);
  assert.deepEqual(go(init(), { type: "add", value: true }, { type: "reset" }), init());
});
