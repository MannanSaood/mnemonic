import { test } from "node:test";
import assert from "node:assert/strict";
import { CHALLENGES, CUSTOMERS, init, program, run, source, step, type Action, type Setup, type State } from "../src/playgrounds/python-properties-and-dynamic-attributes/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s);
const go: Action = { type: "run" };
const set = (setup: Partial<Setup>): Action => ({ type: "set", setup });

test("python-properties-and-dynamic-attributes: scenario, the typo gives None and everyone is charged", () => {
  const s = play(init(), { type: "guess", guess: "dry" }, go);
  assert.ok(s.revealed);
  assert.deepEqual([s.last!.end, s.last!.charged, s.last!.error], ["charged", CUSTOMERS, null]);
});

test("python-properties-and-dynamic-attributes: scenario, raising stops the job at the typo", () => {
  const s = play(init(), set({ missing: "strict" }), go);
  assert.equal(s.last!.error, "AttributeError: 'Settings' object has no attribute 'dry_rnu'");
  assert.deepEqual(s.last!.lines.map((l) => l.state), ["ok", "ok", "fail", "skipped"]);
  assert.equal(s.last!.charged, 0);
  assert.ok(met(s, "strict"));
});

test("python-properties-and-dynamic-attributes: scenario, a clean dry run calls __getattr__ once", () => {
  const s = play(init(), set({ missing: "strict", typo: false }), go);
  assert.equal(s.last!.end, "dry");
  assert.equal(s.last!.hooks, 1);
  assert.deepEqual(s.last!.lines.map((l) => l.hook), [false, false, true, false]);
  assert.ok(met(s, "dry"));
});

test("python-properties-and-dynamic-attributes: scenario, a timeout of 0 fails late or early", () => {
  let s = play(init(), set({ flag: 0 }), go);
  assert.deepEqual(s.last!.lines.map((l) => l.state), ["ok", "fail", "skipped", "skipped"]);
  assert.ok(s.late && !met(s, "early") && !s.revealed);
  s = play(s, set({ timeout: "property" }), go);
  assert.equal(s.last!.lines[0].state, "fail");
  assert.equal(s.last!.error, "ValueError: timeout must be above 0, got 0");
  assert.ok(met(s, "early"));
});

test("python-properties-and-dynamic-attributes: the job is the same for every settings class", () => {
  const base: Setup = { timeout: "attribute", missing: "lenient", typo: true, flag: 10 };
  assert.deepEqual(program(base), program({ ...base, timeout: "property", missing: "none" }));
  assert.match(source(base).join("\n"), /name, None\)/);
  assert.match(source({ ...base, timeout: "property" }).join("\n"), /@timeout\.setter/);
});

test("python-properties-and-dynamic-attributes: without __getattr__ nothing is forwarded, and reset restores", () => {
  const r = run({ timeout: "property", missing: "none", typo: false, flag: 10 });
  assert.match(r.error!, /'TenantSettings' object has no attribute 'dry_run'/);
  assert.equal(r.hooks, 0);
  const s = play(init(), go, { type: "guess", guess: "charged" });
  assert.equal(s.guess, null);
  assert.equal(play(s, set({ typo: false })).last, null);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
