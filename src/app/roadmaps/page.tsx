import Link from "next/link";
import { listRoadmaps } from "@/lib/content";

export const metadata = { title: "Roadmaps" };

export default function Roadmaps() {
  const list = listRoadmaps();
  return (
    <div className="wrap">
      <section className="hero">
        <span className="label">Roadmaps</span>
        <h1>Pick a goal, get an ordered path</h1>
        <p>Each roadmap is a map of lessons in stages. Every lesson says why it is there, and every stage ends with something to build. Click a lesson to see what to learn first and what it opens. Lessons you have already passed are marked.</p>
      </section>
      <ul className="topic-list" style={{ marginBottom: 64 }}>
        {list.map((r) => (
          <li key={r.id}><Link href={`/roadmaps/${r.id}/`}><span><span className="t">{r.title}</span><span className="s">{r.summary}</span></span><span className="progress-pill">{r.stages ? `${r.stages.length} stages, ${r.stages.reduce((n, s) => n + s.lessons.length, 0)} lessons` : `${r.goals.length} skills`}</span></Link></li>
        ))}
      </ul>
    </div>
  );
}
