import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  CORE, HOME, IMPORTER, INCIDENTS, LONG, MAX_RELEASES, STATUS, init, linksTo, shares, site, step, type Action, type State,
} from "../src/playgrounds/math-for-cs-random-walks-and-pagerank/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);
const top = (xs: number[]) => xs.indexOf(Math.max(...xs));

t("random walk: the numbers the lesson quotes", () => {
  const links = site(8, true), count = linksTo(links), rank = shares(links, 0.15)!;
  assert.deepEqual([count[HOME], count[IMPORTER], count[CORE]], [4, 8, 0]);
  near(rank[HOME], 0.244, 0.0005);
  near(rank[IMPORTER], 0.073, 0.0005);
  near(rank[CORE], 0.0094, 0.0001);
  near(rank.reduce((a, b) => a + b, 0), 1, 1e-9);
  assert.equal(top(count), IMPORTER);
  assert.equal(top(shares(site(60, true), 0.15)!), HOME, "even 60 release pages do not win");
  near(shares(site(60, true), 0.15)![IMPORTER], 0.115, 0.0005);
  assert.equal(shares(links, 0), null);
});

t("random walk: visits approach the exact shares", () => {
  for (const jump of [0.15, 0.5]) for (const home of [true, false]) {
    let s = play(init(), { type: "jump", value: jump });
    if (!home) s = play(s, { type: "status" });
    s = play(s, { type: "walk", steps: 200_000 });
    const exact = shares(site(8, home), jump)!;
    exact.forEach((x, p) => near(s.visits[p] / s.steps, x, 0.01));
    assert.equal(s.visits.reduce((a, b) => a + b, 0), s.steps);
  }
});

t("random walk: the guided path", () => {
  let s = play(init(), { type: "predict", value: "importer" }, { type: "walk", steps: 1 });
  assert.ok(s.steps === 1 && !s.revealed);
  s = play(s, { type: "walk", steps: LONG });
  assert.ok(s.revealed && s.done.count);
  assert.equal(top(s.visits), HOME);
  assert.equal(play(s, { type: "predict", value: "home" }).prediction, "importer", "the answer is locked");
  s = play(s, { type: "status" }, { type: "jump", value: 0 }, { type: "walk", steps: LONG });
  assert.ok(s.done.trap && (s.visits[STATUS] + s.visits[INCIDENTS]) / s.steps > 0.95);
  s = play(s, { type: "jump", value: 0.15 }, { type: "walk", steps: LONG });
  assert.ok(s.done.free && s.visits[HOME] / s.steps > 0.1);
  s = play(s, { type: "releases", by: 9 });
  assert.equal(s.releases, MAX_RELEASES);
  assert.equal(play(s, { type: "releases", by: 1 }), s);
  assert.equal(s.steps, 0, "a changed site starts a new walk");
  assert.deepEqual(play(s, { type: "reset" }), init());
});
