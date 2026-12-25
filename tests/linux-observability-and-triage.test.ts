import { test } from "node:test";
import assert from "node:assert/strict";
import { CAUSES, CURE, FIXES, RESOURCES, cpuBusy, init, machinePressure, pct, pressure, request, servicePressure, solved, step, total, type Action, type State } from "../src/playgrounds/linux-observability-and-triage/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);

test("triage: 80% in the service is 5% on the machine", () => {
  const s = init();
  assert.equal(total(request(s)), 200);
  assert.equal(pct(pressure(s, "memory")), "5.0%");
  assert.equal(pct(pressure(go(s, { type: "scope", value: "service" }), "memory")), "80%");
});

test("triage: twice the CPUs improves the machine's number and not the request", () => {
  const s = go(init(), { type: "fix", value: "bigger" });
  assert.equal(pct(machinePressure(s, "memory")), "2.5%");
  assert.ok(cpuBusy(s) < cpuBusy(init()));
  assert.equal(total(request(s)), 200);
  assert.equal(solved(s), false);
});

test("triage: each incident has exactly one cure, and it brings back 40 ms", () => {
  for (const c of CAUSES) for (const f of FIXES) {
    const s = go(init(), { type: "incident", value: c }, { type: "fix", value: f });
    assert.equal(solved(s), f === CURE[c]);
    assert.equal(total(request(s)) === 40, f === CURE[c], `${c} ${f}`);
  }
});

test("triage: a waiting neighbour shows on the machine, a remote wait shows nowhere", () => {
  const io = go(init(), { type: "incident", value: "io" });
  assert.ok(machinePressure(io, "io") > 0.15);
  assert.ok(servicePressure(io, "io") > 0.7);
  const cpu = go(init(), { type: "incident", value: "cpu" });
  assert.ok(machinePressure(cpu, "cpu") < 0.07 && servicePressure(cpu, "cpu") > 0.7);
  const remote = go(init(), { type: "incident", value: "remote" });
  for (const r of RESOURCES) assert.ok(servicePressure(remote, r) < 0.02 && machinePressure(remote, r) < 0.02);
  assert.ok(request(remote).remote > 180);
});

test("triage: tries are kept once each, a new incident clears them, reset starts over", () => {
  const s = go(init(), { type: "fix", value: "bigger" }, { type: "fix", value: "bigger" }, { type: "fix", value: "memhigh" });
  assert.equal(s.tries.length, 2);
  assert.equal(s.tries[1].after, 40);
  assert.deepEqual(go(s, { type: "incident", value: "cpu" }).tries, []);
  assert.deepEqual(go(s, { type: "guess", value: "high" }, { type: "reset" }), init());
});
