import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, build, cheapest, cost, dearest, init, key, lines, solved, step, type Action, type Buf, type End, type Make, type State } from "../src/playgrounds/go-internals-escape-analysis/model.ts";

const T = "go-internals-escape-analysis: ";
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const B: Action = { type: "build" };
const MAKES: Make[] = ["value", "addr", "ctor"], BUFS: Buf[] = ["small", "var", "big"], ENDS: End[] = ["status", "copy", "ptr", "global", "print"];

// Allocations and bytes per call from `go test -bench` with go1.25.1 windows/amd64. The way the
// record is created made no difference, so each row holds for value, addr and ctor.
const MEASURED: Record<End, Record<Buf, [number, number]>> = {
  status: { small: [0, 0], var: [1, 256], big: [1, 106496] },
  copy: { small: [0, 0], var: [1, 256], big: [1, 106496] },
  ptr: { small: [1, 48], var: [2, 304], big: [2, 106544] },
  global: { small: [1, 48], var: [2, 304], big: [2, 106544] },
  print: { small: [1, 8], var: [2, 264], big: [2, 106504] },
};

test(T + "all 45 versions allocate what the real compiler's output allocates", () => {
  for (const make of MAKES) for (const buf of BUFS) for (const end of ENDS) {
    const b = build({ make, buf, end });
    assert.deepEqual([b.allocs, b.bytes], MEASURED[end][buf], `${make}/${buf}/${end}`);
  }
});

test(T + "the first version takes an address and allocates nothing", () => {
  const s = run(init(), { type: "guess", guess: "heap" }, B);
  const b = build(s.built!);
  assert.match(lines(s.fn)[1], /&Record/);
  assert.equal(b.allocs, 0);
  assert.equal(b.items[0].where, ANSWER);
  assert.ok(b.msgs.some((m) => m.text === "&Record{...} does not escape"));
  assert.equal(run(s, { type: "guess", guess: "stack" }).guess, "heap", "no second guess after the answer");
});

test(T + "returning a pointer moves the record, with or without the &", () => {
  const amp = build({ make: "addr", buf: "small", end: "ptr" }), plain = build({ make: "value", buf: "small", end: "ptr" });
  assert.equal(amp.bytes, 48);
  assert.equal(plain.bytes, 48);
  assert.ok(plain.msgs.some((m) => m.text === "moved to heap: r" && m.line === 2));
  assert.equal(lines({ make: "value", buf: "small", end: "ptr" })[5], "return &r");
});

test(T + "challenge: the caller gets the record and nothing is allocated", () => {
  assert.ok(solved({ make: "addr", buf: "small", end: "copy" }));
  assert.ok(!solved({ make: "addr", buf: "small", end: "ptr" }));
  assert.ok(!solved({ make: "addr", buf: "var", end: "copy" }));
});

test(T + "a buffer of unknown size is allocated although the message says it does not escape", () => {
  const b = build({ make: "addr", buf: "var", end: "status" });
  assert.ok(b.msgs.some((m) => m.line === 3 && m.text.endsWith("does not escape") && !m.heap));
  assert.equal(b.bytes, 256);
});

test(T + "the big buffer makes 2.1 GB of garbage a second, the record under 1 MB", () => {
  const big = cost(build({ make: "addr", buf: "big", end: "status" }).bytes, 20000);
  const rec = cost(build({ make: "addr", buf: "small", end: "ptr" }).bytes, 20000);
  assert.equal((big.perSecond / 1e9).toFixed(1), "2.1");
  assert.ok(big.cycles > 40 && big.cycles < 41);
  assert.ok(rec.perSecond < 1e6 && 1 / rec.cycles > 50);
});

test(T + "every message points at a line of the function", () => {
  for (const make of MAKES) for (const buf of BUFS) for (const end of ENDS) {
    const f = { make, buf, end };
    for (const m of build(f).msgs) assert.ok(m.line >= 2 && m.line <= 6 && lines(f)[m.line - 1]);
  }
});

test(T + "an edit makes the build stale; the table keeps distinct versions", () => {
  let s = run(init(), B, { type: "edit", patch: { end: "ptr" } });
  assert.notEqual(key(s.fn), key(s.built!));
  s = run(s, B, { type: "edit", patch: { buf: "big" } }, B, { type: "edit", patch: { buf: "small" } }, B);
  assert.equal(s.runs.length, 3);
  assert.equal(key(cheapest(s.runs)), "addr/small/status");
  assert.equal(key(dearest(s.runs)), "addr/big/ptr");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
