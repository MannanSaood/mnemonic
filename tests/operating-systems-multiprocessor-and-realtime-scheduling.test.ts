import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CORES, COMPRESSORS, init, isRun, revealed, simulate, step, verdict, type Action, type State } from "../src/playgrounds/operating-systems-multiprocessor-and-realtime-scheduling/model.ts";

const T = "operating-systems-multiprocessor-and-realtime-scheduling: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const run = (cores: 1 | 2 | 4, compressors: 1 | 2 | 4, inherit = false) => simulate({ cores, compressors, inherit });

test(T + "on one core the heartbeat waits out the compressor", () => {
  const o = run(1, 1);
  assert.equal(String(o.worst), ANSWER);
  assert.equal(o.late, 3);
  assert.ok(o.lanes[0].cells.filter((c) => c === "wait-lock").length > 20);
});
test(T + "a free core helps until there are as many compressors as cores", () => {
  assert.equal(run(2, 1).worst, 4);
  assert.equal(run(2, 1).late, 0);
  assert.ok(run(2, 2).worst > 30 && run(4, 4).worst > 30);
  assert.equal(run(4, 2).late, 0);
});
test(T + "inheritance keeps every deadline in every setting", () => {
  for (const c of CORES) for (const z of COMPRESSORS) {
    const o = run(c, z, true);
    assert.ok(o.worst <= 4 && o.late === 0);
    assert.ok(verdict({ cores: c, compressors: z, inherit: true }).good);
  }
});
test(T + "never more threads running than cores, and never two holders", () => {
  for (const c of CORES) for (const z of COMPRESSORS) for (const i of [true, false]) {
    const { lanes } = run(c, z, i);
    lanes[0].cells.forEach((_, t) => {
      const now = lanes.map((l) => l.cells[t]);
      assert.ok(now.filter((x) => x === "run" || x === "locked").length <= c);
      assert.ok(now.filter((x) => x === "locked").length <= 1);
    });
  }
});
test(T + "the guided run", () => {
  const s = play(init(), { type: "guess", guess: "2" }, { type: "run" });
  assert.ok(revealed(s) && isRun(s) && step(s, { type: "guess", guess: "34" }).guess === "2");
  assert.equal(play(s, { type: "inherit", inherit: true }, { type: "run" }).tried.length, 2);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
