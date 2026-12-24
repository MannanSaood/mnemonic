import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS, canRun, init, simulate, step, type Action, type Config, type Role, type State } from "../src/playgrounds/reliability-incident-command/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const preset = (id: string) => PRESETS.find((p) => p.id === id)!.roles;
const sim = (roles: Role[], c: Partial<Config> = {}) => simulate({ roles, plan: "mitigate", commanderDebugs: false, ...c });

test("incident: five people without roles are slower than one", () => {
  const five = sim(preset("none")), one = sim(preset("alone"));
  assert.equal(five.mitigated, 72);
  assert.equal(one.mitigated, 57);
  assert.equal(five.found, one.found, "five people learn nothing sooner");
  assert.ok(five.repeated > 100);
  assert.ok(five.clash && !one.clash);
  assert.deepEqual(five.updates, []);
});

test("incident: three roles split the checks, avoid the clash and tell customers", () => {
  const r = sim(preset("roles"));
  assert.equal(r.mitigated, 22);
  assert.equal(r.repeated, 0);
  assert.equal(r.interrupted, 0);
  assert.equal(r.updates[0], 10);
  assert.equal(r.clash, false);
});

test("incident: each role has its own effect", () => {
  const d: Role = "debug";
  assert.equal(sim(["ops", d, d, d, d]).clash, false);
  assert.ok(sim(["ops", d, d, d, d]).repeated > 100, "operations alone does not split the work");
  assert.equal(sim(["comms", d, d, d, d]).interrupted, 0);
  assert.equal(sim(["command", d, d, d, d]).repeated, 0);
  assert.equal(sim(["command", d, d, d, d]).mitigated, 26, "the change waits for an owner");
  assert.equal(sim(["command", "ops", d, d, d]).mitigated, 22);
  assert.deepEqual(sim(["command", "ops", d, d, d]).updates, [], "fast, but nobody told customers");
});

test("incident: a commander who debugs brings the repeated work back", () => {
  const r = sim(preset("roles"), { commanderDebugs: true });
  assert.equal(r.mitigated, 42);
  assert.ok(r.repeated > 50);
});

test("incident: finding the bug first keeps payments down 35 minutes longer", () => {
  assert.equal(sim(preset("roles"), { plan: "cause" }).mitigated, 57);
  assert.equal(sim(preset("roles"), { plan: "cause" }).found, sim(preset("roles")).found);
});

test("incident: every lane has one activity per minute", () => {
  for (const p of PRESETS) for (const plan of ["mitigate", "cause"] as const) {
    const r = sim(p.roles, { plan });
    assert.ok(r.mitigated !== null);
    for (const l of r.lanes) assert.equal(l.slots.length, r.mitigated);
  }
});

test("incident: a role has one holder, and the reducer keeps runs until reset", () => {
  let s = run(init(), { type: "predict", value: "fast" }, { type: "run" });
  assert.equal(run(s, { type: "predict", value: "slow" }).prediction, "fast");
  s = run(s, { type: "role", person: 0, role: "command" }, { type: "role", person: 1, role: "command" });
  assert.deepEqual(s.config.roles.slice(0, 2), ["debug", "command"]);
  s = run(s, { type: "preset", id: "roles" }, { type: "run" });
  assert.deepEqual(s.runs.map((r) => r.run.mitigated), [22, 72]);
  assert.equal(canRun({ roles: ["command", "comms", "off", "off", "off"], plan: "mitigate", commanderDebugs: false }), false);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
