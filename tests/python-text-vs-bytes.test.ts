import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, bytesOf, canRepeat, decode, encode, hex, init, revealed, step, textOf, trip, type Action, type Config, type State,
} from "../src/playgrounds/python-text-vs-bytes/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s);
const cfg = (c: Partial<Config>): Config => ({ name: "José", form: "NFC", writer: "utf-8", reader: "utf-8", tidy: false, ...c });

test("python-text-vs-bytes: UTF-8 agrees with TextEncoder", () => {
  for (const s of ["José", "€5", "Łukasz", "日本", "a😀b", "e\u0301"]) assert.deepEqual(bytesOf(encode(s, "utf-8")), [...new TextEncoder().encode(s)]);
});

// Values printed by CPython 3.13.
test("python-text-vs-bytes: results and errors match CPython", () => {
  assert.equal(bytesOf(encode("José", "cp1252")).map(hex).join(" "), "4A 6F 73 E9");
  const e = decode([0x4a, 0x6f, 0x73, 0xe9], "utf-8").fail!;
  assert.deepEqual([e.at, e.what, e.reason], [3, "0xe9", "unexpected end of data"]);
  assert.equal(decode([0x4d, 0xfc, 0x6c], "utf-8").fail!.reason, "invalid start byte");
  assert.equal(decode([0xe9, 0x20], "utf-8").fail!.reason, "invalid continuation byte");
  assert.equal(encode("Łukasz", "cp1252").fail!.at, 0);
  assert.equal(textOf(decode([0x80, 0x9f], "cp1252")), "€Ÿ");
  assert.deepEqual([0x81, 0x8d, 0x8f, 0x90, 0x9d].map((b) => decode([b], "cp1252").fail?.reason), new Array(5).fill("character maps to <undefined>"));
});

test("python-text-vs-bytes: scenario, UTF-8 read as Windows-1252 is wrong without an error", () => {
  const s = play(init(), { type: "guess", guess: "error" }, { type: "send" });
  assert.deepEqual([s.last!.got, s.last!.outcome], ["JosÃ©", "garbled"]);
  assert.ok(revealed(s));
  assert.equal(play(s, { type: "guess", guess: "wrong" }).guess, "error", "the guess is final");
});

test("python-text-vs-bytes: scenario, the other way round the reader stops", () => {
  const s = play(init(), { type: "writer", enc: "cp1252" }, { type: "reader", enc: "utf-8" }, { type: "send" });
  assert.equal(s.last!.outcome, "read-error");
  assert.ok(met(s, "loud"));
});

test("python-text-vs-bytes: ASCII hides the mistake, and one capital letter shows it by luck", () => {
  assert.equal(trip(cfg({ name: "Anna", reader: "cp1252" })).outcome, "found");
  assert.equal(trip(cfg({ name: "Ángel", reader: "cp1252" })).read!.fail!.what, "0x81");
  assert.ok(met(play(init(), { type: "name", name: "Anna" }, { type: "send" }), "ascii"));
});

test("python-text-vs-bytes: scenario, same look, other code points, and NFC repairs it", () => {
  let s = play(init(), { type: "reader", enc: "utf-8" }, { type: "form", form: "NFD" }, { type: "send" });
  assert.deepEqual([s.last!.outcome, [...s.last!.got!].length, bytesOf(s.last!.written).length], ["twin", 5, 6]);
  assert.equal(met(s, "twin"), false);
  s = play(s, { type: "tidy", on: true }, { type: "send" });
  assert.equal(s.last!.outcome, "found");
  assert.ok(met(s, "twin"));
});

test("python-text-vs-bytes: scenario, sending the result on garbles it further", () => {
  let s = play(init(), { type: "again" });
  assert.equal(s.trips.length, 0);
  s = play(s, { type: "send" }, { type: "again" });
  assert.equal(s.last!.got, "JosÃƒÂ©");
  assert.ok(met(s, "twice"));
  s = play(s, { type: "again" }, { type: "again" }, { type: "again" });
  assert.equal(s.last!.round, 4);
  assert.equal(canRepeat(s), false);
  assert.deepEqual(play(s, { type: "reset" }), init());
});

test("python-text-vs-bytes: a typed name is cut to twelve code points, and an empty one is not sent", () => {
  assert.equal([...play(init(), { type: "name", name: "😀".repeat(30) }).config.name].length, 12);
  assert.equal(play(init(), { type: "name", name: "" }, { type: "send" }).last, null);
});
