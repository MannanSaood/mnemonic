import test from "node:test";
import assert from "node:assert/strict";
import { CHAR, crosses, drawEdge, fitScale, layoutEdges, planEdge, routeOf, type Box } from "../src/lib/diagram-geometry.ts";

const box = (x: number, y: number, w = 100, h = 50): Box => ({ x, y, w, h });
const size = { width: 560, height: 270 };
const draw = (a: Box, b: Box, others: Box[] = [], paired = false) => drawEdge(a, b, planEdge(a, b, others, size, paired));
const clear = (pts: [number, number][], o: Box) => pts.every((p, i) => i === 0 || !crosses(pts[i - 1], p, o));

test("a box to the right is joined side to side, a box to the left from its right side", () => {
  assert.deepEqual(draw(box(0, 0), box(200, 80)), [[100, 25], [197, 105]]);
  assert.equal(routeOf(box(200, 0), box(0, 0)), "left");
  assert.deepEqual(draw(box(200, 0), box(0, 0)), [[200, 25], [103, 25]]);
});

test("stacked boxes are joined vertically, inside the part they share", () => {
  const a = box(0, 0), b = box(40, 100);
  assert.deepEqual(draw(a, b), [[70, 50], [70, 97]]);
  assert.deepEqual(draw(b, a), [[70, 100], [70, 53]]);
});

test("two arrows between the same boxes do not lie on top of each other", () => {
  const a = box(0, 0), b = box(200, 0), c = box(0, 100);
  assert.notEqual(draw(a, b, [], true)[0][1], draw(b, a, [], true)[0][1]);
  assert.notEqual(draw(a, c, [], true)[0][0], draw(c, a, [], true)[0][0]);
});

test("an arrow blocked by a box moves its ends when that is enough", () => {
  const a = box(0, 0, 100, 200), b = box(400, 0, 100, 200), o = box(200, 80);
  const pts = draw(a, b, [o]);
  assert.equal(pts.length, 2);
  assert.ok(clear(pts, o));
});

test("an arrow blocked completely goes around, and stays inside the drawing", () => {
  const a = box(20, 110), b = box(420, 110), o = box(200, 80, 120, 110);
  const pts = draw(a, b, [o]);
  assert.equal(pts.length, 4);
  assert.ok(clear(pts, o));
  assert.ok(pts.every(([x, y]) => x >= 0 && x <= size.width && y >= 0 && y <= size.height));
  const up = draw(box(200, 200, 100, 40), box(200, 10, 100, 40), [box(190, 100, 120, 40)]);
  assert.ok(up.length === 4 && clear(up, box(190, 100, 120, 40)));
});

test("a wide box reaches a far one through the gap between two columns", () => {
  const a = box(12, 206, 536, 44), b = box(160, 24, 170, 52), o = [box(12, 116, 130, 52), box(160, 116, 170, 52), box(350, 116, 198, 52)];
  const pts = draw(a, b, o);
  assert.equal(pts.length, 4);
  assert.ok(o.every((q) => clear(pts, q)));
  assert.deepEqual(pts[3], [245, 79]);
});

test("a box that contains one of the ends does not block the arrow", () => {
  assert.equal(draw(box(0, 100), box(300, 100), [box(250, 50, 200, 150)]).length, 2);
});

test("a label that has no room in the gap moves out of it and off the boxes", () => {
  const boxes = { a: box(12, 40, 120, 48), b: box(160, 40, 120, 48) };
  const l = layoutEdges(boxes, [{ from: "a", to: "b", label: "a long label" }], size).labels["a>b"];
  assert.equal(l.hits, 0);
  assert.ok(l.y <= 40 || l.y >= 96);
});

test("a label never leaves the drawing or covers another label", () => {
  const boxes = { a: box(450, 10), b: box(450, 200), c: box(300, 10) };
  const { labels } = layoutEdges(boxes, [{ from: "a", to: "b", label: "a long edge label" }, { from: "c", to: "b", label: "another label" }], size);
  assert.deepEqual(Object.values(labels).map((l) => l.hits), [0, 0]);
});

test("labels that fit keep their size, wider ones shrink to fit, never below the floor", () => {
  assert.equal(fitScale("log", CHAR.title, 118), 1);
  const s = fitScale("balances in memory", CHAR.sub, 112);
  assert.ok(s < 1 && "balances in memory".length * CHAR.sub * s <= 102.001);
  assert.equal(fitScale("x".repeat(200), CHAR.sub, 100), 0.72);
});

test("a label with one text per language gets the room of its longest text", () => {
  const boxes = { a: box(0, 0), b: box(220, 0) };
  const place = (label: string | Record<string, string>) => layoutEdges(boxes, [{ from: "a", to: "b", label }], size).labels["a>b"];
  assert.deepEqual(place({ go: "points", rust: "borrows" }), place("borrows"));
});
