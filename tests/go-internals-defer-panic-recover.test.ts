import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, FILES, LIMIT, code, init, result, solved, step, trace, type Action, type Close, type Rec, type Run, type Setup, type State } from "../src/playgrounds/go-internals-defer-panic-recover/model.ts";

const T = "go-internals-defer-panic-recover: ";
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const BASE: Setup = { run: "goroutine", close: "loop", rec: "Import", report: "closure", bad: 3 };

// Events and exit status of a real program with these variants, behind a net/http server
// (go1.25.1, windows/amd64), with a limit of 4 open files and the report as a closure.
const REAL: [Run, Close, Rec, number, string, number][] = [
  ["handler", "loop", "none", 0, "open 1,parse 1,open 2,parse 2,open 3,parse 3,open 4,parse 4,error 5,error 6,close 4,close 3,close 2,close 1,report 4", 0],
  ["handler", "loop", "none", 3, "open 1,parse 1,open 2,parse 2,open 3,panic 3,close 3,close 2,close 1,report 2,server caught", 0],
  ["handler", "loop", "Import", 0, "open 1,parse 1,open 2,parse 2,open 3,parse 3,open 4,parse 4,error 5,error 6,close 4,close 3,close 2,close 1,report 4", 0],
  ["handler", "loop", "Import", 3, "open 1,parse 1,open 2,parse 2,open 3,panic 3,close 3,close 2,close 1,report 2,recovered Import", 0],
  ["handler", "loop", "importAll", 0, "open 1,parse 1,open 2,parse 2,open 3,parse 3,open 4,parse 4,error 5,error 6,close 4,close 3,close 2,close 1,report 4", 0],
  ["handler", "loop", "importAll", 3, "open 1,parse 1,open 2,parse 2,open 3,panic 3,close 3,close 2,close 1,recovered importAll,report 2", 0],
  ["handler", "own", "none", 0, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,parse 3,close 3,open 4,parse 4,close 4,open 5,parse 5,close 5,open 6,parse 6,close 6,report 6", 0],
  ["handler", "own", "none", 3, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,panic 3,close 3,report 2,server caught", 0],
  ["handler", "own", "Import", 0, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,parse 3,close 3,open 4,parse 4,close 4,open 5,parse 5,close 5,open 6,parse 6,close 6,report 6", 0],
  ["handler", "own", "Import", 3, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,panic 3,close 3,report 2,recovered Import", 0],
  ["handler", "own", "importAll", 0, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,parse 3,close 3,open 4,parse 4,close 4,open 5,parse 5,close 5,open 6,parse 6,close 6,report 6", 0],
  ["handler", "own", "importAll", 3, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,panic 3,close 3,recovered importAll,report 2", 0],
  ["handler", "own", "importOne", 0, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,parse 3,close 3,open 4,parse 4,close 4,open 5,parse 5,close 5,open 6,parse 6,close 6,report 6", 0],
  ["handler", "own", "importOne", 3, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,panic 3,close 3,recovered importOne,error 3,open 4,parse 4,close 4,open 5,parse 5,close 5,open 6,parse 6,close 6,report 5", 0],
  ["goroutine", "loop", "none", 0, "open 1,parse 1,open 2,parse 2,open 3,parse 3,open 4,parse 4,error 5,error 6,close 4,close 3,close 2,close 1,report 4", 0],
  ["goroutine", "loop", "none", 3, "open 1,parse 1,open 2,parse 2,open 3,panic 3,close 3,close 2,close 1,report 2", 2],
  ["goroutine", "loop", "Import", 0, "open 1,parse 1,open 2,parse 2,open 3,parse 3,open 4,parse 4,error 5,error 6,close 4,close 3,close 2,close 1,report 4", 0],
  ["goroutine", "loop", "Import", 3, "open 1,parse 1,open 2,parse 2,open 3,panic 3,close 3,close 2,close 1,report 2", 2],
  ["goroutine", "loop", "importAll", 0, "open 1,parse 1,open 2,parse 2,open 3,parse 3,open 4,parse 4,error 5,error 6,close 4,close 3,close 2,close 1,report 4", 0],
  ["goroutine", "loop", "importAll", 3, "open 1,parse 1,open 2,parse 2,open 3,panic 3,close 3,close 2,close 1,recovered importAll,report 2", 0],
  ["goroutine", "own", "none", 0, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,parse 3,close 3,open 4,parse 4,close 4,open 5,parse 5,close 5,open 6,parse 6,close 6,report 6", 0],
  ["goroutine", "own", "none", 3, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,panic 3,close 3,report 2", 2],
  ["goroutine", "own", "Import", 0, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,parse 3,close 3,open 4,parse 4,close 4,open 5,parse 5,close 5,open 6,parse 6,close 6,report 6", 0],
  ["goroutine", "own", "Import", 3, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,panic 3,close 3,report 2", 2],
  ["goroutine", "own", "importAll", 0, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,parse 3,close 3,open 4,parse 4,close 4,open 5,parse 5,close 5,open 6,parse 6,close 6,report 6", 0],
  ["goroutine", "own", "importAll", 3, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,panic 3,close 3,recovered importAll,report 2", 0],
  ["goroutine", "own", "importOne", 0, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,parse 3,close 3,open 4,parse 4,close 4,open 5,parse 5,close 5,open 6,parse 6,close 6,report 6", 0],
  ["goroutine", "own", "importOne", 3, "open 1,parse 1,close 1,open 2,parse 2,close 2,open 3,panic 3,close 3,recovered importOne,error 3,open 4,parse 4,close 4,open 5,parse 5,close 5,open 6,parse 6,close 6,report 5", 0],
];

test(T + "every variant does what the real program did, in the same order", () => {
  assert.equal(REAL.length, 28);
  for (const [r, close, rec, bad, events, exit] of REAL) {
    const t = trace({ run: r, close, rec, bad, report: "closure" });
    const mine = t.filter((e) => e.kind !== "accept" && e.kind !== "dead").map((e) => e.code).join(",");
    assert.equal(mine, events, `${r}/${close}/${rec}/${bad}`);
    assert.equal(t.some((e) => e.kind === "dead") ? 2 : 0, exit, `${r}/${close}/${rec}/${bad}`);
  }
});

test(T + "the first run stops the server although Import has a recover", () => {
  const s = run(init(), { type: "guess", guess: "file" }, { type: "end" });
  const r = result(s.setup);
  assert.deepEqual([r.dead, r.cut, r.imported], [true, 40, 2]);
  assert.equal(ANSWER, "server");
  assert.equal(run(s, { type: "guess", guess: "server" }).guess, "file", "no second guess after the answer");
});

test(T + "the same panic in the handler's goroutine is stopped", () => {
  assert.equal(result({ ...BASE, run: "handler" }).dead, false);
  assert.equal(result({ ...BASE, run: "handler", rec: "none" }).dead, false, "net/http recovers at the top of the request");
});

test(T + "how much is lost depends on whose deferred call recovers", () => {
  assert.deepEqual([result({ ...BASE, rec: "importAll" }).imported, result({ ...BASE, close: "own", rec: "importAll" }).imported], [2, 2]);
  assert.equal(result({ ...BASE, close: "own", rec: "importOne" }).imported, FILES - 1);
  assert.equal(solved({ ...BASE, close: "own", rec: "importOne" }), true);
  assert.equal(solved({ ...BASE, rec: "importAll" }), false);
});

test(T + "a defer in the loop keeps every file open and runs into the limit", () => {
  const loop = trace({ ...BASE, bad: 0 });
  assert.equal(result({ ...BASE, bad: 0 }).peak, LIMIT);
  assert.equal(result({ ...BASE, bad: 0 }).imported, 4);
  assert.deepEqual(loop.filter((e) => e.kind === "error").map((e) => e.code), ["error 5", "error 6"]);
  assert.deepEqual(loop.filter((e) => e.kind === "close").map((e) => e.code), ["close 4", "close 3", "close 2", "close 1"]);
  assert.deepEqual([result({ ...BASE, close: "own", bad: 0 }).peak, result({ ...BASE, close: "own", bad: 0 }).imported], [1, 6]);
});

test(T + "an argument is read when defer runs, a closure reads the variable later", () => {
  const rep = (report: "arg" | "closure") => trace({ ...BASE, close: "own", bad: 0, report }).find((e) => e.kind === "report")!.code;
  assert.deepEqual([rep("arg"), rep("closure")], ["report 0", "report 6"]);
});

test(T + "stepping, choices that need each other, and the code shown", () => {
  let s = run(init(), { type: "next" });
  assert.deepEqual([s.at, s.runs.length], [1, 0]);
  while (s.at < trace(s.setup).length) s = step(s, { type: "next" });
  assert.equal(s.runs.length, 1);
  assert.equal(step(s, { type: "next" }), s);
  s = run(s, { type: "end" }, { type: "set", patch: { rec: "importOne" } });
  assert.deepEqual([s.runs.length, s.at, s.setup.close], [1, 0, "own"]);
  assert.equal(step(s, { type: "set", patch: { close: "loop" } }).setup.rec, "importAll");
  // Every event has exactly one line to light up.
  for (const [r, close, rec, bad] of REAL) for (const report of ["arg", "closure"] as const) {
    const c: Setup = { run: r, close, rec, bad, report };
    for (const e of trace(c)) assert.equal(code(c).filter((l) => l.at?.includes(e.kind)).length, 1, `${e.code} in ${r}/${close}/${rec}`);
  }
  assert.deepEqual(run(s, { type: "reset" }), init());
});
