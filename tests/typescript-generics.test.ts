import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  BODY_LINE, CALL_IDS, CALL_LINE, START, bodyError, callError, init, link, runtime, score, source, step, verdict,
  type Action, type Constraint, type Param, type Returns, type Signature, type State, type TypeArgs,
} from "../src/playgrounds/typescript-generics/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);

/** Error messages by 1-based line for each program, from the real compiler. */
function compile(sources: string[]): Map<number, string[]>[] {
  const opts: ts.CompilerOptions = { strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], types: [] };
  const host = ts.createCompilerHost(opts);
  const read = host.getSourceFile.bind(host);
  const names = sources.map((_, i) => `sig${i}.ts`);
  host.getSourceFile = (name, lang) => (names.includes(name) ? ts.createSourceFile(name, sources[names.indexOf(name)], lang) : read(name, lang));
  const program = ts.createProgram(names, opts, host);
  return names.map((n) => {
    const file = program.getSourceFile(n)!;
    const out = new Map<number, string[]>();
    for (const d of [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)]) {
      const line = file.getLineAndCharacterOfPosition(d.start!).line + 1;
      out.set(line, [...(out.get(line) ?? []), ts.flattenDiagnosticMessageText(d.messageText, "\n")]);
    }
    return out;
  });
}

const all: Signature[] = [];
for (const param of ["any", "unknown", "T"] as Param[])
  for (const returns of ["any", "unknown", "T"] as Returns[])
    for (const constraint of ["none", "id", "Invoice"] as Constraint[])
      for (const args of ["inferred", "written"] as TypeArgs[]) all.push({ param, returns, constraint, args });

test("typescript-generics: the rules agree with the TypeScript compiler for all 54 signatures", () => {
  const compiled = compile(all.map(source));
  for (const [i, s] of all.entries()) {
    const real = compiled[i];
    const at = JSON.stringify(s);
    const same = (line: number, mine: string | null) => {
      const theirs = real.get(line)?.join(" | ") ?? null;
      assert.equal(mine === null, theirs === null, `${at} line ${line}: model ${mine}, compiler ${theirs}`);
      if (mine) assert.ok(theirs!.includes(mine.replace(/\.$/, "")), `${at} line ${line}: model ${mine}, compiler ${theirs}`);
    };
    same(BODY_LINE, bodyError(s));
    CALL_IDS.forEach((id, n) => same(CALL_LINE + n, callError(s, id)));
    for (const line of real.keys()) assert.ok(line === BODY_LINE || line >= CALL_LINE, `${at}: unexpected error on line ${line}`);
  }
});

test("typescript-generics: any lets both bugs through, and they give undefined at run time", () => {
  assert.deepEqual(score(START), { caught: 0, missed: 2, falseAlarms: 0, body: false });
  assert.equal(runtime("invoices"), 4900);
  assert.equal(runtime("credits"), 1200);
  assert.equal(runtime("creditsBug"), undefined);
  assert.equal(runtime("ratesBug"), undefined);
});

test("typescript-generics: unknown on the way out blocks the good callers too", () => {
  assert.equal(score({ ...START, returns: "unknown" }).falseAlarms, 2);
});

test("typescript-generics: T on both sides without a constraint fails in the body", () => {
  const s = go(init(), { type: "param", value: "T" }, { type: "returns", value: "T" });
  assert.equal(link(s.sig), "linked");
  assert.match(bodyError(s.sig)!, /'id' does not exist on type 'T'/);
  assert.equal(verdict(s.sig, "ratesBug"), "missed");
});

test("typescript-generics: the smallest constraint is the only perfect inferred signature", () => {
  const s = go(init(), { type: "param", value: "T" }, { type: "returns", value: "T" }, { type: "constraint", value: "id" });
  assert.deepEqual(score(s.sig), { caught: 2, missed: 0, falseAlarms: 0, body: false });
  assert.ok(s.done.includes("perfect"));
  const perfect = all.filter((x) => x.args === "inferred").filter((x) => { const r = score(x); return r.caught === 2 && !r.falseAlarms && !r.body; });
  assert.deepEqual(new Set(perfect.map((x) => `${link(x)} ${x.constraint}`)), new Set(["linked id"]));
});

test("typescript-generics: T in the return only believes whatever the caller writes", () => {
  const s = go(init(), { type: "predict", value: "error" }, { type: "returns", value: "T" }, { type: "args", value: "written" });
  assert.ok(s.done.includes("disguise"));
  assert.deepEqual(score(s.sig), { caught: 0, missed: 2, falseAlarms: 0, body: false });
  assert.equal(verdict({ ...s.sig, param: "T" }, "creditsBug"), "caught");
  assert.equal(go(s, { type: "predict", value: "silent" }).predict, "error", "the prediction is locked after the reveal");
});

test("typescript-generics: a constraint that asks too much rejects a correct caller", () => {
  const s = go(init(), { type: "param", value: "T" }, { type: "returns", value: "T" }, { type: "constraint", value: "Invoice" });
  assert.equal(verdict(s.sig, "credits"), "falseAlarm");
  assert.ok(s.done.includes("greedy"));
  assert.deepEqual(go(s, { type: "reset" }), init());
});

test("typescript-generics: T used once gives the caller nothing", () => {
  const once: Signature = { param: "T", returns: "any", constraint: "id", args: "inferred" };
  assert.equal(link(once), "input");
  assert.equal(verdict(once, "creditsBug"), "missed");
});
