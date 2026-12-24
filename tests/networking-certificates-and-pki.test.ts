import { test } from "node:test";
import assert from "node:assert/strict";
import { apply, CASES, init, nameMatches, outcome, step, worldOf, type CaseId, type Fix, type State } from "../src/playgrounds/networking-certificates-and-pki/model.ts";

const FIXES: Fix[] = ["intermediate", "renew", "reissue", "clock", "addRoot"];
const failing = (id: CaseId) => outcome(worldOf(id)).checks.map((c) => c.ok);

test("certificates: every case fails exactly one check", () => {
  assert.deepEqual(failing("missing"), [false, true, true]);
  assert.deepEqual(failing("root"), [false, true, true]);
  assert.deepEqual(failing("expired"), [true, false, true]);
  assert.deepEqual(failing("clock"), [true, false, true]);
  assert.deepEqual(failing("name"), [true, true, false]);
});

test("certificates: the second client tells a client fault from a server fault", () => {
  const other = Object.fromEntries(CASES.map((id) => [id, outcome(worldOf(id)).other]));
  assert.deepEqual(other, { missing: true, root: true, expired: false, clock: true, name: false });
});

test("certificates: only the right change repairs a case", () => {
  const works = (id: CaseId) => FIXES.filter((f) => outcome(apply(worldOf(id), f)).accepted);
  assert.deepEqual(works("missing"), ["intermediate"]);
  assert.deepEqual(works("root"), ["addRoot"]);
  assert.deepEqual(works("expired"), ["renew", "reissue"]);
  assert.deepEqual(works("clock"), ["clock"]);
  assert.deepEqual(works("name"), ["reissue"]);
});

test("certificates: the server change also repairs the other client", () => {
  assert.equal(outcome(apply(worldOf("expired"), "renew")).other, true);
  assert.equal(outcome(apply(worldOf("name"), "reissue")).other, true);
});

test("certificates: turning checks off connects, lets an impostor in and solves nothing", () => {
  const s = CASES.reduce<State>((st, id) => step(step(st, { type: "case", id }), { type: "fix", value: "skip" }), init());
  assert.deepEqual(s.solved, []);
  assert.equal(s.tries, 5);
  const o = outcome(apply(worldOf("missing"), "skip"));
  assert.equal(o.accepted, true);
  assert.equal(o.impostor, true);
  for (const f of FIXES) assert.equal(outcome(apply(worldOf("missing"), f)).impostor, false);
});

test("certificates: all five can be solved, and a wildcard covers one label", () => {
  const answer: Record<CaseId, Fix> = { missing: "intermediate", root: "addRoot", expired: "renew", clock: "clock", name: "reissue" };
  const s = CASES.reduce<State>((st, id) => step(step(st, { type: "case", id }), { type: "fix", value: answer[id] }), init());
  assert.equal(s.solved.length, 5);
  assert.equal(nameMatches("*.example.com", "api.example.com"), true);
  assert.equal(nameMatches("*.example.com", "a.api.example.com"), false);
  assert.equal(nameMatches("*.example.com", "example.com"), false);
});
