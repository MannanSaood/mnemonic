import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BUGS, GOAL_SECONDS, PREDICT_ANSWER, best, correctRun, hint, init, predictRevealed, report, seconds, step, why, wins,
  type Action, type Config, type Isolation, type State,
} from "../src/playgrounds/testing-testing-the-database/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const pg = (isolation: Isolation, workers: 1 | 4 = 1): Config => ({ engine: "postgres", isolation, workers });
const verdicts = (c: Config) => report(c).lines.map((l) => l.verdict);

test("database: scenario 1, the in-memory stand-in is green with every bug in", () => {
  for (const workers of [1, 4] as const) {
    const r = report({ engine: "memory", isolation: "rollback", workers });
    assert.equal(r.caught, 0);
    assert.equal(r.missed, BUGS.length);
    assert.equal(r.noise, 0);
  }
  const s = play(init(), { type: "predict", value: "all" }, { type: "run" });
  assert.ok(predictRevealed(s));
  assert.equal(PREDICT_ANSWER, "none");
});

test("database: scenario 2, Postgres with rollback catches two and hides three", () => {
  for (const w of [1, 4] as const) assert.deepEqual(verdicts(pg("rollback", w)), ["caught", "caught", "missed", "missed", "missed"]);
  assert.match(why(report(pg("rollback")).lines[2], pg("rollback")), /checked at commit/);
});

test("database: scenario 3, cleaning catches all five on one worker and turns noisy on four", () => {
  assert.deepEqual(verdicts(pg("clean")), Array(5).fill("caught"));
  const r = report(pg("clean", 4));
  assert.ok(r.noise > 0);
  assert.match(hint(r), /own tables/);
});

test("database: scenario 4, one schema per worker catches all five, in parallel, inside the goal", () => {
  const r = report(pg("schema", 4));
  assert.deepEqual(verdicts(pg("schema", 4)), Array(5).fill("caught"));
  assert.ok(wins(r));
  assert.ok(seconds(pg("clean")) > GOAL_SECONDS);
  // it is the only setup that meets the goal
  for (const i of ["none", "rollback", "clean", "schema"] as Isolation[]) for (const w of [1, 4] as const)
    assert.equal(wins(report(pg(i, w))), i === "schema" && w === 4);
});

test("database: without any cleanup, later tests fail on correct code", () => {
  const out = correctRun(pg("none"));
  assert.ok(out.note.ok);
  assert.equal(BUGS.filter((b) => !out[b.id].ok).length, 4);
});

test("database: each engine gives its own reason", () => {
  const by = Object.fromEntries(report(pg("clean")).lines.map((l) => [l.id, l.buggy.why]));
  assert.match(by.note, /too long/);
  assert.match(by.payment, /no such payment/);
  assert.match(by.ledger, /at commit/);
  assert.match(by.commit, /found 0/);
  assert.match(by.race, /found 2/);
});

test("database: history keeps one report per setup, best prefers bugs caught, reset clears", () => {
  const s = play(init(), { type: "run" }, { type: "run" }, { type: "engine", value: "postgres" }, { type: "run" }, { type: "isolation", value: "schema" }, { type: "workers", value: 4 }, { type: "run" });
  assert.equal(s.history.length, 3);
  assert.equal(best(s)!.cfg.isolation, "schema");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
