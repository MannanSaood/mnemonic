import { notFound } from "next/navigation";
import { getOutline, getSkills, getTracks, listRoadmaps, listTopics } from "@/lib/content";
import { computeRoadmap, stagesOf, type RoadmapNode } from "@/lib/roadmap";
import { RoadmapView, type RoadmapItem, type RoadmapStage } from "@/components/RoadmapView";
import type { TopicMeta } from "@/lib/types";

export const dynamicParams = false;

export function generateStaticParams() {
  return listRoadmaps().map((r) => ({ id: r.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = listRoadmaps().find((x) => x.id === id);
  return { title: r ? `Roadmap: ${r.title}` : "Roadmap", description: r?.summary };
}

export default async function RoadmapPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = listRoadmaps().find((r) => r.id === id);
  if (!profile) notFound();

  // The graph: written lessons plus planned ones from the outlines (assumed to cover all depths).
  const written = listTopics();
  const planned = getTracks().flatMap((t) => getOutline(t.id)).map((l, i) => ({
    id: l.id, title: l.title, slug: l.id.split("/")[1], track: l.id.split("/")[0], summary: l.summary ?? "", skills: l.skills, prerequisites: l.prerequisites,
    depths: ["overview", "engineer", "deep"], order: 1000 + i,
  }) as unknown as TopicMeta);
  const all = [...written, ...planned];
  const byId = new Map(all.map((l) => [l.id, l]));
  const picked = profile.stages?.flatMap((s) => s.lessons);
  const nodes: RoadmapNode[] = picked
    ? picked.map((p) => ({ id: p.id, title: byId.get(p.id)!.title, depth: p.depth ?? "engineer", why: [p.why], prerequisiteOnly: false, skippable: false }))
    : computeRoadmap(profile, all).nodes;
  const isWritten = new Set(written.map((t) => t.id));
  const trackTitle = Object.fromEntries(getTracks().map((t) => [t.id, t.title]));
  const onPath = new Set(nodes.map((n) => n.id));
  const items: RoadmapItem[] = nodes.map((n) => ({
    ...n,
    summary: byId.get(n.id)?.summary ?? "",
    needs: (byId.get(n.id)?.prerequisites ?? []).filter((p) => onPath.has(p)),
    helps: (byId.get(n.id)?.prerequisites ?? []).filter((p) => !onPath.has(p) && byId.has(p))
      .map((p) => ({ id: p, title: byId.get(p)!.title, href: isWritten.has(p) ? `/${p}/` : null })),
    track: trackTitle[n.id.split("/")[0]] ?? n.id.split("/")[0],
    href: isWritten.has(n.id) ? `/${n.id}/` : null,
  }));
  const skills = getSkills();
  const stages: RoadmapStage[] = profile.stages
    ? profile.stages.map((s, i) => ({ id: `stage-${i + 1}`, title: s.title, why: s.goal, milestone: s.milestone, ids: s.lessons.map((l) => l.id) }))
    : stagesOf(profile, nodes, all).map((s) => {
    const goal = profile.goals.find((g) => g.skill === s.skill)!;
    return { id: s.skill, title: skills[s.skill]?.title ?? s.skill, depth: goal.depth, why: goal.why, ids: s.ids };
  });

  return (
    <div className="wrap">
      <section className="hero">
        <span className="label">Roadmap</span>
        <h1>{profile.title}</h1>
        <p>{profile.summary}</p>
        {profile.audience && <p className="rm-about"><b>For you if:</b> {profile.audience}</p>}
        {profile.outcome && <p className="rm-about"><b>At the end:</b> {profile.outcome}</p>}
      </section>
      <RoadmapView id={id} items={items} stages={stages} />
    </div>
  );
}
