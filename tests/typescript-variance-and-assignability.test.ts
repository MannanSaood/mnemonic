import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  CRASH, SLOTS, SWAPS, SWAP_LINE, accepts, crashes, foundHoles, holes, init, keyOf, revealed, source, step, verdict,
  type Action, type Case, type State,
} from "../src/playgrounds/typescript-variance-and-assignability/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("typescript-variance: the verdicts agree with the compiler, with the flag on and off", () => {
  for (const strict of [true, false]) {
    const cases = SLOTS.flatMap((slot) => SWAPS.map((swap): Case => ({ slot, swap, strict })));
    const opts: ts.CompilerOptions = { strict: true, strictFunctionTypes: strict, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], types: [] };
    const names = cases.map((_, i) => `var${i}.ts`);
    const host = ts.createCompilerHost(opts);
    const read = host.getSourceFile.bind(host);
    host.getSourceFile = (name, lang) => (names.includes(name) ? ts.createSourceFile(name, source(cases[names.indexOf(name)]), lang) : read(name, lang));
    const program = ts.createProgram(names, opts, host);
    cases.forEach((c, i) => {
      const file = program.getSourceFile(names[i])!;
      const lines = [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)]
        .map((d) => file.getLineAndCharacterOfPosition(d.start!).line + 1);
      assert.deepEqual(lines, accepts(c) ? [] : [SWAP_LINE], keyOf(c));
    });
  }
});

test("typescript-variance: the emitted program crashes exactly where the model says", () => {
  for (const slot of SLOTS) for (const swap of SWAPS) {
    const js = ts.transpileModule(source({ slot, swap, strict: true }).replace("export {};", ""), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    let message: string | null = null;
    try { new Function(js)(); } catch (e) { message = (e as Error).message; }
    assert.equal(message, crashes({ slot, swap }) ? CRASH : null, `${slot} ${swap}`);
  }
});

test("typescript-variance: two holes with the flag, three without", () => {
  assert.deepEqual(holes(true).map(keyOf), ["list/cardsForAll/on", "method/cardsForAll/on"]);
  assert.deepEqual(holes(false).map(keyOf), ["list/cardsForAll/off", "property/cardsForAll/off", "method/cardsForAll/off"]);
});

test("typescript-variance: the compiler never refuses a swap that would have worked", () => {
  for (const strict of [true, false]) for (const slot of SLOTS) for (const swap of SWAPS)
    assert.notEqual(verdict({ slot, swap, strict }), "overcautious");
});

test("typescript-variance: playing the scenarios finds every hole", () => {
  let s = go(init(), { type: "predict", value: "refused" }, { type: "run" });
  assert.ok(revealed(s));
  assert.equal(verdict(s), "hole");
  assert.equal(go(s, { type: "predict", value: "crash" }).predict, "refused", "locked after the reveal");
  s = go(s, { type: "slot", value: "readonly" }, { type: "run" });
  assert.equal(verdict(s), "good");
  assert.ok(s.done.includes("safe"));
  s = go(s, { type: "slot", value: "property" }, { type: "run" });
  assert.equal(verdict(s), "caught");
  s = go(s, { type: "slot", value: "method" }, { type: "run" });
  assert.equal(verdict(s), "hole");
  assert.equal(foundHoles(s, true).length, 2);
  assert.ok(s.done.includes("holes") && !s.done.includes("flag"));
  s = go(s, { type: "strict", value: false }, { type: "slot", value: "property" }, { type: "run" });
  assert.equal(verdict(s), "hole");
  assert.ok(s.done.includes("flag"));
  s = go(s, { type: "swap", value: "allForCards" }, { type: "run" });
  assert.equal(verdict(s), "good");
  assert.ok(s.done.includes("wide"));
  assert.deepEqual(go(s, { type: "run" }), s, "a second run changes nothing");
  assert.deepEqual(go(s, { type: "reset" }), init());
});
