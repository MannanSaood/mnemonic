import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  BUG, BUGS, FLAGS, STRICT, errorText, errors, init, openBugs, reported, source, step,
  type Action, type BugId, type Flags, type State,
} from "../src/playgrounds/typescript-tooling-and-tsconfig/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const libs = new Map<string, ts.SourceFile | undefined>();

function tsc(text: string, extra: ts.CompilerOptions): string[] {
  const opts: ts.CompilerOptions = { noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, lib: ["lib.es2022.d.ts"], types: [], strict: false, ...extra };
  const host = ts.createCompilerHost(opts);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (name, lang) => {
    if (name === "billing.ts") return ts.createSourceFile(name, text, lang);
    if (!libs.has(name)) libs.set(name, read(name, lang));
    return libs.get(name);
  };
  return ts.getPreEmitDiagnostics(ts.createProgram(["billing.ts"], opts, host))
    .map((d) => `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`);
}

/** What a tool that only strips types makes of the file. */
function load(fixed: BugId[]): Record<string, (x: unknown) => unknown> {
  const js = ts.transpileModule(source(fixed), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  new Function("exports", js)(exports);
  return exports;
}
const INVOICE = { id: "inv-204", cents: 4900, fee: "30", email: null };
const CALL: Record<BugId, [string, unknown]> = { fee: ["amount", INVOICE], email: ["address", INVOICE], title: ["title", INVOICE], retry: ["status", INVOICE], oldest: ["oldest", []] };

test("typescript-tooling-and-tsconfig: tsc reports exactly these errors for all 16 settings", () => {
  for (let bits = 0; bits < 16; bits++) {
    const flags = Object.fromEntries(FLAGS.map((f, i) => [f, !!(bits & (1 << i))])) as Flags;
    assert.deepEqual(tsc(source([]), flags), BUGS.filter((b) => reported(b, flags)).map((b) => errorText(b, flags)), JSON.stringify(flags));
  }
});

test("typescript-tooling-and-tsconfig: strict finds four, the lookup needs its own option, the fixed file is clean", () => {
  assert.deepEqual(tsc(source([]), { strict: true }), BUGS.slice(0, 4).map((b) => `${BUG[b].code}: ${BUG[b].message}`));
  assert.equal(tsc(source([]), { strict: true, noUncheckedIndexedAccess: true }).length, 5);
  assert.deepEqual(tsc(source(BUGS), { strict: true, noUncheckedIndexedAccess: true }), []);
});

test("typescript-tooling-and-tsconfig: the stripped code behaves as shown", () => {
  const bad = load([]), good = load(BUGS);
  for (const b of BUGS) {
    const [fn, arg] = CALL[b];
    if (BUG[b].crash) assert.throws(() => bad[fn](arg), { name: "TypeError", message: BUG[b].live });
  }
  assert.equal(bad.amount(INVOICE), "490030");
  assert.deepEqual(BUGS.map((b) => good[CALL[b][0]](CALL[b][1])), [4930, "print", "INV-204", "gateway timeout", "none"]);
});

test("typescript-tooling-and-tsconfig: scenario 1 and 2, stripping passes everything, with strict too", () => {
  const s = go(init(), { type: "predict", value: "stops" }, { type: "ship" });
  assert.deepEqual(s.ship, { stopped: false, errors: [], live: BUGS, checked: false });
  assert.ok(s.revealed && s.done.includes("strip"));
  const t = go(s, { type: "strict" }, { type: "ship" });
  assert.equal(t.ship!.live.length, 5);
  assert.ok(t.done.includes("useless"));
});

test("typescript-tooling-and-tsconfig: scenario 3 and 4, strict leaves one, the lookup option finds it", () => {
  const s = go(init(), { type: "tsc", value: true }, { type: "ship" });
  assert.deepEqual(s.ship!.errors, ["fee"]);
  const strict = go(s, { type: "strict" }, { type: "ship" });
  assert.equal(strict.ship!.errors.length, 4);
  const gap = go(strict, { type: "fix" }, { type: "ship" });
  assert.equal(gap.ship!.stopped, false);
  assert.deepEqual(gap.ship!.live, ["oldest"]);
  assert.ok(gap.done.includes("strictgap"));
  const seen = go(gap, { type: "flag", flag: "noUncheckedIndexedAccess" }, { type: "ship" });
  assert.deepEqual(seen.ship!.errors, ["oldest"]);
  const clean = go(seen, { type: "fix" }, { type: "ship" });
  assert.deepEqual(clean.ship!.live, []);
  assert.ok(clean.done.includes("clean"));
  assert.deepEqual(openBugs(clean), []);
});

test("typescript-tooling-and-tsconfig: small rules", () => {
  const s = go(init(), { type: "flag", flag: "noUncheckedIndexedAccess" }, { type: "tsc", value: true });
  assert.deepEqual(errors(s), ["fee"], "no effect without strictNullChecks");
  const on = go(init(), { type: "strict" });
  assert.ok(STRICT.every((f) => on.flags[f]) && !on.flags.noUncheckedIndexedAccess);
  assert.ok(STRICT.every((f) => !go(on, { type: "strict" }).flags[f]));
  assert.deepEqual(go(on, { type: "fix" }).fixed, [], "nothing is reported while tsc does not run");
  assert.deepEqual(go(on, { type: "ship" }, { type: "reset" }), init());
});
