import { test } from "node:test";
import assert from "node:assert/strict";
import { RECORDS, init, step, time, type Action, type State } from "../src/playgrounds/linux-the-read-path-end-to-end/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const ALL: Action = { type: "all" };
const off = (part: "buffer" | "cache" | "ahead"): Action => ({ type: "toggle", part });

test("read path: with every layer, 8,192 reads become 128 system calls and 11 device requests", () => {
  const s = go(init(), ALL);
  assert.deepEqual(s.asked, { buffer: 8192, cache: 128, device: 11 });
  assert.equal(s.answered.buffer + s.answered.cache + s.answered.device, RECORDS);
  assert.ok(s.us > 10_000 && s.us < 20_000, time(s.us));
});

test("read path: the first three reads show who answers", () => {
  const a = go(init(), { type: "read" }), b = go(a, { type: "read" });
  assert.equal(a.recent[0].layer, "device");
  assert.equal(b.recent[1].layer, "buffer");
  let s = b;
  while (s.recent[s.recent.length - 1].layer !== "cache") s = go(s, { type: "read" });
  assert.equal(s.at, 65, "record 65 needs a new buffer, and readahead has its pages already");
  const us = s.recent[s.recent.length - 1].us;
  assert.ok(us > 0.5 && us < 2);
  assert.ok(a.us > 1000);
});

test("read path: the second run never reaches the device", () => {
  const s = go(init(), ALL, ALL);
  assert.equal(s.asked.device, 0);
  assert.equal(s.runs[1].warm, true);
  assert.ok(s.runs[1].us * 20 < s.runs[0].us);
  assert.equal(go(s, { type: "drop" }, ALL).asked.device, 11);
});

test("read path: each layer that is switched off passes its work down", () => {
  assert.deepEqual(go(init(), off("ahead"), ALL).asked, { buffer: 8192, cache: 128, device: 256 });
  assert.deepEqual(go(init(), off("buffer"), ALL).asked, { buffer: 0, cache: 8192, device: 11 });
  assert.deepEqual(go(init(), off("cache"), ALL).asked, { buffer: 8192, cache: 0, device: 128 });
  const none = go(init(), off("cache"), off("buffer"), ALL);
  assert.deepEqual(none.asked, { buffer: 0, cache: 0, device: 8192 });
  assert.ok(none.us > 8e6 && none.us < 9e6, time(none.us));
});

test("read path: a faster device helps in proportion to how often it is asked", () => {
  const nvme: Action = { type: "device", value: "nvme" };
  assert.ok(go(init(), nvme, ALL).us < go(init(), ALL).us / 5);
  const a = go(init(), ALL, ALL).us, b = go(init(), nvme, ALL, ALL).us;
  assert.equal(a, b);
});

test("read path: a changed setup starts cold, runs are kept, and reset clears them", () => {
  const s = go(init(), ALL, off("buffer"));
  assert.equal(s.cached, 0);
  assert.equal(s.at, 0);
  assert.equal(s.runs.length, 1);
  assert.equal(go(s, ALL, ALL, ALL, ALL, ALL, ALL).runs.length, 5);
  assert.deepEqual(go(s, { type: "reset" }), init());
  assert.deepEqual([time(0.02), time(1.2), time(80), time(1500), time(8.2e6)], ["0.02 µs", "1.2 µs", "80 µs", "1.5 ms", "8.2 s"]);
});
