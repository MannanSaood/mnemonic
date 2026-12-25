import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {
  DESIGNS, EVENTS, PARTS, STATUSES, agree, cellKey, cells, counts, handler, impossibleOnPath, init, isReal, literal, path, shown, step, typeText, views,
  type Action, type Cell, type Part, type State,
} from "../src/playgrounds/typescript-valid-states-design/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const next: Action = { type: "next" };

function errorLines(src: string): Set<number> {
  const opts: ts.CompilerOptions = { strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], types: [] };
  const host = ts.createCompilerHost(opts);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (n, o) => (n === "a.ts" ? ts.createSourceFile(n, src, o) : read(n, o));
  const prog = ts.createProgram(["a.ts"], opts, host);
  const file = prog.getSourceFile("a.ts")!;
  assert.equal(prog.getSyntacticDiagnostics(file).length, 0);
  return new Set(prog.getSemanticDiagnostics(file).map((d) => file.getLineAndCharacterOfPosition(d.start!).line));
}

test("typescript-valid-states-design: the cells are the combinations the compiler accepts", () => {
  const lines = ["export {};"];
  const expected = new Map<number, { ok: boolean; what: string }>();
  for (const { id } of DESIGNS) for (const label of [false, true]) {
    const t = `T_${id}_${label}`;
    lines.push(...typeText(id, label).replace("ExportJob", t).split("\n"));
    const allowed = new Set(cells(id, label).map(cellKey));
    const candidates: Cell[] = [];
    for (const status of id === "optional" ? [null] : STATUSES) for (let m = 0; m < 8; m++) for (const l of [false, true])
      candidates.push({ status, parts: PARTS.filter((_, i) => m & (1 << i)) as Part[], label: l });
    for (const [i, c] of candidates.entries()) {
      expected.set(lines.length, { ok: allowed.has(cellKey(c)), what: `${t} ${cellKey(c)}` });
      lines.push(`const v_${t}_${i}: ${t} = ${literal(id, c)};`);
    }
    if (!label) for (const [e] of EVENTS.entries()) {
      expected.set(lines.length, { ok: true, what: `${t} handler ${e}` });
      lines.push(`const h_${t}_${e} = (job: ${t}): ${t} => (${handler(id, e)});`);
    }
  }
  expected.set(lines.length, { ok: false, what: "the forgetful retry" });
  lines.push("const old = (job: T_union_false): T_union_false => ({ ...job, progress: 0 });");
  const errs = errorLines(lines.join("\n"));
  for (const [line, { ok, what }] of expected) assert.equal(!errs.has(line), ok, what);
});

test("typescript-valid-states-design: running the handlers visits the cells on the path", () => {
  for (const { id } of DESIGNS) {
    let job: Record<string, unknown> = new Function(`return (${literal(id, path(id, 0)[0])})`)();
    for (let e = 0; e < EVENTS.length; e++) {
      job = new Function("job", `return (${handler(id, e)})`)(job);
      const s = (id === "union" ? job.state : job) as Record<string, unknown>;
      const got: Cell = { status: ((s.kind ?? s.status) ?? null) as Cell["status"], parts: PARTS.filter((p) => s[p] !== undefined), label: false };
      assert.equal(cellKey(got), cellKey(path(id, e + 1)[e + 1]), `${id} ${e}`);
    }
  }
});

test("typescript-valid-states-design: 8, 24 and 3 combinations, three of them real", () => {
  assert.deepEqual(DESIGNS.map((d) => counts(d.id, false)), [{ total: 8, real: 3 }, { total: 24, real: 3 }, { total: 3, real: 3 }]);
  assert.deepEqual(DESIGNS.map((d) => counts(d.id, true)), [{ total: 16, real: 6 }, { total: 48, real: 6 }, { total: 6, real: 6 }]);
});

test("typescript-valid-states-design: the readers agree on every real cell and agree on a few impossible ones by luck", () => {
  const lucky: string[] = [];
  for (const { id } of DESIGNS) for (const c of cells(id, false)) {
    if (isReal(c)) assert.ok(agree(views(id, c)), `${id} ${cellKey(c)}`);
    else if (agree(views(id, c))) lucky.push(`${id} ${cellKey(c)}`);
  }
  assert.deepEqual(lucky, ["optional -|progress+fileUrl|", "optional -|progress+error|", "status ready|progress+fileUrl|", "status failed|progress+error|"]);
});

test("typescript-valid-states-design: optional fields end with a failed page and a ready email", () => {
  const s = go(init(), next, next, next, next);
  assert.equal(s.at, 3);
  assert.deepEqual(views("optional", shown(s)), { page: "Failed", email: "Your file is ready", support: "listed as failed" });
  assert.equal(impossibleOnPath("optional", 3), 2);
  assert.ok(s.done.includes("contradict"));
});

test("typescript-valid-states-design: a status fixes the page and leaves support wrong", () => {
  const s = go(init(), { type: "predict", value: "three" }, { type: "design", value: "status" }, next, next, next);
  assert.deepEqual(views("status", shown(s)), { page: "Download", email: "Your file is ready", support: "listed as failed" });
  assert.ok(s.revealed && s.done.includes("worse"));
  assert.equal(go(s, { type: "predict", value: "twentyfour" }).predict, "three");
});

test("typescript-valid-states-design: one shape per state stays clean, also with a label", () => {
  const s = go(init(), { type: "design", value: "union" }, next, next, next, { type: "label" });
  assert.equal(impossibleOnPath("union", 3), 0);
  assert.ok(s.done.includes("clean") && s.done.includes("label"));
  const p = go(s, { type: "pick", key: "failed|error|" });
  assert.equal(shown(p).status, "failed");
  assert.equal(go(p, { type: "pick", key: "nope" }).picked, p.picked);
  assert.deepEqual(go(p, { type: "reset" }), init());
});
