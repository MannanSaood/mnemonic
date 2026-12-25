import { test } from "node:test";
import assert from "node:assert/strict";
import { encode, init, result, step, varint, type Action, type State } from "../src/playgrounds/api-design-grpc-and-protobuf/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("protobuf: bytes match the examples of the public format", () => {
  assert.deepEqual(varint(150), [0x96, 0x01]);
  const [p] = encode([{ name: "a", num: 1, type: "int64", value: 150 }]);
  assert.deepEqual([...p.tag, ...p.body], [0x08, 0x96, 0x01]);
  const [t] = encode([{ name: "b", num: 2, type: "string", value: "testing" }]);
  assert.deepEqual([...t.tag, ...t.body], [0x12, 0x07, 0x74, 0x65, 0x73, 0x74, 0x69, 0x6e, 0x67]);
});
test("protobuf: a reused number puts the door code on the gift card", () => {
  const s = run(init(), { type: "num", value: 3 });
  assert.equal(result(s).card, "Gate 4711");
  assert.ok(s.reused);
  assert.equal(result(run(s, { type: "type", value: "int64" })).card, "");
  assert.equal(result(run(s, { type: "reserved" })).refused, true);
});
test("protobuf: a new number is skipped, and 16 needs a second tag byte", () => {
  const r = result(init());
  assert.equal(r.card, "");
  assert.equal(r.read.at(-1)!.why, "unknown");
  assert.deepEqual([15, 16, 2047, 2048].map((n) => result(run(init(), { type: "num", value: n })).tagBytes), [1, 2, 2, 3]);
  assert.ok(r.size < r.jsonSize);
});
