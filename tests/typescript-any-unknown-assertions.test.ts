import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  HEADER, LINE_IDS, MESSAGES, blind, builds, errors, helpers, init, program, run, step, types,
  type Action, type Data, type LineId, type Note, type Setup, type Source, type State,
} from "../src/playgrounds/typescript-any-unknown-assertions/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);

const DECLARE = [
  "declare const message: string;",
  "declare function feeFor(currency: string): number;",
  "declare function money(cents: number): string;",
  "declare function send(to: string, text: string): void;",
  "declare function readPayoutJob(value: unknown): PayoutJob;",
];
const FIRST = HEADER.length + DECLARE.length + 1; // the line of `const job`

const setups: Setup[] = [];
for (const source of ["any", "unknown", "assert", "check"] as Source[])
  for (const note of ["none", "payout", "total"] as Note[])
    for (let bits = 0; bits < 32; bits++)
      setups.push({ source, note, data: "promised", broken: LINE_IDS.filter((_, i) => bits & (1 << i)) });

const opts: ts.CompilerOptions = { strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], types: [] };
const sources = setups.map((s) => [...HEADER, ...DECLARE, ...program(s), "export {};"].join("\n"));
const host = ts.createCompilerHost(opts);
const read = host.getSourceFile.bind(host);
const names = sources.map((_, i) => `any${i}.ts`);
host.getSourceFile = (name, lang) => (names.includes(name) ? ts.createSourceFile(name, sources[names.indexOf(name)], lang, true) : read(name, lang));
const compiled = ts.createProgram(names, opts, host);

test("typescript-any: errors agree with the TypeScript compiler for all 384 programs", () => {
  setups.forEach((s, i) => {
    const file = compiled.getSourceFile(names[i])!;
    const real = new Map<number, string>();
    for (const d of [...compiled.getSyntacticDiagnostics(file), ...compiled.getSemanticDiagnostics(file)])
      real.set(file.getLineAndCharacterOfPosition(d.start!).line + 1, ts.flattenDiagnosticMessageText(d.messageText, "\n"));
    const mine = errors(s);
    LINE_IDS.forEach((id, n) => {
      const theirs = real.get(FIRST + 1 + n) ?? null;
      const at = `${JSON.stringify(s)} ${id}: model ${mine[id]}, compiler ${theirs}`;
      assert.equal(mine[id] === null, theirs === null, at);
      if (theirs) assert.ok(theirs.includes(mine[id]!.replace(/\.$/, "")), at);
      real.delete(FIRST + 1 + n);
    });
    assert.equal(real.size, 0, `unexpected errors in ${JSON.stringify(s)}`);
  });
});

test("typescript-any: the shown types are the compiler's types", () => {
  const checker = compiled.getTypeChecker();
  setups.forEach((s, i) => {
    if (s.broken.length) return;
    const mine = types(s) as Record<string, string>;
    for (const st of compiled.getSourceFile(names[i])!.statements) {
      if (!ts.isVariableStatement(st)) continue;
      const d = st.declarationList.declarations[0];
      const name = d.name.getText();
      if (name in mine) assert.equal(checker.typeToString(checker.getTypeAtLocation(d.name)), mine[name], `${JSON.stringify(s)} ${name}`);
    }
  });
});

test("typescript-any: the run agrees with the emitted JavaScript", () => {
  for (const s0 of setups) for (const data of ["promised", "renamed"] as Data[]) {
    const s = { ...s0, data };
    const mine = run(s);
    if (mine.kind === "blocked") { assert.ok(!builds(s)); continue; }
    const js = ts.transpileModule([...HEADER, ...program(s)].join("\n"), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const sent: unknown[][] = [];
    const h = helpers(sent);
    let threw: string | null = null;
    try { new Function("message", "feeFor", "money", "send", "readPayoutJob", js)(MESSAGES[data], h.feeFor, h.money, h.send, h.readPayoutJob); }
    catch (e) { threw = (e as Error).message; }
    if (mine.kind === "threw") assert.equal(threw, mine.message);
    else { assert.equal(threw, null); assert.deepEqual(sent, [[mine.to, mine.text]]); }
  }
});

test("typescript-any: one any silences all five lines, and five mistakes build clean", () => {
  const s = go(init(), { type: "predict", value: "yes" }, ...LINE_IDS.map((id): Action => ({ type: "toggle", id })));
  assert.equal(blind(init()).length, 5);
  assert.ok(builds(s));
  assert.ok(s.done.includes("leak") && s.revealed);
  assert.equal(go(s, { type: "predict", value: "no" }).predict, "yes", "locked after the reveal");
});

test("typescript-any: an early annotation fences the any, a late one hardly helps", () => {
  const early = go(init(), { type: "note", value: "payout" });
  assert.deepEqual(blind(early), ["payout"] satisfies LineId[]);
  assert.ok(early.done.includes("fence"));
  assert.equal(blind(go(init(), { type: "note", value: "total" })).length, 4);
});

test("typescript-any: unknown stops the build at the first use", () => {
  const s = go(init(), { type: "source", value: "unknown" });
  assert.equal(errors(s).payout, "'job' is of type 'unknown'.");
  assert.deepEqual(run(s), { kind: "blocked", count: 1 });
});

test("typescript-any: the assertion checks the code and believes the message", () => {
  const s = go(init(), { type: "source", value: "assert" }, { type: "data", value: "renamed" });
  assert.equal(blind(s).length, 0);
  assert.deepEqual(run(s), { kind: "sent", to: undefined, text: "51.25 EUR", good: false });
  assert.ok(s.done.includes("lie"));
  const c = go(s, { type: "source", value: "check" });
  assert.deepEqual(run(c), { kind: "threw", line: "job", message: "payout.email: expected a string" });
  assert.ok(c.done.includes("door"));
  assert.deepEqual(go(c, { type: "reset" }), init());
});

test("typescript-any: a correct program with the promised message sends the receipt", () => {
  for (const source of ["any", "assert", "check"] as Source[])
    assert.deepEqual(run({ ...init(), source }), { kind: "sent", to: "pay@shop.test", text: "51.25 EUR", good: true });
});
