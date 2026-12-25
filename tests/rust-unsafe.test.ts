import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CHALLENGES, RATES, attack, attacks, init, overruns, sound, step, type Action, type Check, type Design, type Fields, type Sig, type State } from "../src/playgrounds/rust-unsafe/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const run: Action = { type: "run" };
const all: Design[] = (["safe", "unsafe"] as Sig[]).flatMap((sig) => (["none", "count"] as Check[]).flatMap((check) => (["pub", "private"] as Fields[]).map((fields) => ({ sig, check, fields }))));

test("rust-unsafe: a check on a public count is not enough", () => {
  const s = play(init(), run);
  const r = attack(s, "meddler");
  assert.equal(r.kind, "overrun");
  assert.ok(r.cell! >= RATES.length);
  assert.equal(attack(s, "careless").kind, "none");
  assert.equal(ANSWER, "yes");
  assert.ok(s.revealed);
});

test("rust-unsafe: exactly three designs are sound, and each has private fields", () => {
  assert.deepEqual(all.filter(sound).map((d) => `${d.sig} ${d.check} ${d.fields}`), ["safe count private", "unsafe none private", "unsafe count private"]);
});

test("rust-unsafe: without a check, a safe function lets the careless caller read a stranger's memory", () => {
  const r = attack({ sig: "safe", check: "none", fields: "private" }, "careless");
  assert.equal(r.kind, "overrun");
  assert.match(r.text, /83\.02 %/);
});

test("rust-unsafe: an unsafe fn makes the careless caller stop and promise", () => {
  const d: Design = { sig: "unsafe", check: "none", fields: "private" };
  assert.match(attack(d, "careless").text, /E0133/);
  assert.equal(attack(d, "plain").value, RATES[2]);
  assert.equal(overruns({ ...d, fields: "pub" }), 1, "a careful caller is let down by a public count");
});

test("rust-unsafe: the borrow checker stays on in every design, and the ordinary call always works", () => {
  for (const d of all) {
    assert.match(attack(d, "alias").text, /E0499/);
    assert.equal(attack(d, "plain").kind, "right");
    assert.equal(attacks(d).length, 4);
  }
});

test("rust-unsafe: the guided scenarios meet every challenge, and reset clears", () => {
  const s = play(init(), run, { type: "fields", fields: "private" }, run, { type: "check", check: "none" }, run, { type: "sig", sig: "unsafe" }, run);
  assert.equal(s.done.length, CHALLENGES.length);
  assert.deepEqual(s.rows.map((r) => r.overruns), [1, 0, 1, 0]);
  assert.equal(play(s, run).rows.length, 4);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
