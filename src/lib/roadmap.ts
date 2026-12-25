// Roadmaps: a goal profile applied to the lesson graph. Pure functions, no I/O, so the
// future roadmap page (and tests) can call them with any data.
//
// computeRoadmap:
// 1. Every lesson whose main skill (first tag) is a goal skill is required, at the deepest depth any of its
//    matching goals asks for (capped at the depths the lesson covers).
// 2. Prerequisites of required lessons are pulled in too, at Overview, unless already required.
// 3. The path is ordered so prerequisites come first (topological order); ties keep the
//    lessons' own order.
// 4. A lesson is "skippable" when its check is already passed at the required depth, either
//    in the lesson or in a placement check.
import type { DepthName, RoadmapProfile, TopicMeta } from "./types";

const RANK: Record<DepthName, number> = { overview: 0, engineer: 1, deep: 2 };

export interface RoadmapNode {
  id: string;
  title: string;
  depth: DepthName;
  /** Why the goal needs this lesson: one reason per matching goal, or the lessons that need it first. */
  why: string[];
  /** Pulled in only because another lesson needs it first. */
  prerequisiteOnly: boolean;
  skippable: boolean;
}

export interface RoadmapResult { nodes: RoadmapNode[]; missing: string[]; cyclic: string[] }

/** passed: lesson id -> depths whose check the reader has passed. */
export function computeRoadmap(profile: RoadmapProfile, lessons: TopicMeta[], passed: Record<string, DepthName[]> = {}): RoadmapResult {
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const need = new Map<string, { depth: DepthName; why: string[]; prereqOnly: boolean }>();
  const deepestCovered = (l: TopicMeta, d: DepthName): DepthName => {
    const covered = l.depths.filter((x) => RANK[x] <= RANK[d]);
    return covered.length ? covered.reduce((a, b) => (RANK[a] >= RANK[b] ? a : b)) : l.depths[0];
  };

  for (const l of lessons) {
    // A lesson belongs to a goal when that goal's skill is the lesson's main skill (its first tag).
    // Matching any tag pulls in most of the catalogue and makes the path useless.
    const goals = profile.goals.filter((g) => l.skills[0] === g.skill);
    if (!goals.length) continue;
    const depth = goals.map((g) => g.depth).reduce((a, b) => (RANK[a] >= RANK[b] ? a : b));
    need.set(l.id, { depth: deepestCovered(l, depth), why: goals.map((g) => g.why), prereqOnly: false });
  }

  // pull in prerequisites, transitively
  const missing = new Set<string>();
  const queue = [...need.keys()];
  while (queue.length) {
    const id = queue.shift()!;
    for (const p of byId.get(id)?.prerequisites ?? []) {
      const pl = byId.get(p);
      if (!pl) { missing.add(p); continue; }
      const reason = `Needed before ${byId.get(id)!.title}.`;
      const cur = need.get(p);
      if (cur) { if (cur.prereqOnly && !cur.why.includes(reason)) cur.why.push(reason); continue; }
      need.set(p, { depth: pl.depths[0], why: [reason], prereqOnly: true });
      queue.push(p);
    }
  }

  // topological order (Kahn), stable by the lessons' own order
  const ids = [...need.keys()];
  const order = new Map(lessons.map((l, i) => [l.id, i]));
  const indeg = new Map(ids.map((id) => [id, 0]));
  for (const id of ids) for (const p of byId.get(id)!.prerequisites) if (need.has(p)) indeg.set(id, indeg.get(id)! + 1);
  const ready = ids.filter((id) => indeg.get(id) === 0);
  const out: string[] = [];
  while (ready.length) {
    ready.sort((a, b) => order.get(a)! - order.get(b)!);
    const id = ready.shift()!;
    out.push(id);
    for (const other of ids)
      if (byId.get(other)!.prerequisites.includes(id)) {
        indeg.set(other, indeg.get(other)! - 1);
        if (indeg.get(other) === 0) ready.push(other);
      }
  }
  // A cycle (possible in planned outlines) must not break the path: keep those lessons in
  // their own order at the point where the cycle blocks, and report them.
  const cyclic = ids.filter((i) => !out.includes(i)).sort((a, b) => order.get(a)! - order.get(b)!);
  out.push(...cyclic);

  return {
    nodes: out.map((id) => {
      const n = need.get(id)!;
      const l = byId.get(id)!;
      return {
        id, title: l.title, depth: n.depth, why: n.why, prerequisiteOnly: n.prereqOnly,
        skippable: (passed[id] ?? []).some((d) => RANK[d] >= RANK[n.depth]),
      };
    }),
    missing: [...missing],
    cyclic,
  };
}

export interface Stage { skill: string; ids: string[] }

/**
 * Cuts the path into stages, one per goal in the profile's order. A lesson belongs to the first stage
 * that needs it, itself or through a lesson that builds on it, so no stage waits for a later one.
 */
export function stagesOf(profile: RoadmapProfile, nodes: RoadmapNode[], lessons: Pick<TopicMeta, "id" | "skills" | "prerequisites">[]): Stage[] {
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const onPath = new Set(nodes.map((n) => n.id));
  const stage = new Map<string, number>();
  const put = (id: string, s: number) => {
    if (!onPath.has(id) || (stage.get(id) ?? Infinity) <= s) return;
    stage.set(id, s);
    for (const p of byId.get(id)?.prerequisites ?? []) put(p, s);
  };
  for (const n of nodes) {
    const s = profile.goals.findIndex((g) => g.skill === byId.get(n.id)?.skills[0]);
    if (s >= 0) put(n.id, s);
  }
  return profile.goals
    .map((g, s) => ({ skill: g.skill, ids: nodes.filter((n) => stage.get(n.id) === s).map((n) => n.id) }))
    .filter((s) => s.ids.length > 0);
}
