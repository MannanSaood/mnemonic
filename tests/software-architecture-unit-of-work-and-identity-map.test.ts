import { test } from "node:test";
import assert from "node:assert/strict";
import {
  START, init, program, runTo, step, verdict, wanted, writes,
  type Action, type Settings, type State,
} from "../src/playgrounds/software-architecture-unit-of-work-and-identity-map/model.ts";

const base = init().set;
const full = (w: "apart" | "session", s: Settings) => runTo(w, s, program(s).length);
const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("unit of work: saving separately loses the discount and still uses the coupon", () => {
  const w = full("apart", base);
  assert.deepEqual(w.db, { total: 8300, gift: true, used: true });
  assert.equal(writes(w), 3);
});

test("unit of work: a session keeps both changes with one read of the order and two writes", () => {
  const w = full("session", base);
  assert.deepEqual(w.db, { total: 7800, gift: true, used: true });
  assert.equal(writes(w), 2);
  assert.equal(w.sql.filter((q) => q === "SELECT order").length, 1);
});

test("unit of work: a transaction hides the half-written states but does not bring the discount back", () => {
  const s = { ...base, tx: true };
  for (let p = 0; p < program(s).length; p++) assert.equal(verdict(s, runTo("apart", s, p).db), "untouched");
  assert.equal(full("apart", s).db.total, 8300);
});

test("unit of work: a power cut after the coupon's save leaves half an edit, and the session none", () => {
  const pos = program(base).indexOf("markCoupon") + 1;
  assert.deepEqual(runTo("apart", base, pos).db, { total: 7500, gift: false, used: true });
  assert.deepEqual(runTo("session", base, pos).db, START);
});

test("unit of work: with the coupon first, both sides agree", () => {
  const s: Settings = { ...base, first: "coupon" };
  assert.deepEqual(full("apart", s).db, wanted(s));
  assert.deepEqual(full("session", s).db, wanted(s));
});

test("unit of work: the session is right for every setting, and before its commit it has written nothing", () => {
  for (const first of ["page", "coupon"] as const) for (const tx of [true, false]) for (const wrap of [true, false]) for (const coupon of [true, false]) {
    const s = { first, tx, wrap, coupon };
    assert.deepEqual(full("session", s).db, wanted(s));
    for (let p = 0; p < program(s).length; p++) assert.deepEqual(runTo("session", s, p).db, START);
  }
});

test("unit of work: an order that was only read is not written by the session", () => {
  const s = { ...base, wrap: false, coupon: false };
  assert.equal(writes(full("session", s)), 0);
  assert.equal(writes(full("apart", s)), 1);
});

test("unit of work: stepping, cutting and changing settings", () => {
  let st = run(init(), { type: "predict", value: "78" }, { type: "next" }, { type: "next" }, { type: "cut" }, { type: "next" });
  assert.equal(st.pos, 2);
  assert.equal(st.cut, true);
  assert.equal(st.revealed, false);
  st = run(st, { type: "end" }, { type: "predict", value: "83" });
  assert.equal(st.revealed, true);
  assert.equal(st.predict, "78");
  assert.equal(run(st, { type: "cut" }).cut, false);
  assert.equal(run(st, { type: "set", set: { tx: true } }).pos, 0);
  assert.deepEqual(run(st, { type: "reset" }), init());
});
