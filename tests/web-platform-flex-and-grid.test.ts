import { test } from "node:test";
import assert from "node:assert/strict";
import { columns, edges, flex, init, step, sum, type Action, type State } from "../src/playgrounds/web-platform-flex-and-grid/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number[], b: number[]) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 0.01, `${a} vs ${b}`));

test("flex: grow 1 adds the same extra to different starts", () => {
  const s = run(init(), { type: "growAll" });
  assert.equal(sum(s).free, 60);
  near(sum(s).sizes, [60, 120, 80]);
  assert.equal(s.revealed, true);
});

test("flex: a start of 0 makes equal shares equal widths", () => {
  const s = run(init(), { type: "growAll" }, { type: "basis", basis: "zero" });
  near(sum(s).sizes, [260 / 3, 260 / 3, 260 / 3]);
});

test("flex: missing space is taken by shrink times start", () => {
  const s = run(init(), { type: "width", width: 166 });
  assert.equal(sum(s).free, -50);
  near(sum(s).sizes, [30, 75, 45]);
  const stiff = run(s, { type: "shrink", i: 1, by: -1 });
  near(sum(stiff).sizes, [20, 100, 30]);
});

test("flex: an item stops at zero and the others share the rest", () => {
  const r = flex(100, [{ basis: 40, grow: 0, shrink: 4 }, { basis: 100, grow: 0, shrink: 1 }]);
  near(r.sizes, [40 - 48 * (160 / 260), 100 - 48 * (100 / 260)]);
  const tight = flex(50, [{ basis: 40, grow: 0, shrink: 4 }, { basis: 100, grow: 0, shrink: 1 }]);
  near(tight.sizes, [0, 42]);
});

test("grid: columns come from the container", () => {
  assert.deepEqual(columns(276, 120), { n: 2, each: 134 });
  assert.equal(columns(100, 120).n, 1);
  assert.equal(columns(384, 120).n, 3);
});

test("board: edges are counted with a little tolerance, and each way is remembered", () => {
  assert.equal(edges([0, 100, 0.5, 130, 100]), 3);
  const s = run(init(), { type: "seen", edges: 5 }, { type: "board", board: "grid" }, { type: "seen", edges: 2 });
  assert.deepEqual(s.seen, { flex: 5, grid: 2 });
  assert.deepEqual(run(s, { type: "boardWidth", width: 400 }).seen, { flex: null, grid: null });
  assert.deepEqual(run(s, { type: "reset" }), init());
});
