import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  LIMIT, LIMIT_ERROR, PRESETS, READS, TYPES, address, clean, error, init, known, match, names, received, step, tooBig, total,
  type Action, type State,
} from "../src/playgrounds/typescript-template-literal-types/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const libs = new Map<string, ts.SourceFile | undefined>();

/** Messages by line of the file. */
function tsc(text: string): { line: number; message: string }[] {
  const opts: ts.CompilerOptions = { strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, lib: ["lib.es2022.d.ts"], types: [] };
  const host = ts.createCompilerHost(opts);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (name, lang) => {
    if (name === "app.ts") return ts.createSourceFile(name, text, lang);
    if (!libs.has(name)) libs.set(name, read(name, lang));
    return libs.get(name);
  };
  const program = ts.createProgram(["app.ts"], opts, host);
  return ts.getPreEmitDiagnostics(program).map((d) => ({
    line: d.file!.getLineAndCharacterOfPosition(d.start!).line,
    message: `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`,
  }));
}

const PATTERNS = [...PRESETS, "/health", "", "/", ":id", "/:id/:id", "/a:id/b", "/files/:id.pdf", "/:", "//:refundId", "/invoices/:invoice-id", "/a/b/c/:id/d/:refundId/"];

test("typescript-template-literal-types: names and errors are the compiler's, for every route and read", () => {
  const cases = PATTERNS.flatMap((p) => READS.map((r) => ({ p, r })));
  const head = [
    TYPES,
    "type Same<A, B> = (<X>() => X extends A ? 1 : 2) extends (<X>() => X extends B ? 1 : 2) ? true : false;",
    "declare function loose(path: string, handler: (params: Record<string, string>) => unknown): void;",
    "declare function shaped<P extends string>(path: P, handler: (params: Params<P>) => unknown): void;",
    "declare const fromFile: string;",
  ].join("\n");
  const lines = [
    ...cases.map(({ p, r }) => `shaped(${JSON.stringify(p)}, (params) => params.${r}); loose(${JSON.stringify(p)}, (params) => params.${r});`),
    ...READS.map((r) => `shaped(fromFile, (params) => params.${r});`),
    ...PATTERNS.map((p, i) => `export const same${i}: Same<Names<${JSON.stringify(p)}>, ${names(p).map((x) => JSON.stringify(x)).join(" | ") || "never"}> = true;`),
  ];
  const got = tsc(`${head}\n${lines.join("\n")}`).map((d) => ({ ...d, message: d.message.replace(/^TS2339: |^TS2551: /, "").replace(/ Did you mean .*$/, "") }));
  const start = head.split("\n").length;
  const want = [...cases.map(({ p, r }) => error(p, "literal", r)), ...READS.map((r) => error("/invoices/:id", "file", r))]
    .flatMap((message, i) => (message ? [{ line: start + i, message }] : []));
  assert.deepEqual(got, want);
});

test("typescript-template-literal-types: joined lists multiply and stop at 100,000", () => {
  const list = (p: string, n: number) => Array.from({ length: n }, (_, i) => `"${p}${i}"`).join(" | ");
  for (const [events, languages] of [[2, 3], [100, 1000]]) {
    const c = { events, channels: 1, languages };
    const got = tsc(`type Key = \`\${${list("e", events)}}.email.\${${list("l", languages)}}\`;\nexport const k: Key = "e0.email.l0";`);
    assert.deepEqual(got.map((d) => d.message), tooBig(c) ? [LIMIT_ERROR] : []);
  }
  assert.equal(total({ events: 100, channels: 1, languages: 1000 }), LIMIT);
  assert.equal(tooBig({ events: 99, channels: 1, languages: 1010 }), false);
});

test("typescript-template-literal-types: scenario 1, the rename reaches only the loose handler", () => {
  assert.equal(received(PRESETS[0], "id"), "204");
  const s = go(init(), { type: "predict", value: "compiler" }, { type: "pattern", value: PRESETS[1] });
  assert.equal(received(s.pattern, s.read), undefined);
  assert.equal(error(s.pattern, s.source, s.read), "Property 'id' does not exist on type 'Params<\"/invoices/:invoiceId\">'.");
  assert.ok(s.revealed && s.done.includes("rename"));
  assert.equal(go(s, { type: "predict", value: "nobody" }).predict, "compiler", "locked after the reveal");
});

test("typescript-template-literal-types: scenario 2 and 3, two parameters, then text from a file", () => {
  const s = go(init(), { type: "pattern", value: PRESETS[2] }, { type: "read", value: "refundId" });
  assert.deepEqual(known(s.pattern, s.source), ["invoiceId", "refundId"]);
  assert.equal(error(s.pattern, s.source, s.read), null);
  assert.equal(address(s.pattern), "/invoices/204/refunds/7");
  assert.equal(received(s.pattern, s.read), "7");
  assert.ok(s.done.includes("second"));
  const f = go(s, { type: "source", value: "file" });
  assert.equal(error(f.pattern, f.source, f.read), "Property 'refundId' does not exist on type 'Params<string>'.");
  assert.ok(f.done.includes("file"));
});

test("typescript-template-literal-types: scenario 4, the limit can be reached with the sliders", () => {
  const s = go(init(), { type: "count", id: "events", value: 80 }, { type: "count", id: "channels", value: 60 });
  assert.equal(tooBig(s.counts), false);
  assert.equal(total(s.counts), 28_800);
  const t = go(s, { type: "count", id: "languages", value: 21 });
  assert.equal(total(t.counts), 100_800);
  assert.ok(t.done.includes("limit"));
  assert.deepEqual(go(t, { type: "count", id: "events", value: 999 }, { type: "count", id: "channels", value: 0 }).counts, { events: 80, channels: 1, languages: 21 });
});

test("typescript-template-literal-types: small rules", () => {
  assert.equal(clean('/a b/"`${x}'), "/ab/x");
  assert.equal(clean("x".repeat(99)).length, 60);
  assert.deepEqual(match("/a/:id", "/a/5"), { id: "5" });
  assert.equal(match("/a/:id", "/b/5"), null);
  assert.deepEqual(names("/health"), []);
  assert.deepEqual(go(init(), { type: "read", value: "refundId" }, { type: "reset" }), init());
});
