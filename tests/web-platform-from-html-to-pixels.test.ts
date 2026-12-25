import { test } from "node:test";
import assert from "node:assert/strict";
import { init, original, revealed, simulate, step, type Action, type State } from "../src/playgrounds/web-platform-from-html-to-pixels/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const at = (s: State) => simulate(s).paint;

test("pixels: plain scripts hold the text until all three have run", () => {
  const r = simulate(init());
  assert.equal(r.paint, 520);
  assert.deepEqual(r.waits, ["analytics", "vendor", "app"]);
});

test("pixels: halving the largest file helps, defer helps more", () => {
  const half = run(init(), { type: "half" });
  assert.equal(at(half), 380);
  const s = run(half, { type: "half" }, { type: "allDefer" });
  assert.equal(at(s), 260);
  assert.deepEqual(simulate(s).waits, ["fonts"]);
  assert.equal(simulate(s).bars.app.failed, false);
  assert.ok(revealed(s));
  assert.deepEqual(s.tried, { smaller: 140, moved: 260 });
});

test("pixels: async loses the order of vendor.js and app.js", () => {
  const s = run(init(), { type: "allDefer" }, { type: "mode", id: "vendor", mode: "async" }, { type: "mode", id: "app", mode: "async" });
  assert.equal(simulate(s).bars.app.failed, true);
  const plain = run(init(), { type: "mode", id: "vendor", mode: "async" }, { type: "mode", id: "app", mode: "async" });
  assert.equal(simulate(plain).bars.app.failed, true);
  assert.equal(at(plain), 280, "analytics is still plain and runs after the styles");
});

test("pixels: a stylesheet below the text no longer holds it", () => {
  let s = run(init(), { type: "allDefer" });
  for (let i = 0; i < 4; i++) s = step(s, { type: "move", id: "fonts", by: 1 });
  assert.equal(at(s), 230);
});

test("pixels: a script moved below the text lets it through, and a plain script waits for styles above it", () => {
  let s = init();
  for (const id of ["app", "vendor", "analytics"] as const) for (let i = 0; i < 1; i++) s = step(s, { type: "move", id, by: 1 });
  assert.equal(s.order.indexOf("text"), 2);
  assert.equal(at(s), 260, "only the stylesheets are left to wait for");
  assert.equal(simulate(init()).bars.analytics.runFrom, 260);
});

test("pixels: no two scripts run at once, in any setting", () => {
  const modes = ["plain", "defer", "async"] as const;
  for (const a of modes) for (const v of modes) for (const p of modes) for (const rtt of [10, 100, 400]) {
    const s: State = { ...init(), modes: { analytics: a, vendor: v, app: p }, rtt };
    const r = simulate(s);
    const runs = (["analytics", "vendor", "app"] as const).map((id) => r.bars[id]).sort((x, y) => x.runFrom! - y.runFrom!);
    for (let i = 1; i < 3; i++) assert.ok(runs[i].runFrom! >= runs[i - 1].runTo!, `${a} ${v} ${p}`);
    for (const b of runs) assert.ok(b.runFrom! >= b.loaded);
    assert.ok(r.paint <= original(rtt).paint);
  }
  assert.deepEqual(run(init(), { type: "half" }, { type: "reset" }), init());
});
