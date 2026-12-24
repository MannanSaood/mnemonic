import { test } from "node:test";
import assert from "node:assert/strict";
import { backupsKept, init, recover, step, type Action, type Event, type Setup, type State } from "../src/playgrounds/reliability-data-integrity/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const setup = (s: Partial<Setup> = {}): Setup => ({ replica: true, trash: false, backups: "nightly", keepDays: 7, drill: "weekly", ...s });
const event = (e: Partial<Event> = {}): Event => ({ mistake: "overwrite", noticed: 6, sizeGb: 600, ...e });

test("integrity: a replica saves you from a dead disk and from nothing else", () => {
  assert.equal(run(init(), { type: "run" }).runs[0].result.source, "nothing");
  assert.equal(recover(setup({ backups: "none" }), event({ mistake: "delete" })).source, "nothing");
  const disk = recover(setup({ backups: "none" }), event({ mistake: "disk" }));
  assert.equal(disk.source, "replica");
  assert.equal(disk.lost, 0);
  const alone = recover(setup({ replica: false }), event({ mistake: "disk", noticed: 480 }));
  assert.deepEqual([alone.lost, alone.back], [12, 5], "a dead disk is noticed at once");
});

test("integrity: nightly backups that nobody restored turn out to be empty", () => {
  const r = recover(setup({ drill: "never" }), event());
  assert.equal(r.source, "nothing");
  assert.ok(r.kept.length === 7 && r.kept.every((b) => b.state === "empty"));
});

test("integrity: a drilled nightly backup loses 12 hours, the change log loses none", () => {
  const nightly = recover(setup(), event()), log = recover(setup({ backups: "log" }), event());
  assert.deepEqual([nightly.lost, nightly.restore, nightly.meets], [12, 5, false]);
  assert.deepEqual([log.lost, log.restore, log.meets], [0, 6, true]);
});

test("integrity: noticing after the retention window leaves only damaged copies", () => {
  const late = event({ noticed: 20 * 24 });
  const r = recover(setup({ backups: "log" }), late);
  assert.equal(r.source, "nothing");
  assert.ok(r.kept.every((b) => b.state === "damaged"));
  assert.equal(recover(setup({ backups: "log", keepDays: 30 }), late).meets, true);
});

test("integrity: size alone can break the time goal", () => {
  const r = recover(setup({ backups: "log" }), event({ sizeGb: 2400 }));
  assert.equal(r.lost, 0);
  assert.equal(r.restore, 18);
  assert.equal(r.meets, false);
});

test("integrity: the trash undoes deletes for two weeks, never overwrites", () => {
  const s = setup({ trash: true, backups: "none" });
  assert.equal(recover(s, event({ mistake: "delete", noticed: 72 })).source, "trash");
  assert.equal(recover(s, event({ mistake: "delete", noticed: 480 })).source, "nothing");
  assert.equal(recover(s, event({ mistake: "overwrite" })).source, "nothing");
});

test("integrity: long retention without a drill falls back to an old backup", () => {
  const s = setup({ drill: "never", keepDays: 30 });
  assert.equal(recover(s, event()).lost, 252); // ten and a half days
  const log = recover({ ...s, backups: "log" }, event());
  assert.equal(log.lost, 0);
  assert.equal(log.restore, 26);
  assert.ok(backupsKept(s, event()).some((b) => b.state === "good"));
});

test("integrity: predictions lock after a run, and reset clears", () => {
  const s = run(init(), { type: "predict", value: "all" }, { type: "run" }, { type: "predict", value: "none" });
  assert.equal(s.prediction, "all");
  assert.deepEqual(run(s, { type: "reset" }), init());
});

test("integrity: a weekly restore still leaves three empty nights, and then the job is fixed", () => {
  const kept = backupsKept(setup({ keepDays: 30 }), event());
  assert.equal(kept.filter((b) => b.state === "empty").length, 3);
  assert.equal(kept[kept.length - 1].state, "good");
});
