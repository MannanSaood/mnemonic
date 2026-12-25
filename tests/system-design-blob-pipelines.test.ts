import { test } from "node:test";
import assert from "node:assert/strict";
import { FILE_MB, GIVE_UP_S, NETS, SIZES, best, init, shown, step, upload, type Action, type State } from "../src/playgrounds/system-design-blob-pipelines/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const go = (...sizes: (typeof SIZES)[number][]): Action[] => sizes.map((size) => ({ type: "run", size }));

test("blob-pipelines: on the train the whole file never arrives, and gigabytes are sent for nothing (the predict answer)", () => {
  const r = upload("train", 600);
  assert.deepEqual([r.done, r.keptMb, r.seconds], [false, 0, GIVE_UP_S]);
  assert.equal(r.sentMb, 4606);
  assert.equal(run(init(), ...go(25)).revealed, false);
  assert.equal(run(init(), ...go(600)).revealed, true);
});

test("blob-pipelines: pieces finish, a break costs at most one piece, and 25 MB is quickest on the train", () => {
  for (const size of SIZES.slice(1)) {
    const r = upload("train", size);
    assert.ok(r.done);
    assert.ok(r.sentMb - FILE_MB <= r.breaks * size);
  }
  const s = run(init(), ...go(1, 100, 25, 5));
  assert.equal(best(shown(s)).size, 25);
  assert.deepEqual(shown(s).map((r) => r.size), [100, 25, 5, 1]);
  assert.equal(upload("train", 25).seconds, 82.6);
  assert.equal(upload("train", 1).seconds, 231.2, "600 requests cost more than the breaks");
});

test("blob-pipelines: a piece that does not fit between two breaks never arrives", () => {
  assert.equal(upload("tunnel", 100).done, false);
  assert.equal(upload("tunnel", 25).done, true);
});

test("blob-pipelines: without breaks the whole file is fastest", () => {
  const all = SIZES.map((z) => upload("office", z));
  assert.equal(best(all).size, 600);
  assert.ok(all.every((r) => r.done && r.breaks === 0 && r.sentMb === FILE_MB));
});

test("blob-pipelines: spans join up and cover the run; everything is kept when done", () => {
  for (const n of NETS) for (const z of SIZES) {
    const r = upload(n.id, z);
    let t = 0;
    for (const x of r.spans) { assert.equal(x.from, t); assert.ok(x.to > x.from); t = x.to; }
    assert.ok(Math.abs(t - r.seconds) < 0.2);
    if (r.done) assert.equal(r.keptMb, FILE_MB);
  }
});

test("blob-pipelines: networks keep their own runs, a run is not repeated, reset clears", () => {
  let s = run(init(), ...go(25, 25), { type: "net", net: "tunnel" });
  assert.equal(s.runs.length, 1);
  assert.equal(shown(s).length, 0);
  s = run(s, ...go(5));
  assert.equal(shown(s).length, 1);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
