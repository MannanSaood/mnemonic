import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  GOAL, MAX_RUNNERS, TASKS, atLeast, atMost, chain, init, partsOf, schedule, splits, step, work, type Action, type Parts, type State,
} from "../src/playgrounds/math-for-cs-dags-partial-orders-and-scheduling/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const minutes = (parts: Parts, p: number) => Number(schedule(parts, p).minutes.toFixed(6));
const CASES: Parts[] = [{}, { e2e: 2 }, { e2e: 3 }, { compile: 2, e2e: 2 }, { unit1: 3, docs: 2 }, { compile: 3, e2e: 3, install: 2, image: 2, scan: 3 }];

t("dag: every schedule is legal", () => {
  for (const parts of CASES) for (let p = 1; p <= MAX_RUNNERS; p++) {
    const { bars } = schedule(parts, p);
    assert.equal(bars.length, TASKS.reduce((n, x) => n + partsOf(parts, x.id), 0));
    const end = (id: string) => Math.max(...bars.filter((b) => b.id === id).map((b) => b.end));
    for (const b of bars) {
      for (const n of TASKS.find((x) => x.id === b.id)!.needs) assert.ok(b.start >= end(n) - 1e-9, `${b.id} waits for ${n}`);
      assert.ok(b.runner < p);
      for (const o of bars) if (o !== b && o.runner === b.runner) assert.ok(o.end <= b.start + 1e-9 || o.start >= b.end - 1e-9, "one task at a time");
    }
  }
});

t("dag: work and chain limit every schedule, and enough runners reach the chain", () => {
  for (const parts of CASES) {
    for (let p = 1; p <= MAX_RUNNERS; p++) {
      const m = schedule(parts, p).minutes;
      assert.ok(m >= atLeast(parts, p) - 1e-9 && m <= atMost(parts, p) + 1e-9, `${p}: ${m}`);
    }
    assert.ok(Math.abs(schedule(parts, MAX_RUNNERS).minutes - chain(parts).minutes) < 1e-9);
    assert.ok(Math.abs(schedule(parts, 1).minutes - work()) < 1e-9);
  }
});

t("dag: the numbers the lesson quotes", () => {
  assert.equal(work(), 59);
  assert.deepEqual(chain({}), { minutes: 25, ids: ["checkout", "install", "codegen", "compile", "image", "e2e", "release"] });
  assert.deepEqual([1, 2, 3, 4, 16].map((p) => minutes({}, p)), [59, 33, 26, 25, 25]);
  assert.equal(chain({ e2e: 2 }).minutes, 20.5);
  assert.equal(chain({ e2e: 3 }).minutes, 19);
  assert.ok(chain({ e2e: 3 }).ids.includes("scan"), "the chain moves to the scan");
  const both = { compile: 2, e2e: 2 };
  assert.equal(chain(both).minutes, 17.5);
  assert.equal(minutes(both, 4), 20);
  assert.equal(minutes(both, 6), 18);
  assert.equal(minutes({ unit1: 2 }, 4), 25);
  assert.equal(minutes({ e2e: 2 }, 2), 33.5, "with two runners a split can even cost time");
  assert.equal(atMost(both, 6).toFixed(1), "24.4");
  assert.equal(atMost({}, 4).toFixed(1), "33.5");
});

t("dag: the guided path", () => {
  let s = play(init(), { type: "predict", value: "quarter" });
  assert.ok(!s.revealed);
  s = play(s, { type: "runners", value: 16 });
  assert.ok(s.revealed && s.done.stuck && !s.done.starved);
  assert.equal(s.before, schedule(s.parts, 16).minutes, "nothing gained");
  s = play(s, { type: "split", id: "unit1" });
  assert.ok(s.done.useless);
  s = play(s, { type: "join" }, { type: "split", id: "e2e" });
  assert.ok(!s.done.goal);
  s = play(s, { type: "split", id: "compile" });
  assert.ok(s.done.goal && splits(s) === 2 && schedule(s.parts, s.runners).minutes < GOAL);
  s = play(s, { type: "runners", value: 2 });
  assert.ok(s.done.starved);
  assert.equal(play(s, { type: "split", id: "release" }), s, "the release step stays whole");
  s = play(s, { type: "split", id: "e2e" });
  assert.equal(play(s, { type: "split", id: "e2e" }), s, "three parts at most");
  assert.deepEqual(play(s, { type: "reset" }), init());
});
