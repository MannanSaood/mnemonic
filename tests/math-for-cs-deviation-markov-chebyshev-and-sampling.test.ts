import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  AUDITS, NEW_WRONG, OLD_SHARE, OLD_WRONG, READS, TABLES, TRUTH, audit, histogram, init, newestRate, provenLimit, step, type Action, type State,
} from "../src/playgrounds/math-for-cs-deviation-markov-chebyshev-and-sampling/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);
const BIG = TABLES[1].rows;

t("sampling: reports are centred on the truth and four times the rows halve the distance", () => {
  let before = 0;
  for (const n of READS) {
    const run = audit(BIG, n, "random", 5);
    near(run.reports.reduce((a, b) => a + b, 0) / AUDITS, TRUTH, 0.002);
    const sd = Math.sqrt((TRUTH * (1 - TRUTH)) / n);
    near(run.reach / sd, 1.96, 0.35);
    if (before) near(before / run.reach, 2, 0.45);
    before = run.reach;
    assert.ok(run.missed / AUDITS <= provenLimit(n), "Chebyshev's limit holds");
    assert.equal(histogram(run.reports).reduce((a, b) => a + b, 0), AUDITS);
  }
});

t("sampling: the size of the table does not matter until every row is read", () => {
  near(audit(5_000, 800, "random", 1).reach / audit(BIG, 800, "random", 2).reach, 1, 0.15);
  const all = audit(5_000, 12_800, "random", 1);
  assert.equal(all.read, 5_000);
  assert.equal(all.missed + all.reach, 0);
});

t("sampling: the newest rows give one wrong answer again and again", () => {
  near(OLD_SHARE * OLD_WRONG + (1 - OLD_SHARE) * NEW_WRONG, TRUTH, 1e-12);
  assert.equal(newestRate(BIG, 51_200), 0.005);
  assert.equal(newestRate(5_000, 5_000), TRUTH);
  assert.equal(new Set(audit(BIG, 3_200, "newest", 1).reports).size, 1);
});

t("sampling: the guided path", () => {
  let s = play(init(), { type: "predict", value: "small" }, { type: "read", value: 200 }, { type: "run" });
  assert.ok(s.revealed && s.runs![1].missed > 100);
  assert.equal(play(s, { type: "predict", value: "same" }).prediction, "small", "the answer is locked");
  s = play(s, { type: "read", value: 800 }, { type: "run" });
  assert.ok(s.done.enough && !s.done.halve);
  s = play(s, { type: "read", value: 3_200 }, { type: "run" });
  assert.ok(s.done.halve);
  assert.deepEqual(s.history.map((h) => h.read), [200, 800, 3_200]);
  s = play(s, { type: "pick", value: "newest" });
  assert.equal(s.runs, null);
  s = play(s, { type: "run" });
  assert.ok(s.done.biased && s.runs![1].missed === AUDITS && s.history.length === 3);
  assert.equal(play(s, { type: "read", value: 7 }), s);
  assert.deepEqual(play(s, { type: "reset" }), init());
  for (let i = 0; i < 20; i++) assert.ok(audit(BIG, 200, "random", i).missed > AUDITS / 20, "200 rows are not enough");
});
