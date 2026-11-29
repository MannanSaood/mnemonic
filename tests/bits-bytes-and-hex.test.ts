import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyFlagOp, ascii, asWord, bin8, bytesOf, decodeField, fieldAt, flagNames, fmtSize, frameBytes, hex2, hexBytes, hexWord,
  init, parse, predictionRevealed, readUint, step, tally, writeUint, MAX_FRAME, MEMORY_LIMIT,
  type Action, type State,
} from "../src/playgrounds/bits-bytes-and-hex/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const parseA: Action = { type: "parse" };

test("bits, bytes, hex: notation helpers match hand conversions", () => {
  assert.equal(hex2(0x2a), "2A");
  assert.equal(parseInt("2A", 16), 42, "2 × 16 + 10");
  assert.equal(bin8(0x06), "0000 0110");
  assert.equal(bin8(0xdc), "1101 1100", "each hex digit is one nibble: D = 1101, C = 1100");
  assert.equal(hexWord(1500, 4), "0x000005DC");
  assert.equal(ascii(0x45), "E");
  assert.equal(ascii(0x00), ".");
  assert.equal(fmtSize(1500), "1,500 B");
  assert.equal(fmtSize(65536), "64 KiB");
  assert.equal(fmtSize(3_691_315_200), "3.44 GiB");
});

test("bits, bytes, hex: the same four bytes in both byte orders", () => {
  const b = [0x00, 0x00, 0x05, 0xdc];
  assert.equal(readUint(b, 0, 4, "be"), 1500);
  assert.equal(readUint(b, 0, 4, "le"), 0xdc050000);
  assert.equal(readUint(b, 0, 4, "le"), 3_691_315_200);
  assert.equal(readUint([0, 0, 1, 0], 0, 4, "le"), 65536);
  assert.equal(readUint([0xff, 0xff, 0xff, 0xff], 0, 4, "be"), 4294967295, "unsigned, never negative");
  // 0x01020304 dumped from a little-endian machine reads 04 03 02 01
  assert.deepEqual(writeUint(0x01020304, 4, "le"), [4, 3, 2, 1]);
  assert.deepEqual(writeUint(0x01020304, 4, "be"), [1, 2, 3, 4]);
  for (const v of [0, 1, 255, 256, 1500, 12345, 0xdeadbeef]) {
    assert.equal(readUint(writeUint(v, 4, "le"), 0, 4, "le"), v);
    assert.equal(readUint(writeUint(v, 4, "be"), 0, 4, "be"), v);
  }
  assert.deepEqual(asWord(b, 0, 4, "le"), [0xdc, 0x05, 0x00, 0x00]);
  // bits inside a byte never move: one byte reads the same in both orders
  assert.equal(readUint([0x06], 0, 1, "le"), readUint([0x06], 0, 1, "be"));
});

test("bits, bytes, hex: the frame on the wire is big-endian, as the format says", () => {
  const b = frameBytes(0x06, "p1500");
  assert.equal(hexBytes(b.slice(0, 12)), "45 56 02 06 00 00 05 DC 00 00 30 39");
  assert.equal(b.length, 32);
  assert.equal(String.fromCharCode(...b.slice(12, 14)), '{"');
  assert.equal(fieldAt(5).id, "length");
  assert.equal(fieldAt(3).id, "flags");
  assert.equal(fieldAt(20).id, "payload");
});

test("bits, bytes, hex: the shipped parser (host order, no guard) asks for 3.44 GiB and crashes", () => {
  const s = run(init(), { type: "predict", value: "huge" }, parseA);
  const o = s.parses[0].outcome;
  assert.equal(o.kind, "huge");
  assert.equal(o.length, 3_691_315_200);
  assert.ok(o.length > MEMORY_LIMIT);
  assert.ok(s.done.huge);
  assert.ok(predictionRevealed(s));
  assert.equal(decodeField(s, "seq").value, 959_447_040, "the sequence number is wrong too");
});

test("bits, bytes, hex: big-endian parses the same bytes correctly", () => {
  const s = run(init(), { type: "order", value: "be" }, parseA);
  const o = s.parses[0].outcome;
  assert.equal(o.kind, "ok");
  assert.equal(o.length, 1500);
  assert.equal(decodeField(s, "length").value, 1500);
  assert.equal(decodeField(s, "length").other, 3_691_315_200);
  assert.equal(decodeField(s, "seq").value, 12345);
  assert.ok(s.done.parsed);
  assert.equal(predictionRevealed(s), false, "the predict answer needs the shipped parser to run");
});

test("bits, bytes, hex: the size guard turns the crash into a clean rejection", () => {
  const s = run(init(), { type: "guard", value: true }, parseA);
  assert.equal(s.parses[0].outcome.kind, "tooLarge");
  assert.equal(s.done.huge, false);
});

test("bits, bytes, hex: the wrong order slips past the guard on a 256-byte frame and desyncs the stream", () => {
  const s = run(init(), { type: "guard", value: true }, { type: "payload", value: "p256" }, parseA);
  const o = s.parses[0].outcome;
  assert.equal(o.kind, "desync");
  assert.equal(o.length, 65536);
  assert.ok(o.length <= MAX_FRAME, "64 KiB is under the 1 MiB guard");
  assert.ok(s.done.slipped);
  const fixed = run(s, { type: "order", value: "be" }, parseA);
  assert.equal(fixed.parses[0].outcome.kind, "ok");
  assert.equal(fixed.parses[0].outcome.length, 256);
});

test("bits, bytes, hex: masks set, clear, test and toggle one flag; assign wipes the others", () => {
  assert.equal(applyFlagOp(0x06, "set", 0x01), 0x07);
  assert.equal(applyFlagOp(0x06, "clear", 0x04), 0x02);
  assert.equal(applyFlagOp(0x06, "toggle", 0x02), 0x04);
  assert.equal(applyFlagOp(applyFlagOp(0x06, "toggle", 0x02), "toggle", 0x02), 0x06);
  assert.equal(applyFlagOp(0x06, "test", 0x01), 0x06);
  assert.equal(applyFlagOp(0x06, "assign", 0x01), 0x01, "CHECKSUM lost");
  assert.equal((0x06 | (1 << 5)) & ~(1 << 2) & 0xff, 0x22, "set bit 5, clear bit 2");
  assert.equal(flagNames(0x06), "CHECKSUM | ACK_REQUIRED");
  assert.equal(flagNames(0x86), "CHECKSUM | ACK_REQUIRED | unknown 0x80");
});

test("bits, bytes, hex: the flags challenge, set COMPRESSED and clear ACK_REQUIRED, then parse", () => {
  let s = run(init(), { type: "order", value: "be" }, { type: "flagSel", index: 0 }, { type: "flagOp", op: "set" });
  assert.equal(s.flags, 0x07);
  s = run(s, { type: "flagSel", index: 2 }, { type: "flagOp", op: "clear" });
  assert.equal(s.flags, 0x03);
  assert.equal(bytesOf(s)[3], 0x03, "the dump shows the new flags byte");
  assert.match(s.lastOp!.expr, /0x07 → 0x03/);
  s = run(s, parseA);
  assert.equal(s.parses[0].outcome.kind, "ok");
  assert.ok(s.done.flags);
});

test("bits, bytes, hex: assigning a flag drops CHECKSUM, and the parse says the payload is not verified", () => {
  const s = run(init(), { type: "order", value: "be" }, { type: "flagSel", index: 0 }, { type: "flagOp", op: "assign" }, parseA);
  assert.equal(s.flags, 0x01);
  assert.match(s.lastOp!.note, /CHECKSUM \| ACK_REQUIRED was wiped/);
  assert.match(s.parses[0].outcome.text, /not verified/);
});

test("bits, bytes, hex: a reserved flag bit gets the frame rejected before the length is trusted", () => {
  const s = run(init(), { type: "toggleBit", bit: 7 }, parseA);
  assert.equal(s.flags, 0x86);
  assert.equal(s.parses[0].outcome.kind, "unknownFlags");
  assert.equal(s.done.huge, false);
});

test("bits, bytes, hex: parse is pure and tally counts the reader's runs; reset starts over", () => {
  assert.deepEqual(parse("be", false, 0x06, "p1500"), parse("be", false, 0x06, "p1500"));
  let s = run(init(), parseA, { type: "order", value: "be" }, parseA, { type: "guard", value: true }, { type: "order", value: "le" }, parseA);
  assert.deepEqual(tally(s), { total: 3, ok: 1, crashed: 1, rejected: 1, desync: 0 });
  s = step(s, { type: "reset" });
  assert.deepEqual(s, init());
});
