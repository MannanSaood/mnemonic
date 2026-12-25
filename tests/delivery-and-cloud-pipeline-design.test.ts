import { test } from "node:test";
import assert from "node:assert/strict";
import { choices, init, outlook, schedule, step, type Action, type State } from "../src/playgrounds/delivery-and-cloud-pipeline-design/model.ts";

const play = (...a: Action[]): State => a.reduce(step, init());
const total = (s: State) => schedule(s).total;

test("the list takes the sum of all steps and reports a lint error last", () => {
  const { bars, path } = schedule(init());
  assert.equal(total(init()), 46);
  assert.equal(path.length, 6);
  assert.equal(bars.find((b) => b.id === "lint")!.end, 46);
});

test("side by side takes 23 minutes, and a faster step off the path saves nothing", () => {
  const g = play({ type: "preset", value: "graph" });
  assert.equal(total(g), 23);
  assert.deepEqual(schedule(g).path, ["build", "browser"]);
  const i = step(g, { type: "fast", id: "integration" });
  assert.equal(total(i), 23);
  assert.ok(i.tried.offPath);
});

test("a faster browser step saves 6 minutes and not 9", () => {
  const g = play({ type: "preset", value: "graph" }, { type: "fast", id: "browser" });
  assert.equal(total(g), 17);
  assert.deepEqual(schedule(g).path, ["build", "integration"]);
  assert.ok(!g.tried.offPath);
});

test("bad news comes much sooner in the graph, for more machine time", () => {
  const l = outlook(init()), g = outlook(play({ type: "preset", value: "graph" }));
  assert.ok(g.firstNews < 8 && l.firstNews > 15);
  assert.ok(g.machine > l.machine);
  assert.ok(Math.abs(l.badShare - g.badShare) < 1e-9);
});

test("waiting for lint costs one minute and saves machines", () => {
  const g = play({ type: "preset", value: "graph" });
  const h = (["unit", "build"] as const).reduce((s, id) => step(s, { type: "after", id, value: "lint" }), g);
  assert.equal(total(h), 24);
  assert.ok(outlook(h).machine < outlook(g).machine);
});

test("no circles, and image tests stay behind the build", () => {
  const s = init();
  assert.ok(!choices(s.after, "build").includes("lint"));
  assert.ok(!choices(s.after, "scan").includes(null));
  assert.equal(step(s, { type: "after", id: "build", value: "unit" }), s);
});
