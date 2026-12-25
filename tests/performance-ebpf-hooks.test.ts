import { test } from "node:test";
import assert from "node:assert/strict";
import { HOOK_IDS, JOB_IDS, init, judge, revealed, solved, step, type Action, type Hook, type Job } from "../src/playgrounds/performance-ebpf-hooks/model.ts";

const play = (...a: Action[]) => a.reduce(step, init());
const pick = (job: Job, hook: Hook): Action[] => [{ type: "job", value: job }, { type: "hook", value: hook }];
const winners = (j: Job, updated: boolean) => HOOK_IDS.filter((h) => judge(h, j, updated).result === "works");

test("ebpf hooks: each job has a hook that survives the update", () => {
  for (const j of JOB_IDS) assert.ok(winners(j, true).length > 0, j);
  assert.deepEqual(winners("opens", false), ["tracepoint", "kprobe", "lsm"]);
  assert.deepEqual(winners("opens", true), ["tracepoint", "lsm"]);
  assert.deepEqual(winners("flood", false), ["xdp"]);
  assert.deepEqual(winners("plain", false), ["uprobe"]);
  assert.deepEqual(winners("block", false), ["lsm"]);
});

test("ebpf hooks: a tracepoint sees a program start and cannot stop it", () => {
  assert.equal(judge("tracepoint", "block", false).result, "watch");
  assert.equal(judge("kprobe", "block", false).result, "watch");
});

test("ebpf hooks: XDP knows packets and no process", () => {
  assert.equal(judge("xdp", "opens", false).result, "blind");
  assert.equal(judge("xdp", "plain", false).result, "blind");
});

test("ebpf hooks: a kprobe breaks with the update", () => {
  assert.equal(judge("kprobe", "opens", false).result, "works");
  assert.equal(judge("kprobe", "opens", true).result, "breaks");
});

test("ebpf hooks: playing all jobs", () => {
  let s = play({ type: "guess", value: "no" }, ...pick("opens", "kprobe"), ...pick("flood", "xdp"), ...pick("plain", "uprobe"));
  assert.ok(!revealed(s));
  s = [...pick("block", "tracepoint")].reduce(step, s);
  assert.ok(revealed(s));
  assert.equal(solved(s), 3);
  s = [...pick("block", "lsm"), { type: "update" } as Action].reduce(step, s);
  assert.equal(solved(s), 3);
  s = pick("opens", "tracepoint").reduce(step, s);
  assert.equal(solved(s), 4);
});
