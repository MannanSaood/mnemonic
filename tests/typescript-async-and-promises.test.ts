import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { START, WAYS, init, simulate, step, type Action, type Call, type State, type Way } from "../src/playgrounds/typescript-async-and-promises/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const failing = (...names: string[]): Call[] => START.map((c) => ({ ...c, fails: names.includes(c.name) }));

/** A clock that jumps to the next timer once every promise callback has run. */
class Clock {
  now = 0;
  private timers: { at: number; run: () => void }[] = [];
  sleep(ms: number) { return new Promise<void>((run) => { this.timers.push({ at: this.now + ms, run }); }); }
  async drain() {
    for (;;) {
      await new Promise((r) => setImmediate(r));
      if (!this.timers.length) return;
      this.timers.sort((a, b) => a.at - b.at);
      const t = this.timers.shift()!;
      this.now = t.at;
      t.run();
    }
  }
}

/** The code shown in the playground, run for real. */
async function real(way: Exclude<Way, "forgot">, calls: Call[]) {
  const clock = new Clock();
  const log = calls.map(() => ({ start: -1, end: -1 }));
  const carriers = calls.map((c, i) => ({
    async quote() {
      log[i].start = clock.now;
      await clock.sleep(c.ms);
      log[i].end = clock.now;
      if (c.fails) throw new Error(c.name);
      return c.name;
    },
  }));
  const code = {
    async loop() { const quotes: string[] = []; for (const c of carriers) quotes.push(await c.quote()); return quotes; },
    async all() { return await Promise.all(carriers.map((c) => c.quote())); },
    async settled() {
      const results = await Promise.allSettled(carriers.map((c) => c.quote()));
      return results.filter((r) => r.status === "fulfilled").map((r) => r.value);
    },
  };
  let answerAt = -1, error = false, quotes = 0;
  void code[way]().then((q) => { quotes = q.length; }, () => { error = true; }).then(() => { answerAt = clock.now; });
  await clock.drain();
  return { log, answerAt, error, quotes };
}

test("typescript-async-and-promises: the timelines match the real promises", async () => {
  for (const calls of [START, failing("Express"), failing("Courier"), failing("Post", "Freight"), failing("Post", "Courier", "Express", "Freight")])
    for (const way of ["loop", "all", "settled"] as const) {
      const m = simulate(way, calls);
      const r = await real(way, calls);
      const at = `${way} ${calls.filter((c) => c.fails).map((c) => c.name)}`;
      assert.equal(m.answerAt, r.answerAt, at);
      assert.equal(m.error, r.error, at);
      assert.equal(m.quotes, r.quotes, at);
      m.bars.forEach((b, i) => {
        if (b.fate === "notStarted") assert.equal(r.log[i].start, -1, at);
        else assert.deepEqual({ start: b.start, end: b.end }, r.log[i], at);
      });
    }
});

test("typescript-async-and-promises: a loop adds the times up, starting together takes the longest", () => {
  assert.equal(simulate("loop", START).answerAt, 1850);
  assert.equal(simulate("all", START).answerAt, 800);
  assert.equal(simulate("settled", START).answerAt, 800);
});

test("typescript-async-and-promises: Promise.all answers at the first failure and the others keep running", () => {
  const s = go(init(), { type: "predict", value: "cancelled" }, { type: "way", value: "all" }, { type: "fails", index: 2, value: true });
  const r = simulate(s.way, s.calls);
  assert.equal(r.answerAt, 200);
  assert.ok(r.error);
  assert.equal(r.running, 3);
  assert.equal(r.unseen, 3);
  assert.ok(s.sawFailure && s.done.includes("orphans"));
  assert.equal(go(s, { type: "predict", value: "continue" }).predict, "cancelled", "locked after the reveal");
});

test("typescript-async-and-promises: allSettled keeps the three quotes that worked", () => {
  const r = simulate("settled", failing("Express"));
  assert.deepEqual({ q: r.quotes, e: r.error, at: r.answerAt, u: r.unseen }, { q: 3, e: false, at: 800, u: 0 });
});

test("typescript-async-and-promises: in a loop a failure stops the later calls from starting", () => {
  const r = simulate("loop", failing("Courier"));
  assert.deepEqual(r.bars.map((b) => b.fate), ["unseen", "failed", "notStarted", "notStarted"]);
  assert.equal(r.answerAt, 850);
});

test("typescript-async-and-promises: without await the answer is empty and the failure ends the process", () => {
  assert.deepEqual({ ...simulate("forgot", START), bars: 0 }, { bars: 0, answerAt: 0, error: false, quotes: 0, running: 4, unseen: 4, exitAt: null });
  const r = simulate("forgot", failing("Express"));
  assert.equal(r.exitAt, 200);
  assert.deepEqual(r.bars.map((b) => b.fate), ["killed", "killed", "failed", "killed"]);
  // the same thing in a real Node process: catch never runs, the exit code is 1, the slow call never ends
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", `
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const carriers = [{ async quote() { await wait(1); throw new Error("no quote"); } }, { async quote() { await wait(3000); console.log("slow done"); } }];
    async function quotesFor() { const quotes = []; carriers.forEach(async (c) => { quotes.push(await c.quote()); }); return quotes; }
    try { console.log("quotes", (await quotesFor()).length); } catch { console.log("caught"); }
  `], { encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "" } });
  assert.equal(child.status, 1);
  assert.equal(child.stdout.trim(), "quotes 0");
  assert.match(child.stderr, /no quote/);
});

test("typescript-async-and-promises: every challenge can be reached, and times stay in range", () => {
  const s = go(init(), { type: "way", value: "settled" }, { type: "fails", index: 0, value: true }, { type: "way", value: "forgot" }, { type: "way", value: "all" });
  assert.equal(new Set(s.done).size, 4);
  assert.equal(go(s, { type: "ms", index: 1, value: 9999 }).calls[1].ms, 1200);
  assert.equal(go(s, { type: "ms", index: 1, value: -4 }).calls[1].ms, 50);
  assert.deepEqual(go(s, { type: "reset" }), init());
  for (const w of WAYS) assert.equal(simulate(w, START).bars.length, 4);
});
