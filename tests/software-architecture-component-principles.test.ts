import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLASSES, CLASS_IDS, START, challengeDone, cycles, impact, init, instability, pkgDeps, quarter, step, uphill,
  type Action, type ClassId, type Pkg, type State,
} from "../src/playgrounds/software-architecture-component-principles/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const move = (cls: ClassId, to: Pkg): Action[] => [{ type: "select", cls }, { type: "move", to }];
const released = (s: State, c: ClassId) => impact(s.layout, c).filter((h) => h.released).map((h) => h.app);

test("components: an invoice layout change in shared releases all three applications, two for nothing", () => {
  const s = run(init(), { type: "predict", value: "3" }, { type: "ship" });
  assert.equal(s.revealed, true);
  assert.equal(s.shipped!.hits.filter((h) => h.released).length, 3);
  assert.equal(s.shipped!.hits.filter((h) => h.released && !h.needed).length, 2);
  assert.deepEqual(quarter(START), { releases: 54, wasted: 18 });
  assert.equal(CLASS_IDS.reduce((n, c) => n + CLASSES[c].changes, 0), 28);
});

test("components: moving InvoicePdf to invoicing leaves 6 for nothing", () => {
  const s = run(init(), ...move("InvoicePdf", "invoicing"));
  assert.deepEqual(released(s, "InvoicePdf"), ["invoicing"]);
  assert.deepEqual(quarter(s.layout), { releases: 42, wasted: 6 });
  assert.ok(challengeDone(s, "half") && !challengeDone(s, "zero") && !challengeDone(s, "cycle"));
});

test("components: Order in checkout and TaxRules in invoicing make a cycle, released as one", () => {
  const s = run(init(), ...move("InvoicePdf", "invoicing"), ...move("Order", "checkout"), ...move("TaxRules", "invoicing"));
  assert.deepEqual(cycles(s.layout), [["checkout", "invoicing"]]);
  assert.deepEqual(released(s, "CheckoutFlow"), ["checkout", "invoicing"]);
  assert.deepEqual(released(s, "InvoicePdf"), ["checkout", "invoicing"]);
  assert.deepEqual(quarter(s.layout), { releases: 53, wasted: 17 });
  assert.ok(challengeDone(s, "cycle"));
});

test("components: extracting Order and TaxRules into orders reaches zero, with every arrow pointing at less change", () => {
  const s = run(init(), ...move("InvoicePdf", "invoicing"), ...move("Order", "orders"), ...move("TaxRules", "orders"));
  assert.deepEqual(quarter(s.layout), { releases: 36, wasted: 0 });
  assert.deepEqual(cycles(s.layout), []);
  assert.ok(challengeDone(s, "zero"));
  for (const p of ["checkout", "invoicing", "payouts", "orders", "shared"] as Pkg[])
    for (const d of pkgDeps(s.layout, p)) assert.equal(uphill(s.layout, p, d), false, `${p} > ${d}`);
  assert.equal(instability(s.layout, "shared"), 0);
  assert.equal(instability(s.layout, "checkout"), 1);
  assert.equal(instability(s.layout, "orders"), 1 / 3);
});

test("components: at the start every arrow points at the package that changes most", () => {
  for (const p of ["checkout", "invoicing", "payouts"] as Pkg[]) assert.ok(uphill(START, p, "shared"));
});

test("components: one package for everything releases every application for every change", () => {
  const s = run(init(), ...CLASS_IDS.flatMap((c) => move(c, "shared")));
  assert.equal(quarter(s.layout).releases, 28 * 3);
});

test("components: moving to the same package does nothing, reset restores the start", () => {
  const s = run(init(), { type: "move", to: "shared" });
  assert.equal(s.moves, 0);
  assert.deepEqual(run(s, ...move("Order", "checkout"), { type: "reset" }), init());
});
