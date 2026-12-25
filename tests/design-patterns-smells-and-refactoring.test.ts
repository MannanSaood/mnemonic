import { test } from "node:test";
import assert from "node:assert/strict";
import { HABITS, SMELLS, TICKETS, done, init, places, score, step, verdict, type Action, type SmellId, type State } from "../src/playgrounds/design-patterns-smells-and-refactoring/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const clean = (...ids: SmellId[]): Action[] => ids.map((smell) => ({ type: "clean", smell }));
const all: Action[] = TICKETS.map((t) => ({ type: "ship", ticket: t.id }));

test("smells: each ticket goes through one smell, and two smells are on nobody's way", () => {
  const hit = new Set(TICKETS.map((t) => t.through));
  assert.deepEqual(SMELLS.filter((s) => !hit.has(s.id)).map((s) => s.id), ["rounding", "plan"]);
  assert.equal(places(init(), "net45", "dates"), 3);
  assert.equal(places(init(), "net45", "rounding"), 0);
});

test("smells: patching everything touches 15 places and misses the disguised copy twice", () => {
  const s = go(init(), ...all);
  assert.ok(done(s));
  assert.deepEqual(score(s), { steps: 0, places: 15, slips: 2, idle: 0 });
  assert.match(verdict(s), /Two of the four/);
});

test("smells: cleaning what is in the way takes 10 steps and leaves 5 places", () => {
  const s = go(init(), ...clean("dates", "address", "print"), ...all);
  assert.deepEqual(score(s), { steps: 10, places: 5, slips: 0, idle: 0 });
  assert.match(verdict(s), /Every step you took/);
});

test("smells: cleaning everything first adds 9 steps and saves nothing", () => {
  const s = go(init(), ...clean(...SMELLS.map((x) => x.id)), ...all);
  assert.deepEqual(score(s), { steps: 19, places: 5, slips: 0, idle: 9 });
  assert.match(verdict(s), /9 of your refactoring steps/);
});

test("smells: three steps on the dates alone remove both slips", () => {
  const s = go(init(), ...clean("dates"), ...all);
  assert.deepEqual(score(s), { steps: 3, places: 11, slips: 0, idle: 0 });
  assert.match(verdict(s), /fair choice/);
});

test("smells: cleaning after the ticket has shipped helps only the next one", () => {
  const s = go(init(), { type: "ship", ticket: "net45" }, ...clean("dates"), { type: "ship", ticket: "weekend" });
  assert.deepEqual(s.shipped.map((x) => x.places), [3, 1]);
  assert.equal(score(s).slips, 1);
  assert.equal(places(s, "net45", "dates"), 3);
});

test("smells: the habits table matches play, repeats are ignored, reset starts over", () => {
  assert.deepEqual(HABITS.map((h) => [h.score.steps, h.score.places, h.score.slips]), [[0, 15, 2], [10, 5, 0], [19, 5, 0]]);
  const s = go(init(), ...all);
  assert.equal(go(s, ...all, ...clean("dates")), s);
  assert.deepEqual(go(s, { type: "reset" }), init());
});
