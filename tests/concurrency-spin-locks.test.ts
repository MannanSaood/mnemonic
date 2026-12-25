import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, HOLDS, MAX_TRIED, RUN, WAYS, WORKERS, coresFor, init, isRun, revealed, simulate, step, verdict, view, type Action, type Hold, type State, type Way, type Workers } from "../src/playgrounds/concurrency-spin-locks/model.ts";

const T = "concurrency-spin-locks: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const run = (workers: Workers, hold: Hold, way: Way) => simulate({ workers, hold, way });

test(T + "with 16 swapping workers the lock is taken about a third as often as with 4", () => {
  const few = run(4, 2, "swap").takes, many = run(16, 2, "swap").takes;
  assert.ok(few > 3300 && few < 3500, `${few}`);
  assert.ok(many / few > 0.3 && many / few < 0.4, `${many}`);
  assert.equal(ANSWER, "third");
});

test(T + "reading first helps, and backing off helps more", () => {
  const swap = run(16, 2, "swap"), read = run(16, 2, "read"), back = run(16, 2, "back");
  assert.ok(read.takes > 1.4 * swap.takes && back.takes > 2 * read.takes);
  assert.ok(swap.writes > read.writes && read.writes > back.writes);
  assert.ok(run(4, 400, "swap").writes > 300 && run(4, 400, "read").writes < 6);
});

test(T + "short hold and a running holder: the loop beats sleeping at once", () => {
  for (const way of ["swap", "read", "back"] as const) assert.ok(run(4, 2, way).takes > 1.3 * run(4, 2, "sleep").takes);
});

test(T + "more workers than cores: the holder loses its core and loops make it wait", () => {
  for (const way of ["swap", "read", "back"] as const) {
    const r = run(8, 20, way);
    assert.ok(r.stalled > 0.3 * RUN && r.lostAt !== null && r.spin > 0.7);
    assert.ok(r.takes < 0.7 * run(8, 20, "mix").takes);
  }
  assert.ok(run(8, 20, "mix").stalled < 0.05 * RUN);
  for (const h of HOLDS) for (const w of WAYS) assert.equal(run(4, h, w).stalled, 0, "a worker per core never loses it");
});

test(T + "a long hold: the loop wins nothing and burns the cores", () => {
  const loop = run(4, 400, "back"), mix = run(4, 400, "mix");
  assert.ok(Math.abs(loop.takes - mix.takes) <= 4);
  assert.ok(loop.spin > 0.7 && mix.spin < 0.1);
});

test(T + "loop first, then sleep is never far from the best", () => {
  for (const w of WORKERS) for (const h of HOLDS) {
    const top = Math.max(...WAYS.map((x) => run(w, h, x).takes));
    assert.ok(run(w, h, "mix").takes > 0.85 * top, `${w} ${h}`);
  }
});

test(T + "one holder at a time, and the time adds up", () => {
  for (const w of WORKERS) for (const h of HOLDS) for (const way of WAYS) {
    const r = run(w, h, way);
    assert.ok(Math.abs(r.use + r.spin + r.call + r.idle - 1) < 1e-9);
    const held = r.spans.filter((s) => s.held).sort((a, b) => a.from - b.from);
    held.forEach((s, i) => { if (i) assert.ok(s.from >= held[i - 1].to, `${w} ${h} ${way}`); });
    assert.ok(r.spans.every((s) => s.core < coresFor(w)));
    const v = view({ workers: w, hold: h, way });
    assert.ok(v.to > v.from && v.from >= 0);
  }
});

test(T + "the guided run", () => {
  let s = play(init(), { type: "guess", guess: "four" }, { type: "run" });
  assert.equal(revealed(s), false);
  s = play(s, { type: "workers", workers: 16 });
  assert.equal(isRun(s), false);
  assert.match(verdict(s).text, /16 writes/);
  s = play(s, { type: "run" });
  assert.ok(revealed(s));
  assert.equal(play(s, { type: "guess", guess: "third" }).guess, "four", "no changing the guess afterwards");
  s = play(s, { type: "way", way: "back" }, { type: "run" });
  assert.equal(simulate(s).takes, 4049);
  s = play(s, { type: "workers", workers: 8 }, { type: "hold", hold: 20 }, { type: "run" });
  assert.match(verdict(s).text, /holder had no core/);
  s = play(s, { type: "way", way: "mix" }, { type: "run" });
  assert.equal(play(s, { type: "run" }), s);
  assert.ok(s.tried.length <= MAX_TRIED);
  assert.match(verdict({ workers: 4, hold: 2, way: "sleep" }).text, /sleeper/);
  assert.match(verdict({ workers: 4, hold: 400, way: "read" }).text, /waiting loops/);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
