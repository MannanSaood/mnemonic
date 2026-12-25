import { test } from "node:test";
import assert from "node:assert/strict";
import { CORES, LEVELS, ROWS, SHOWN, WORK, init, seconds, span, step, summary, time, type State } from "../src/playgrounds/algorithms-parallel-algorithms-work-and-span/model.ts";

test("one core does all the work", () => { assert.equal(time(init(), 1), WORK); assert.equal(seconds(WORK), "17.4 s"); });
test("no number of cores beats the limits work / cores and the longest chain", () => {
  for (const c of CORES) for (let m = 0; m < 2 ** SHOWN; m++) {
    const s = { split: Array.from({ length: SHOWN }, (_, i) => ((m >> i) & 1) === 1) }, t = time(s, c);
    assert.ok(t >= WORK / c - 1 && t >= span(s) * 0.999);
    assert.ok(t <= WORK / c + span(s) + LEVELS * LEVELS, `${c} ${m}`);
  }
});
test("scenario 1: 64 cores give 11.4 times, endless cores 13", () => {
  const s = step(init(), { type: "cores", cores: 64 });
  assert.ok(s.revealed);
  assert.equal((WORK / time(s, 64)).toFixed(1), "11.4");
  assert.equal((WORK / span(s)).toFixed(1), "13.0");
  assert.match(summary(s), /takes 1\.5 s and is 11\.4× faster.*last merge alone takes 0\.67 s, and 63 cores/);
});
test("scenario 2: splitting the last merge helps most, and all six bring 64", () => {
  const at = (...levels: number[]): State => levels.reduce((x, level) => step(x, { type: "split", level }), step(init(), { type: "cores", cores: 64 }));
  const gain = Array.from({ length: SHOWN }, (_, k) => time(at(), 64) - time(at(k), 64));
  assert.ok(gain.every((g, i) => i === 0 || g < gain[i - 1]));
  assert.ok(WORK / time(at(0, 1, 2, 3, 4, 5), 64) > 63.9);
  assert.equal(ROWS, 67108864);
  assert.deepEqual(step(at(1), { type: "reset" }), init());
});
