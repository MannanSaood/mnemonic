import { test } from "node:test";
import assert from "node:assert/strict";
import { allRight, duration, init, lay, LAYOUTS, LAYOUT_IDS, owners, read, revealed, send, step } from "../src/playgrounds/performance-writing-ebpf-in-go-and-rust/model.ts";

const val = (rows: ReturnType<typeof read>, n: string) => rows.find((r) => r.name === n)!;

test("writing ebpf: the struct has the size and the offsets of C", () => {
  assert.deepEqual(lay(LAYOUTS.plain.kernel, true).fields.map((f) => f.at), [0, 8, 16]);
  assert.equal(send("plain").length, 24);
  assert.equal(owners("plain").filter((o) => o === null).length, 8);
  assert.equal(send("sorted").length, 16);
  assert.equal(send("added").length, 24); // as before, so a check of the size finds nothing
});

test("writing ebpf: adding up the sizes gives 91 days and 0 bytes", () => {
  const r = read("plain", "sum");
  assert.ok(val(r, "pid").ok);
  assert.equal(duration(val(r, "ns").value), "91 days");
  assert.equal(val(r, "bytes").value, 0n);
});

test("writing ebpf: sorted fields have no gaps, so every reader is right", () => {
  assert.ok(allRight("sorted", "sum") && allRight("sorted", "copy"));
});

test("writing ebpf: a copy that is out of date gets only the pid wrong", () => {
  const r = read("added", "copy");
  assert.deepEqual(r.map((x) => x.ok), [false, true, true]);
  assert.equal(val(r, "pid").value, 3n);
});

test("writing ebpf: the generated reader is always right", () => {
  for (const id of LAYOUT_IDS) assert.ok(allRight(id, "generated"));
});

test("writing ebpf: playing the scenarios", () => {
  let s = step(init(), { type: "guess", value: "ns" });
  assert.ok(!revealed(s));
  s = step(s, { type: "read" });
  s = step(s, { type: "reader", value: "generated" });
  assert.ok(revealed(s) && s.tried.length === 2);
});
