import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANSWER, SAMPLES, analyse, clampText, debugChar, decodeUtf8, floorCharBoundary, goPreview, init, isCharBoundary,
  jsPreview, pythonPreview, revealed, rustPreview, slicePanic, splitsGrapheme, step, utf8Bytes,
  type Action, type State,
} from "../src/playgrounds/slices-and-strings/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const enc = new TextEncoder();

test("slices-and-strings: the hand-written UTF-8 encoder matches TextEncoder", () => {
  for (const s of [...SAMPLES.map((x) => x.text), "Your parcel is out for delivery today: 📦", "ü日👨‍👩‍👧"]) {
    assert.deepEqual(utf8Bytes(s), [...enc.encode(s)], s);
    assert.equal(decodeUtf8(utf8Bytes(s)), s);
  }
  const chars = analyse("Zoë sent you €20");
  assert.equal(chars.length, 16, "16 chars");
  assert.equal(utf8Bytes("Zoë sent you €20").length, 19, "19 bytes");
  assert.deepEqual(chars[2].bytes, [0xc3, 0xab]);
  assert.deepEqual(chars[13].bytes, [0xe2, 0x82, 0xac]);
  assert.equal(chars[13].start, 14);
});

test("slices-and-strings: boundaries follow Rust's is_char_boundary and floor_char_boundary", () => {
  const b = utf8Bytes("Zoë");
  assert.equal(isCharBoundary(b, 0), true);
  assert.equal(isCharBoundary(b, 3), false, "inside ë");
  assert.equal(isCharBoundary(b, 4), true, "len is a boundary");
  assert.equal(isCharBoundary(b, 5), false, "past len is not");
  assert.equal(floorCharBoundary(b, 3), 2);
  // the example from the floor_char_boundary docs
  const hearts = utf8Bytes("❤️🧡💛💚💙💜");
  assert.equal(hearts.length, 26);
  assert.equal(floorCharBoundary(hearts, 13), 10);
});

test("slices-and-strings: the default prediction panics with the current Rust message", () => {
  let s = init();
  assert.equal(s.text, "Zoë sent you €20");
  assert.equal(s.limit, 15);
  s = run(s, { type: "guess", guess: "chars" }, { type: "run", call: "text" });
  assert.equal(ANSWER, "panic");
  assert.ok(revealed(s));
  assert.equal(s.last?.rust.panic, "end byte index 15 is not a char boundary; it is inside '€' (bytes 14..17 of string)");
  assert.equal(s.last?.right, false, "calling text was wrong");
  assert.equal(s.t.panics, 1);
  assert.ok(s.done.includes("panic"));
  // the guess is locked once the experiment ran
  assert.equal(run(s, { type: "guess", guess: "panic" }).guess, "chars");
});

test("slices-and-strings: the fix walks back to the boundary at the same limit", () => {
  let s = run(init(), { type: "run", call: "panic" }, { type: "fix", fixed: true }, { type: "run", call: "text" });
  assert.equal(s.last?.rust.panic, null);
  assert.equal(s.last?.rust.end, 14);
  assert.equal(s.last?.rust.text, "Zoë sent you ");
  assert.equal(s.last?.rust.back, 1);
  assert.ok(s.done.includes("fixSame"));
  assert.equal(s.t.rightCalls, 2);
  // the fix never panics, at any limit, for any sample
  for (const x of SAMPLES) for (let n = 0; n <= utf8Bytes(x.text).length; n++) {
    const r = rustPreview(x.text, n, true);
    assert.equal(r.panic, null, `${x.text} @ ${n}`);
    assert.ok(r.end! <= n || r.end === utf8Bytes(x.text).length);
    assert.ok(r.back <= 3, "a UTF-8 char is at most 4 bytes, so the cut moves back at most 3");
  }
  // ... and Python's bytes-then-decode fix agrees with Rust's
  assert.equal(rustPreview("Your parcel is out for delivery today: 📦", 40, true).text, "Your parcel is out for delivery today: ");
});

test("slices-and-strings: the same cut in Go, Python and JavaScript", () => {
  const msg = "Your parcel is out for delivery today: 📦";
  assert.equal(slicePanic(msg, 40), "end byte index 40 is not a char boundary; it is inside '📦' (bytes 39..43 of string)");
  const go = goPreview(msg, 40);
  assert.equal(go.broken, true, "Go keeps the 0xF0 lead byte alone");
  assert.equal(go.bytes, 40);
  assert.ok(go.shown.endsWith("�"));
  const py = pythonPreview(msg, 40);
  assert.equal(py.broken, false);
  assert.equal(py.bytes, 43, "40 code points are 43 bytes");
  assert.equal(py.over, true);
  const js = jsPreview(msg, 40);
  assert.equal(js.broken, true, "slice(0, 40) keeps the high surrogate only");
  assert.equal(js.bytes, 42, "39 ASCII bytes + U+FFFD (3 bytes)");
  assert.equal(js.bytes, Buffer.byteLength(msg.slice(0, 40)));
});

test("slices-and-strings: JavaScript splits the wave emoji at 4 code units", () => {
  let s = run(init(), { type: "sample", sample: "wave" }, { type: "limit", limit: 4 }, { type: "run" });
  assert.equal(s.last?.js.broken, true);
  assert.ok(s.done.includes("jsSplit"));
  assert.match(s.last?.rust.panic ?? "", /inside '👋' \(bytes 3\.\.7 of string\)/);
});

test("slices-and-strings: a valid cut can still split a grapheme", () => {
  let s = run(init(), { type: "sample", sample: "chloe" }, { type: "run" });
  assert.equal(s.last?.rust.panic, "end byte index 6 is not a char boundary; it is inside '\\u{301}' (bytes 5..7 of string)");
  s = run(s, { type: "fix", fixed: true }, { type: "run" });
  assert.equal(s.last?.rust.text, "Chloe");
  assert.equal(s.last?.rust.grapheme, true);
  assert.ok(s.done.includes("grapheme"));
  assert.equal(splitsGrapheme("👍🏽 Approved", 4), true, "skin tone cut off");
  assert.equal(splitsGrapheme("👍🏽 Approved", 8), false);
  assert.equal(debugChar(0x200d), "'\\u{200d}'");
  assert.equal(debugChar(0x1f3fd), "'🏽'");
});

test("slices-and-strings: Python stays valid but blows the byte budget on CJK text", () => {
  const py = pythonPreview("订单已发货", 10);
  assert.equal(py.bytes, 15);
  assert.equal(py.over, true);
  assert.equal(rustPreview("订单已发货", 10, true).end, 9);
});

test("slices-and-strings: inputs are clamped and ASCII never panics", () => {
  let s = run(init(), { type: "text", text: "€".repeat(40) });
  assert.equal(s.sample, "custom");
  assert.equal(utf8Bytes(s.text).length, 63, "21 whole euro signs fit in 64 bytes");
  assert.equal(clampText("ab"), "ab");
  s = run(s, { type: "limit", limit: 999 });
  assert.equal(s.limit, 63);
  s = run(s, { type: "nudge", by: -1 }, { type: "nudge", by: -1 });
  assert.equal(s.limit, 61);
  for (let n = 0; n <= 16; n++) assert.equal(rustPreview("Payment received", n, false).panic, null);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
