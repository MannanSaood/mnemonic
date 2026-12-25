import { test } from "node:test";
import assert from "node:assert/strict";
import { SERVICES, START, challengeDone, init, step, stops, touchedByTable, units, type Action, type Design, type State } from "../src/playgrounds/software-architecture-quantum-and-coupling/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("quantum: one shared database makes five services one unit", () => {
  assert.equal(units(START).length, 1);
  assert.deepEqual(stops(START, "main"), SERVICES);
  assert.equal(units(START, { data: true, calls: false }).length, 1);
});

test("quantum: own databases alone do not help while every call waits", () => {
  const d: Design = { own: [...SERVICES], message: [] };
  assert.equal(units(d).length, 1);
  assert.deepEqual(stops(d, "mail"), ["checkout", "mail", "reports"]);
  assert.deepEqual(touchedByTable(d), []);
});

test("quantum: messages alone do not help while the database is shared", () => {
  const d: Design = { own: [], message: ["payments", "stock", "mail", "reports"] };
  assert.equal(units(d).length, 1);
  assert.deepEqual(stops(d, "mail"), ["mail"]);
  assert.deepEqual(stops(d, "main"), SERVICES);
});

test("quantum: untying both ways gives separate units", () => {
  const d: Design = { own: ["mail", "reports"], message: ["mail", "reports"] };
  assert.deepEqual(units(d), [["checkout", "payments", "stock"], ["mail"], ["reports"]]);
  assert.deepEqual(stops(d, "main"), ["checkout", "payments", "stock"]);
});

test("quantum: a part never stops a service outside its unit", () => {
  for (const own of [[], ["mail"], ["mail", "reports"], ["payments", "stock"]] as Design["own"][]) for (const message of [[], ["mail"], ["payments", "reports"]] as Design["message"][]) {
    const d = { own, message };
    for (const p of SERVICES) { const u = units(d).find((x) => x.includes(p))!; assert.ok(stops(d, p).every((s) => u.includes(s))); }
  }
});

test("quantum: the guided path reveals the answer and meets the challenges", () => {
  let s = run(init(), { type: "predict", value: "5" }, { type: "down", part: "main" });
  assert.ok(s.revealed);
  s = run(s, { type: "link", link: "mail" }, { type: "data", service: "mail" }, { type: "down", part: "mail" });
  assert.ok(challengeDone(s, "mail"));
  s = run(s, { type: "link", link: "reports" }, { type: "data", service: "reports" });
  assert.ok(challengeDone(s, "three"));
  s = run(s, { type: "reset" }, ...SERVICES.map((service): Action => ({ type: "data", service })));
  assert.ok(challengeDone(s, "own"));
  assert.deepEqual(run(s, { type: "reset" }), init());
});
