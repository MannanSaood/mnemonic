import { test } from "node:test";
import assert from "node:assert/strict";
import { css, decide, init, layerRank, step, type Action, type Id, type State } from "../src/playgrounds/web-platform-the-cascade/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const ours: Action[] = (["C", "D", "E"] as Id[]).map((id) => ({ type: "layer", id, layer: "app" }));

test("cascade: without layers the id wins by specificity", () => {
  const o = decide(run(init(), { type: "start" }));
  assert.equal(o.winner, "B");
  assert.equal(o.decidedBy, "specificity");
});

test("cascade: a layer for the library is enough, and ours are then compared by specificity", () => {
  const s = run(init(), { type: "libraryLayer" });
  const o = decide(s);
  assert.equal(o.winner, "D");
  assert.deepEqual(o.steps.find((x) => x.name === "layer")!.left, ["C", "D", "E"]);
  assert.equal(s.solved?.id, "D");
});

test("cascade: a bare element selector in a later layer beats an id", () => {
  const s = run(init(), { type: "libraryLayer" }, { type: "layer", id: "C", layer: "none" }, { type: "layer", id: "D", layer: "library" }, { type: "layer", id: "E", layer: "library" });
  assert.deepEqual([decide(s).winner, decide(s).decidedBy], ["C", "layer"]);
});

test("cascade: the order of the layer names decides", () => {
  const s = run(init(), { type: "libraryLayer" }, ...ours);
  assert.equal(decide(s).winner, "D");
  assert.equal(decide(run(s, { type: "swapNames" })).winner, "B");
});

test("cascade: important rules reverse the layers", () => {
  let s = run(init(), { type: "libraryLayer" }, ...ours, { type: "important", id: "B" });
  assert.equal(decide(s).winner, "B");
  s = run(s, { type: "important", id: "D" });
  assert.equal(decide(s).winner, "B", "the earlier layer wins among important rules");
  s = run(s, { type: "layer", id: "D", layer: "none" });
  assert.ok(layerRank(s, "D") < layerRank(s, "B"), "no layer is the weakest when important");
});

test("cascade: equal rules are settled by order, and the stylesheet follows the state", () => {
  const s = run(init(), { type: "layer", id: "A", layer: "app" }, { type: "layer", id: "E", layer: "app" }, { type: "layer", id: "B", layer: "library" }, { type: "layer", id: "C", layer: "library" }, { type: "layer", id: "D", layer: "library" });
  assert.deepEqual([decide(s).winner, decide(s).decidedBy], ["E", "order"]);
  assert.match(css(s), /^@layer library, app;\n@layer app \{ \.btn/);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
