import { test } from "node:test";
import assert from "node:assert/strict";
import { HOSTS, PRESETS, SCHEMA, STAGES, handedOn, init, onePass, runPipeline, step, wrongUnit, type Action, type State } from "../src/playgrounds/compilers-pipeline-overview/model.ts";
import { parse } from "../src/playgrounds/pratt-parsing/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const calm = HOSTS.calm.values, hot = HOSTS.incident.values, idle = HOSTS.idle.values;
const stage = (src: string, host = calm) => { const p = runPipeline(src, host); return [p.stoppedAt, p.error]; };

test("pipeline: each preset is stopped by the stage the lesson names", () => {
  assert.deepEqual(stage(PRESETS[0].src), ["check", "1:15: unknown metric memm"]);
  assert.deepEqual(stage(PRESETS[1].src), ["lex", "1:19: unexpected character '@'"]);
  assert.equal(stage(PRESETS[2].src)[0], "parse");
  assert.deepEqual(stage(PRESETS[3].src), ["check", "1:15: > needs number, got text"]);
  assert.deepEqual(stage(PRESETS[4].src), [null, null]);
  assert.deepEqual(stage(PRESETS[4].src, idle), ["run", "division by zero"]);
  assert.deepEqual(stage(PRESETS[5].src, hot), [null, null]);
  assert.equal(runPipeline(PRESETS[5].src, hot).value, false);
});

test("pipeline: a rule must be true/false, and names like constructor are unknown", () => {
  assert.equal(stage("cpu + 1")[0], "check");
  assert.match(stage("constructor > 1")[1]!, /unknown metric/);
  assert.equal(stage("cpu > 0.1 > 0.2")[0], "check");
  assert.equal(stage('env == 1')[0], "check");
  assert.equal(stage('not (cpu > 0.9) and env == "prod"')[0], null);
});

test("pipeline: the one-pass evaluator hides the typo until cpu is high", () => {
  assert.deepEqual(onePass(PRESETS[0].src, calm), { value: false, error: null, read: 4, total: 7 });
  assert.equal(onePass(PRESETS[0].src, hot).error, "unknown metric memm");
  assert.equal(onePass(PRESETS[1].src, calm).error, null);
  assert.equal(onePass(PRESETS[2].src, calm).error, null);
});

test("pipeline: both designs agree on correct rules", () => {
  for (const src of ['cpu > 0.95 or mem > 0.9 and env == "prod"', "(cpu > 0.9 or mem > 0.9) and p99 > 300", "not cpu > 0.9 and -p99 < -100", "errors + 6 - 2 * 3 >= requests / 100", "false and (cpu > 1 or true) or true"])
    for (const h of [calm, hot, idle]) {
      const p = runPipeline(src, h);
      assert.equal(p.error, null, src);
      assert.equal(p.value, onePass(src, h).value, src);
    }
});

test("pipeline: every host has every metric in the schema", () => {
  for (const h of Object.values(HOSTS)) assert.deepEqual(Object.keys(h.values).sort(), Object.keys(SCHEMA).sort());
});

test("pipeline: every stage hands something on for a good rule", () => {
  const p = runPipeline("cpu > 0.9", hot);
  for (const s of STAGES) assert.ok(handedOn(p, s.id).length > 0);
  assert.equal(handedOn(p, "lower"), "LOAD cpu\nCONST 0.9\nGT\nRETURN");
  assert.equal(handedOn(p, "run"), "true: page on-call");
});

test("pipeline: playing all presets meets every goal and counts hidden mistakes", () => {
  let s = init();
  for (let i = 0; i < PRESETS.length; i++) s = run(s, { type: "preset", index: i }, { type: "save" });
  assert.deepEqual(s.goals, { lex: true, parse: true, check: true, run: false, none: true });
  assert.equal(s.hidden.length, 4);
  s = run(s, { type: "preset", index: 4 }, { type: "save" }, { type: "host", host: "idle" });
  assert.equal(s.goals.run, true);
  assert.equal(Object.keys(s.tried).length, 6);
  assert.deepEqual(Object.values(s.tried).filter((x) => x !== null).length, 4);
  assert.deepEqual(run(s, { type: "reset" }), init());
});

test("pipeline: editing clears the result, and an empty rule cannot be saved", () => {
  const s = run(init(), { type: "save" }, { type: "edit", src: "  " });
  assert.equal(s.saved, null);
  assert.equal(step(s, { type: "save" }), s);
  assert.equal(wrongUnit(parse("cpu > 0.9 and 50 < mem").tree), true);
  assert.equal(wrongUnit(parse("p99 > 300").tree), false);
});
