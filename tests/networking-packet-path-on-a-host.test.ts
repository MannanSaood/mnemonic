import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES, ERRORS, dump, init, step, suspects, travel, type Action, type State } from "../src/playgrounds/networking-packet-path-on-a-host/model.ts";

const run = (...a: Action[]): State => a.reduce(step, init());

test("packet path: a healthy packet passes everything", () => {
  assert.equal(travel("none").stop, null);
  assert.equal(dump("tapB", "none"), "SYN, SYN-ACK, ACK");
});

test("packet path: tcpdump is behind the firewall on the way out and in front of it on the way in", () => {
  assert.equal(dump("tapA", "output"), "nothing");
  assert.equal(dump("tapB", "input"), "SYN, again and again");
  assert.equal(run({ type: "fault", value: "input" }).revealed, true);
});

test("packet path: three faults look the same to the program, two dumps separate them", () => {
  assert.deepEqual(suspects("input", []).sort(), ["input", "output", "wire"]);
  for (const f of ["input", "output", "wire"] as const) assert.deepEqual(suspects(f, ["tapA", "tapB"]), [f]);
  assert.equal(ERRORS.neighbour.code, "EHOSTUNREACH");
  assert.deepEqual(suspects("route", []), ["route"]);
});

test("packet path: the cases can be solved, and a guess counts once", () => {
  let s = run({ type: "case" });
  for (let i = 0; i < CASES.length; i++) {
    s = [{ type: "look", tap: "tapA" }, { type: "look", tap: "tapB" }, { type: "look", tap: "tapB" }].reduce((x, a) => step(x, a as Action), s);
    s = step(s, { type: "guess", value: suspects(s.fault, s.looked)[0] });
    s = step(s, { type: "guess", value: "route" });
    if (i < CASES.length - 1) s = step(s, { type: "case" });
  }
  assert.deepEqual(s.solved, [{ looks: 2, right: true }, { looks: 2, right: true }, { looks: 2, right: true }]);
  assert.equal(step(s, { type: "case" }), s);
  assert.equal(step(s, { type: "open" }).caseNo, null);
});
