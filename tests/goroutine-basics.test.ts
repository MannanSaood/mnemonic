import { test } from "node:test";
import assert from "node:assert/strict";
import {
  G_STACK, N, RATE_PER_SEC, THREAD_STACK, cells, customerStatus, init, simulate, step,
  type Action, type Config, type State,
} from "../src/playgrounds/goroutine-basics/model.ts";

const base: Config = { design: "goroutines", pool: 20, limit: false, exit: "wait", loopvar: "go122" };
const sim = (c: Partial<Config>) => simulate({ ...base, ...c }).result;
const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const GiB = 1024 ** 3, MiB = 1024 ** 2;

test("goroutine-basics: scenario 1, goroutines reserve about 20 MB where threads reserve about 80 GB", () => {
  const g = sim({}), th = sim({ design: "threads" });
  assert.equal(g.delivered, N);
  assert.equal(th.delivered, N);
  assert.equal(g.peakStack, (N + 1) * G_STACK);
  assert.ok(g.peakStack < 21 * MiB && g.peakStack > 19 * MiB);
  assert.equal(th.peakStack, (N + 1) * THREAD_STACK);
  assert.ok(th.peakStack > 78 * GiB);
  assert.equal(th.peakThreads, N + 1, "one OS thread per email plus main");
  assert.ok(g.peakThreads <= 8, "goroutines share a handful of threads");
  assert.ok(Math.abs(g.seconds - th.seconds) <= 0.5, "for I/O-bound work both finish in about the same time");
});

test("goroutine-basics: scenario 2, main returning right away loses every send, with no 429 to show for it", () => {
  const r = sim({ exit: "return" });
  assert.equal(r.delivered, 0);
  assert.equal(r.lost, N);
  assert.equal(r.rejected, 0);
  assert.ok(r.cutOff);
});

test("goroutine-basics: scenario 2, a 2 s sleep passes for the fast sends and silently loses the slow tail", () => {
  const r = sim({ exit: "sleep" });
  assert.equal(r.lost, N / 20, "every 20th send takes 3 s and is cut off");
  assert.equal(r.delivered, N - N / 20);
  const w = sim({ exit: "wait" });
  assert.equal(w.lost, 0);
  assert.ok(!w.cutOff);
});

test("goroutine-basics: with a limit, g.Go blocks, so a main that forgets Wait loses only the last batch", () => {
  const r = sim({ design: "pool", exit: "return" });
  assert.ok(r.lost > 0 && r.lost <= 20, `lost ${r.lost}`);
});

test("goroutine-basics: scenario 3, unbounded fan-out against 100 req/s gets 9,900 rejections", () => {
  const g = sim({ limit: true });
  assert.equal(g.delivered, RATE_PER_SEC);
  assert.equal(g.rejected, N - RATE_PER_SEC);
  const th = sim({ design: "threads", limit: true });
  assert.equal(th.rejected, N - RATE_PER_SEC, "threads hit the same limit");
});

test("goroutine-basics: scenario 3, SetLimit(20) = 100 req/s x 0.2 s delivers everything; 50 does not", () => {
  const p20 = sim({ design: "pool", pool: 20, limit: true });
  assert.equal(p20.delivered, N);
  assert.equal(p20.rejected, 0);
  assert.ok(p20.peakAlive <= 20);
  const p50 = sim({ design: "pool", pool: 50, limit: true });
  assert.ok(p50.rejected > 0);
  const p10 = sim({ design: "pool", pool: 10, limit: true });
  assert.equal(p10.rejected, 0);
  assert.ok(p10.seconds > p20.seconds * 1.8, "half the limit, about twice the time");
});

test("goroutine-basics: without a downstream limit, a bigger pool is simply faster", () => {
  const t = [10, 20, 50, 200].map((pool) => sim({ design: "pool", pool }).seconds);
  for (let i = 1; i < t.length; i++) assert.ok(t[i] < t[i - 1], t.join(","));
});

test("goroutine-basics: scenario 4, go 1.21 loop variable sends every email to the last customer", () => {
  const r = sim({ loopvar: "go121" });
  assert.equal(r.delivered, N, "10,000 emails went out");
  assert.equal(r.reached, 1, "to one customer");
  assert.equal(r.maxToOne, N);
  const run = simulate({ ...base, loopvar: "go121" });
  assert.equal(run.received[N - 1], N);
});

test("goroutine-basics: go 1.21 with a limit gives duplicates and gaps", () => {
  const r = sim({ design: "pool", loopvar: "go121" });
  assert.ok(r.reached < N / 5 && r.reached > 1);
  assert.ok(r.maxToOne > 1 && r.maxToOne <= 20);
});

test("goroutine-basics: go.mod version has no effect on threads given the value as an argument", () => {
  const r = sim({ design: "threads", loopvar: "go121" });
  assert.equal(r.reached, N);
});

test("goroutine-basics: board cells add up and show lost customers after exit", () => {
  const run = simulate({ ...base, exit: "sleep" });
  const cs = cells(run, run.endTick);
  assert.equal(cs.length, 100);
  assert.equal(cs.reduce((a, c) => a + c.sent, 0), N - N / 20);
  assert.equal(cs.reduce((a, c) => a + c.lost, 0), N / 20);
  assert.equal(customerStatus(run, 19, 0), 0, "nothing finished at t=0");
  assert.equal(customerStatus(run, 19, run.endTick), 3);
});

test("goroutine-basics: the reducer plays a run, records it once, and reset clears", () => {
  let s = play(init(), { type: "guess", guess: "mb20" }, { type: "start" });
  assert.ok(s.run);
  assert.equal(s.cursor, 0);
  s = play(s, { type: "advance", ticks: 10 });
  assert.equal(s.runs.length, 0);
  s = play(s, { type: "advance", ticks: 10_000 }, { type: "advance", ticks: 5 });
  assert.equal(s.runs.length, 1);
  assert.equal(s.cursor, s.run!.endTick);
  s = play(s, { type: "config", patch: { design: "threads" } });
  assert.equal(s.run, null);
  s = play(s, { type: "finish" });
  assert.equal(s.runs.length, 2);
  assert.equal(s.runs[1].config.design, "threads");
  s = play(s, { type: "reset" });
  assert.equal(s.runs.length, 0);
  assert.equal(s.guess, null);
});

test("goroutine-basics: simulation is deterministic", () => {
  assert.deepEqual(sim({ design: "pool", pool: 50, limit: true }), sim({ design: "pool", pool: 50, limit: true }));
});
