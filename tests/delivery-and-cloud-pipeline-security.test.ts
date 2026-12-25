import { test } from "node:test";
import assert from "node:assert/strict";
import { commands, init, step, type Action, type State } from "../src/playgrounds/delivery-and-cloud-pipeline-security/model.ts";

const play = (...a: Action[]): State => a.reduce(step, init());
const on = (value: "data" | "pin" | "split" | "short"): Action => ({ type: "toggle", value });
const all: Action = { type: "all" };
const stolen = (s: State) => Object.entries(s.results).filter(([, r]) => r.stolen).map(([k]) => k);

test("a shell finds commands in a title that ends the quotes, or in $( ) and backticks", () => {
  assert.deepEqual(commands("Fix typo in invoice"), []);
  assert.deepEqual(commands("Fix a; b & c"), []);
  assert.deepEqual(commands('Fix typo"; ./send-out "$DEPLOY_KEY'), ['./send-out "$DEPLOY_KEY"']);
  assert.deepEqual(commands("Fix $(whoami) now"), ["whoami"]);
  assert.deepEqual(commands("Fix `id`"), ["id"]);
  assert.deepEqual(commands('Say \\"; hello'), []);
});

test("without defences all three attacks get the key", () => {
  const s = play(all);
  assert.deepEqual(stolen(s), ["title", "tag", "fork"]);
  assert.equal(s.results.title!.hours, 72);
});

test("each defence closes its own way in", () => {
  assert.deepEqual(stolen(play(on("data"), all)), ["tag", "fork"]);
  assert.deepEqual(stolen(play(on("pin"), all)), ["title", "fork"]);
  assert.deepEqual(stolen(play(on("split"), all)), ["tag"]);
  assert.ok(play(on("split"), all).results.title!.ran);
});

test("a short key does not stop the theft, it ends it", () => {
  const s = play(on("short"), { type: "notice", value: 720 }, all);
  assert.equal(stolen(s).length, 3);
  assert.equal(s.results.fork!.hours, 0.25);
});

test("pin and split together let nothing out", () => {
  assert.deepEqual(stolen(play(on("pin"), on("split"), all)), []);
});

test("a harmless title steals nothing, and a new setting clears old results", () => {
  const s = play({ type: "title", value: "Fix typo" }, { type: "attack", value: "title" });
  assert.equal(s.results.title!.stolen, false);
  assert.deepEqual(step(s, on("pin")).results, {});
});
