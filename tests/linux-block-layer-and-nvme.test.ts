import { test } from "node:test";
import assert from "node:assert/strict";
import { HEAD, PAGES, complete, count, hddMs, init, ms, nvmeMs, orderOf, rate, requests, step, sweep, type Action, type Req, type State } from "../src/playgrounds/linux-block-layer-and-nvme/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const permute = (rs: Req[]): Req[][] => (rs.length < 2 ? [rs] : rs.flatMap((r, i) => permute([...rs.slice(0, i), ...rs.slice(i + 1)]).map((p) => [r, ...p])));

test("block layer: neighbours join, so ten pages become six requests", () => {
  assert.equal(requests(false).length, 10);
  const rs = requests(true);
  assert.deepEqual(rs.map((r) => [r.from, r.to]), [[62, 64], [9, 10], [91, 91], [15, 16], [40, 40], [77, 77]]);
  assert.equal(rs.reduce((n, r) => n + r.to - r.from + 1, 0), PAGES.length, "no page is lost");
});

test("block layer: on a hard disk merging and sorting each save time", () => {
  const plain = hddMs(requests(false)), merged = hddMs(requests(true)), sorted = hddMs(sweep(requests(true)));
  assert.deepEqual([ms(plain), ms(merged), ms(sorted)], ["127 ms", "85 ms", "56 ms"]);
});

test("block layer: the reader can beat the sweep, which only goes one way", () => {
  const all = permute(requests(true)).map(hddMs);
  assert.ok(Math.min(...all) < hddMs(sweep(requests(true))));
  assert.equal(ms(Math.min(...all)), "48 ms");
  const s = play(init(), ...[15, 9, 40, 62, 77, 91].map((id) => ({ type: "pick", id }) as Action));
  assert.ok(complete(s) && s.finished);
  assert.equal(ms(hddMs(orderOf(s))), "48 ms");
});

test("block layer: no cost when a request starts where the last one ended", () => {
  assert.equal(hddMs([{ id: 1, from: HEAD + 1, to: HEAD + 1 }, { id: 2, from: HEAD + 2, to: HEAD + 2 }]), 0);
});

test("block layer: on NVMe every order takes the same time", () => {
  assert.deepEqual([...new Set(permute(requests(true)).map(nvmeMs))], [0.08]);
  assert.equal(nvmeMs(requests(false)), 0.08);
});

test("block layer: a scheduler helps the hard disk at any number of cores", () => {
  for (const cores of [1, 4, 16]) {
    const none = rate("hdd", "none", cores), dl = rate("hdd", "deadline", cores), bfq = rate("hdd", "bfq", cores);
    assert.ok(dl.perSecond / none.perSecond > 1.4);
    assert.equal(bfq.perSecond, dl.perSecond, "the lock does not show");
    assert.equal(bfq.limit, "disk");
  }
});

test("block layer: on NVMe the lock becomes the limit when many cores ask", () => {
  const [none, dl, bfq] = (["none", "deadline", "bfq"] as const).map((x) => rate("nvme", x, 16));
  assert.deepEqual([none.limit, dl.limit, bfq.limit], ["disk", "lock", "lock"]);
  assert.deepEqual([count(none.perSecond), count(dl.perSecond), count(bfq.perSecond)], ["2.0 million", "1.4 million", "526,000"]);
  assert.equal(rate("nvme", "bfq", 4).perSecond, bfq.perSecond, "more cores do not help");
  const one = rate("nvme", "none", 1), oneDl = rate("nvme", "deadline", 1);
  assert.equal(one.limit, "cores");
  assert.ok(one.perSecond / oneDl.perSecond < 1.4);
});

test("block layer: controls", () => {
  let s = play(init(), { type: "predict", value: "none" }, { type: "pick", id: 40 }, { type: "pick", id: 40 }, { type: "pick", id: 63 });
  assert.deepEqual([s.picked, s.prediction, s.finished], [[40], "none", false]);
  s = play(s, { type: "merge", value: true });
  assert.deepEqual(s.picked, [40]);
  s = play(s, { type: "merge", value: false });
  assert.deepEqual(s.picked, []);
  s = play(s, ...requests(false).map((r) => ({ type: "pick", id: r.id }) as Action), { type: "predict", value: "same" });
  assert.deepEqual([s.finished, s.prediction], [true, "none"]);
  s = play(s, { type: "again" }, { type: "disk", value: "hdd" }, { type: "cores", value: 4 });
  assert.deepEqual([s.finished, s.picked.length, s.disk, s.cores], [true, 0, "hdd", 4]);
  assert.deepEqual([ms(0.08), count(71.2)], ["0.08 ms", "71"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
