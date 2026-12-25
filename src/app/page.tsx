import Link from "next/link";
import { getOutline, getTracks, listRoadmaps, listTopics } from "@/lib/content";
import { AREAS } from "@/lib/areas";
import { PICTURES } from "@/lib/dots";
import { HomeDots, WelcomeBack } from "@/components/HomeDots";

export default function Home() {
  const tracks = new Map(getTracks().map((t) => [t.id, t]));
  const topics = listTopics();
  const roadmaps = listRoadmaps();
  const ready = (id: string) => topics.filter((t) => t.track === id).length;
  const dots = AREAS.flatMap((a, i) => a.tracks.map((id) => ({ id, area: a.id, hue: (i + Math.floor(i / 4) * 2) % 4, n: ready(id) })));
  return (
    <div className="wrap home">
      <HomeDots tracks={dots}>
        <section className="home-hero">
          <div className="home-say">
            <h1>Learn how software works by <em>changing</em> it.</h1>
            <p>Small, hands-on lessons. You get something that works, you change it, and you see what happens. Free, with no account.</p>
            <div className="home-go">
              <Link className="main" href="/design-patterns/strategy/">Take a first lesson</Link>
              <a href="#topics">See all topics</a>
            </div>
            <WelcomeBack />
          </div>
          <div className="home-pic">
            <button type="button" data-art aria-label="Change the picture" />
            <p>{topics.length} lessons, one dot each, drawn as <span data-art-name aria-live="polite">{PICTURES[0].name}</span>. Press the picture to change it.</p>
          </div>
        </section>

        <section className="home-part" id="topics">
          <h2>Start anywhere</h2>
          <p>Here is where each dot belongs. The lessons you finish turn big and bright.</p>
          <div className="home-areas">
            {AREAS.map((a) => (
              <article key={a.id}>
                <h3>{a.title}</h3>
                <p>{a.hint}</p>
                <div className="home-slot" data-dots={a.id} />
                <ul>
                  {a.tracks.map((id) => (
                    <li key={id}>
                      <Link href={`/${id}/`} data-track={id}>{tracks.get(id)!.title}</Link>
                      <small>{ready(id) || "soon"}{ready(id) && getOutline(id).length ? "+" : ""}</small>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

      <section className="home-part" id="goals">
        <h2>Not sure? Pick a goal</h2>
        <p>Tell us what you want to become and get a path with a clear start. Each stage ends with something to build.</p>
        <ul className="home-goals">
          {roadmaps.map((r) => <li key={r.id}><Link href={`/roadmaps/${r.id}/`}>{r.title}</Link></li>)}
        </ul>
      </section>
      <p className="home-langs">Every lesson has its code in Go, Python, TypeScript and Rust. Pick yours once, and the site remembers it.</p>
      </HomeDots>
    </div>
  );
}
