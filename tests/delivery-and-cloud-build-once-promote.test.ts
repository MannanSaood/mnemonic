import { test } from "node:test";
import assert from "node:assert/strict";
import { init, ship, step, type Action, type State } from "../src/playgrounds/delivery-and-cloud-build-once-promote/model.ts";

const play = (...a: Action[]): State => a.reduce(step, init());

test("three builds: no check has seen the file in production", () => {
  const s = play({ type: "run" });
  assert.equal(s.run!.builds, 3);
  assert.equal(new Set(s.run!.stops.map((x) => x.file)).size, 3);
  assert.deepEqual(s.run!.proof, []);
  assert.equal(s.run!.faults.length, 2);
  assert.ok(s.seen.unproven);
});

test("promoting a file with its settings inside sends payments to the practice account", () => {
  const s = play({ type: "set", value: { staging: "promote", production: "promote" } }, { type: "run" });
  assert.equal(s.run!.builds, 1);
  assert.equal(s.run!.proof.length, 2);
  assert.ok(s.seen.wrongSettings);
  assert.match(s.run!.faults[0], /practice account/);
});

test("one file, settings from outside, checked at start: no fault, and a stop that harms nobody", () => {
  const s = play({ type: "set", value: { staging: "promote", production: "promote", settings: "outside", check: true } }, { type: "run" });
  assert.deepEqual(s.run!.faults, []);
  assert.ok(s.run!.blocked && s.seen.clean && s.seen.blocked);
});

test("without the check a missing setting reaches customers", () => {
  const r = ship({ staging: "promote", production: "promote", settings: "outside", check: false });
  assert.equal(r.faults.length, 1);
  assert.equal(r.blocked, null);
});

test("a rebuild for production alone loses both checks, one for staging loses the tests", () => {
  assert.deepEqual(ship({ staging: "promote", production: "rebuild", settings: "outside", check: true }).proof, []);
  assert.deepEqual(ship({ staging: "rebuild", production: "promote", settings: "outside", check: true }).proof, ["load test"]);
});
