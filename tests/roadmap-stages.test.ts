import test from "node:test";
import assert from "node:assert/strict";
import { computeRoadmap, stagesOf } from "../src/lib/roadmap.ts";
import { getOutline, getTracks, listRoadmaps, listTopics } from "../src/lib/content.ts";
import type { RoadmapProfile, TopicMeta } from "../src/lib/types.ts";

const lesson = (id: string, skill: string, prerequisites: string[] = []) =>
  ({ id, title: id, skills: [skill], prerequisites, depths: ["overview", "engineer"] }) as unknown as TopicMeta;
const profile: RoadmapProfile = {
  id: "p", title: "P", summary: "",
  goals: [{ skill: "web", depth: "engineer", why: "w" }, { skill: "data", depth: "engineer", why: "d" }],
};
const lessons = [lesson("d/late", "data", ["d/base"]), lesson("d/base", "data", ["x/first"]), lesson("w/page", "web", ["d/base"]), lesson("x/first", "other")];
const { nodes } = computeRoadmap(profile, lessons);
const stages = stagesOf(profile, nodes, lessons);

test("every lesson on the path is in exactly one stage", () => {
  assert.deepEqual(stages.flatMap((s) => s.ids).sort(), nodes.map((n) => n.id).sort());
});

test("no lesson comes before a lesson that it needs", () => {
  const at = new Map(stages.flatMap((s) => s.ids).map((id, i) => [id, i]));
  for (const l of lessons) for (const p of l.prerequisites) assert.ok(at.get(p)! < at.get(l.id)!, `${p} before ${l.id}`);
});

test("a lesson that an early stage needs moves into that stage", () => {
  assert.deepEqual(stages, [{ skill: "web", ids: ["x/first", "d/base", "w/page"] }, { skill: "data", ids: ["d/late"] }]);
});

test("hand-ordered roadmaps use real lessons, once each, prerequisites first", () => {
  const known = new Map([...listTopics(), ...getTracks().flatMap((t) => getOutline(t.id))].map((l) => [l.id, l.prerequisites]));
  for (const r of listRoadmaps()) {
    const ids = (r.stages ?? []).flatMap((s) => s.lessons.map((l) => l.id));
    assert.equal(new Set(ids).size, ids.length, `${r.id} repeats a lesson`);
    ids.forEach((id, i) => {
      assert.ok(known.has(id), `${r.id}: no lesson ${id}`);
      for (const p of known.get(id)!) assert.ok(!ids.includes(p) || ids.indexOf(p) < i, `${r.id}: ${p} must come before ${id}`);
    });
  }
});
