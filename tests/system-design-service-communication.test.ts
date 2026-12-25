import { test } from "node:test";
import assert from "node:assert/strict";
import { hour, init, pageMs, place, solved, step, type Action, type State, type StepId } from "../src/playgrounds/system-design-service-communication/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const later = (id: StepId): Action => ({ type: "mode", step: id, mode: "later" });
const honest: Action = { type: "text", text: "honest" };
const all: Action = { type: "all", mode: "later" };

test("service-communication: waiting for all adds up the times and loses 17 paid orders", () => {
  const h = hour(init());
  assert.equal(h.pageMs, 2460);
  assert.deepEqual(h.count, { ok: 34, told: 9, lost: 17, owed: 0, untrue: 0, cancelled: 0 });
  assert.equal(h.refunds, 17, "the card is charged before the parcel is booked");
});

test("service-communication: only the parcel as a message loses nothing, and the old text is untrue for 17", () => {
  const s = run(init(), later("parcel")), h = hour(s);
  assert.deepEqual([h.count.lost, h.count.untrue, h.longest], [0, 17, 20]);
  assert.equal(solved(s), false);
  const t = run(s, honest);
  assert.deepEqual([hour(t).count.owed, hour(t).count.untrue], [17, 0]);
  assert.ok(solved(t));
  assert.ok(solved(run(t, later("invoice"))));
  assert.equal(hour(run(t, later("invoice"))).pageMs, 970);
});

test("service-communication: all as messages is fast and errors never show, and declined cards read confirmed (the predict answer)", () => {
  assert.equal(init().revealed, false);
  const s = run(init(), all), h = hour(s);
  assert.ok(s.revealed);
  assert.equal(h.pageMs, 40);
  assert.deepEqual([h.count.lost, h.count.told, h.count.untrue], [0, 0, 26]);
  assert.equal(place(s, 4).fate, "untrue");
  const t = hour(run(s, honest));
  assert.deepEqual([t.count.untrue, t.count.cancelled], [0, 9], "honest text does not bring the customer back");
});

test("service-communication: charging before the stock is known costs refunds", () => {
  const h = hour(run(init(), later("stock"), later("parcel"), honest));
  assert.deepEqual([h.count.cancelled, h.refunds], [3, 3]);
});

test("service-communication: a broken queue loses orders as soon as one step uses it, and not before", () => {
  const down: Action = { type: "down", down: "queue" };
  assert.equal(hour(run(init(), down)).count.lost, 0);
  assert.equal(hour(run(init(), later("parcel"), down)).count.lost, 17);
  assert.equal(hour(run(init(), all, down)).count.lost, 20);
});

test("service-communication: an outage of a service nobody waits for loses nothing; no outage, no difference", () => {
  for (const id of ["stock", "payment", "parcel", "invoice"] as StepId[]) {
    const s = run(init(), { type: "down", down: id });
    assert.ok(hour(s).count.lost > 0);
    assert.equal(hour(run(s, later(id))).count.lost, 0);
  }
  assert.equal(hour(run(init(), { type: "down", down: "none" })).count.ok, 51);
  assert.equal(pageMs(init().modes), 2460);
});

test("service-communication: every order has one fate, predictions lock, reset restores the start", () => {
  const s = run(init(), { type: "predict", value: "error" }, all, { type: "predict", value: "confirmed" });
  assert.equal(s.prediction, "error");
  assert.equal(Object.values(hour(s).count).reduce((a, b) => a + b), 60);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
