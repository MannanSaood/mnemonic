import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL, init, lowestOwner, passOn, rendering, revealed, step, verdict, works, type Action, type NodeId, type State } from "../src/playgrounds/react-sharing-state/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const type = (s: State) => step(s, { type: "typed", ran: rendering(s.owner, s.via) });

test("react-sharing-state: only App and OrdersPage are above both components that need the text", () => {
  assert.deepEqual(ALL.filter(works), ["app", "page"]);
  assert.equal(lowestOwner(), "page");
});

test("react-sharing-state: the counts that the lesson names", () => {
  const n = (o: NodeId, v: "props" | "own" | "big") => rendering(o, v).length;
  assert.deepEqual([n("search", "props"), n("page", "props"), n("app", "props")], [1, 6, 10]);
  assert.deepEqual([n("app", "own"), n("app", "big")], [5, 7]);
  assert.deepEqual(rendering("app", "big").filter((id) => !rendering("app", "own").includes(id)), ["account", "cart"]);
  assert.deepEqual([passOn("app", "props"), passOn("page", "props"), passOn("app", "own")], [["page"], [], []]);
});

test("react-sharing-state: playing the scenarios", () => {
  let s = type(go(init(), { type: "predict", value: "two" }));
  assert.match(verdict(s.last!), /cannot filter/);
  s = type(go(s, { type: "owner", id: "app" }));
  assert.ok(revealed(s) && go(s, { type: "predict", value: "ten" }).predict === "two");
  assert.match(verdict(s.last!), /Header, AccountMenu, Cart, OrdersPage have nothing/);
  s = type(go(s, { type: "owner", id: "page" }));
  assert.match(verdict(s.last!), /^6 components rendered: OrdersPage, which keeps the text/);
  s = type(go(s, { type: "via", value: "big" }));
  assert.equal(s.owner, "app");
  assert.deepEqual([...s.done].sort(), ["all", "big", "blind", "low"]);
  assert.equal(go(s, { type: "owner", id: "page" }).via, "props", "one big context stands at the top");
  assert.equal(s.renders, 1 + 10 + 6 + 7);
});
