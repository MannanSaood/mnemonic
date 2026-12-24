import { test } from "node:test";
import assert from "node:assert/strict";
import { FREE_MB, PIECES, init, insidePs, leaks, memory, probes, step, type Action, type State } from "../src/playgrounds/kubernetes-containers-are-processes/model.ts";

const play = (...actions: Action[]): State => actions.reduce(step, init());
const ids = (s: State) => leaks(s).map((p) => p.id);
const start: Action = { type: "start" };

test("with every piece in place nothing leaks, and the job is still a host process", () => {
  const s = play(start);
  assert.deepEqual(ids(s), []);
  assert.deepEqual(insidePs(s.on), ["1 sh", "7 ps"]);
  assert.match(probes(s)[0].host, /4127/);
});

test("each missing piece opens its own leaks", () => {
  const want = { pid: ["ps", "kill"], root: ["ps", "files"], net: ["port"], mem: ["memory"] };
  for (const piece of PIECES) assert.deepEqual(ids(play(start, { type: "toggle", piece })), want[piece]);
});

test("a PID namespace with the host's /proc still lists every host process but cannot signal them", () => {
  const s = play(start, { type: "toggle", piece: "root" });
  assert.ok(insidePs(s.on).includes("812 postgres"));
  assert.equal(probes(s).find((p) => p.id === "kill")!.inside, "No such process");
});

test("the memory limit decides who is killed", () => {
  assert.deepEqual(memory(init()), { end: "job-killed", victim: "job", peak: 256 });
  const s = play(start, { type: "toggle", piece: "mem" });
  assert.ok(s.hog > FREE_MB);
  assert.equal(memory(s).victim, "postgres");
  assert.equal(memory(step(s, { type: "hog", mb: 500 })).end, "fits");
  assert.equal(memory(play({ type: "hog", mb: 200 })).end, "fits");
});

test("no piece hides the kernel, and removing all four gives a plain process", () => {
  const all = play(start, { type: "all", on: false });
  assert.deepEqual(ids(all), ["ps", "kill", "files", "port", "memory"]);
  assert.equal(probes(all)[5].inside, probes(init())[5].inside);
});

test("leaks found are remembered, only after the job has started; inputs are clamped; reset works", () => {
  assert.deepEqual(play({ type: "toggle", piece: "net" }).seen, {});
  const s = play(start, { type: "toggle", piece: "net" }, { type: "toggle", piece: "net" });
  assert.deepEqual(s.seen, { port: true });
  assert.equal(play({ type: "hog", mb: 99999 }).hog, 6000);
  assert.equal(play({ type: "limit", mb: 1 }).limit, 64);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
