import { test } from "node:test";
import assert from "node:assert/strict";
import {
  REQUESTS, autoRun, cumulative, current, finished, init, knowledgeOf, step, totals, visibleMarks,
  type Action, type ModuleId, type State,
} from "../src/playgrounds/managing-complexity/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const mark = (...ms: ModuleId[]): Action[] => ms.map((m) => ({ type: "mark", m }));

test("complexity: shipping needs at least one marked place (predict first)", () => {
  const s = run(init(), { type: "ship", mode: "patch" });
  assert.equal(s.at, 0);
  assert.equal(s.history.length, 0);
});

test("complexity: patching SMS where you can see the channel list misses the hidden copies", () => {
  const s0 = init();
  assert.deepEqual(visibleMarks(s0), ["order", "reset"]);
  const s = run(s0, ...mark("order", "reset"), { type: "ship", mode: "patch" });
  const o = s.history[0];
  assert.equal(o.places, 5, "four copies of the channel list plus the new SMS sender");
  assert.deepEqual(o.unmarked, ["retry", "settings"]);
  assert.equal(o.bugs.length, 2);
  assert.match(o.bugs[0].text, /dropped/);
  assert.equal(o.essential, 2);
  assert.ok(s.modules.includes("sms"));
  // the patch copied knowledge into the new sender, out of sight
  assert.deepEqual(o.spread.map((x) => `${x.k}:${x.m}`), ["retry:sms", "render:sms"]);
  assert.ok(s.places.retry.find((x) => x.m === "sms")!.hidden);
  // the missed copies are known now: the bug taught us
  assert.ok(s.places.channels.every((x) => !x.hidden));
});

test("complexity: marking every copy, hidden ones included, ships a patch with no bugs but the same cost", () => {
  let s = run(init(), { type: "xray", on: true });
  assert.ok(knowledgeOf(s, "retry", true).some((x) => x.k === "channels" && x.hidden));
  assert.ok(!knowledgeOf(s, "retry", false).some((x) => x.k === "channels"));
  s = run(s, ...mark("order", "reset", "retry", "settings"), { type: "ship", mode: "patch" });
  assert.equal(s.history[0].bugs.length, 0);
  assert.equal(s.history[0].places, 5);
});

test("complexity: putting the channel list in one place costs more today and finds every copy", () => {
  const s = run(init(), ...mark("order"), { type: "ship", mode: "central" });
  const o = s.history[0];
  assert.equal(o.bugs.length, 0);
  assert.deepEqual(o.required, ["order", "reset", "retry", "settings", "notifier"]);
  assert.deepEqual(o.unmarked, ["reset", "retry", "settings"], "found by the move, not by the reader");
  assert.equal(o.places, 6);
  assert.deepEqual(s.places.channels, [{ m: "notifier", hidden: false }]);
  const patched = autoRun("patch", 1)[0];
  assert.ok(o.lines > patched.lines, "the strategic version is the more expensive one on day one");
});

test("complexity: the second channel change costs two places after one-place, six after patching", () => {
  const c = autoRun("central");
  const p = autoRun("patch");
  assert.equal(REQUESTS[3].id, "whatsapp");
  assert.equal(c[3].places, 2, "the Notifier plus the WhatsApp sender");
  assert.equal(p[3].places, 6, "patches spread the channel list to the digest job");
  assert.equal(c[3].essential, p[3].essential, "the essential work is the same in both");
});

test("complexity: the cumulative curves cross; always-patch ends far more expensive and buggy", () => {
  const p = autoRun("patch");
  const c = autoRun("central");
  const pp = cumulative(p, "places"), cp = cumulative(c, "places");
  const pl = cumulative(p, "lines"), cl = cumulative(c, "lines");
  assert.ok(cp[0] > pp[0] && cl[0] > pl[0], "one-place starts behind");
  assert.ok(cp[7] < pp[7] && cl[7] < pl[7], "and finishes ahead");
  const cross = pp.findIndex((v, i) => v > cp[i]);
  assert.ok(cross >= 2 && cross <= 5, `the curves cross by request ${cross + 1}`);
  assert.equal(totals(c).bugs, 0);
  assert.ok(totals(p).bugs >= 10);
  // the last request: five places to know about against one
  assert.equal(p[7].mustKnow, 5);
  assert.equal(c[7].mustKnow, 1);
  assert.equal(c[7].places - c[7].essential, 0, "no accidental places left");
});

test("complexity: one patch after a one-place fix copies knowledge back out (erosion)", () => {
  let s = init();
  s = run(s, ...mark("order"), { type: "ship", mode: "central" }); // channels -> notifier
  assert.equal(s.places.channels.length, 1);
  s = run(s, ...visibleMarks(s).map((m) => ({ type: "mark", m }) as Action), { type: "ship", mode: "patch" }); // quiet hours, patched
  assert.deepEqual(s.places.channels.map((x) => x.m), ["notifier", "digest"]);
  assert.ok(s.places.channels[1].hidden);
});

test("complexity: the reader can finish all eight requests and the totals add up", () => {
  let s = init();
  for (let i = 0; i < REQUESTS.length; i++) {
    assert.equal(current(s)!.id, REQUESTS[i].id);
    s = run(s, ...visibleMarks(s).map((m) => ({ type: "mark", m }) as Action), { type: "ship", mode: i % 2 ? "central" : "patch" });
  }
  assert.ok(finished(s));
  const t = totals(s.history);
  assert.equal(t.patches + t.central, 8);
  assert.equal(t.places, cumulative(s.history, "places")[7]);
  assert.equal(run(s, { type: "ship", mode: "patch" }), s, "nothing to ship after the last request");
});

test("complexity: marking toggles and reset clears everything", () => {
  let s = run(init(), ...mark("order", "order", "digest"));
  assert.deepEqual(s.marks, ["digest"]);
  s = run(s, { type: "mark", m: "sms" });
  assert.deepEqual(s.marks, ["digest"], "a module that does not exist yet cannot be marked");
  s = run(s, { type: "reset" });
  assert.deepEqual(s, init());
});
