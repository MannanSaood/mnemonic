"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, CORE, HOME, IMPORTER, INCIDENTS, JUMPS, LONG, MAX_RELEASES, PAGES, STATUS, init, linksTo, shares, site, step, type State } from "./model";

const num = (n: number) => n.toLocaleString("en-US");
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** The help centre. A box fills up with the share of visits that its page got. */
function Site({ st, links }: { st: State; links: number[][] }) {
  const releases = Array.from({ length: st.releases }, (_, i) => ({ x: 24 + (i % 12) * 28, y: 284 }));
  const place = (p: number) => (p < CORE ? PAGES[p] : releases[p - CORE]);
  const lines = links.flatMap((out, p) => out.map((q) => {
    const a = place(p), b = place(q), len = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
    // stop at the edge of the boxes (84 x 34, or 20 x 18 for a release page), and keep a pair of links apart
    const edge = (hw: number, hh: number) => Math.min(hw / Math.max(Math.abs(ux), 1e-6), hh / Math.max(Math.abs(uy), 1e-6));
    const from = p < CORE ? edge(42, 17) : edge(10, 9), to = edge(42, 17) + 3, side = p < CORE && links[q].includes(p) ? 5 : 0;
    return { key: `${p}-${q}`, x1: a.x + ux * from - uy * side, y1: a.y + uy * from + ux * side, x2: b.x - ux * to - uy * side, y2: b.y - uy * to + ux * side };
  }));
  return (
    <svg className="mrp-site" viewBox="0 0 356 300" role="img" aria-label={`Help pages and their links. The reader is on ${st.at < CORE ? PAGES[st.at].label : "a release page"}.`}>
      <defs><marker id="mrp-tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8Z" /></marker></defs>
      {lines.map((l) => <line key={l.key} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} markerEnd="url(#mrp-tip)" />)}
      {PAGES.map((p, i) => {
        const share = st.steps ? st.visits[i] / st.steps : 0;
        return (
          <g key={p.id} className={st.at === i ? "here" : ""}>
            <rect className="box" x={p.x - 42} y={p.y - 17} width={84} height={34} />
            <rect className="fill" x={p.x - 42} y={p.y + 17 - 34 * share} width={84} height={34 * share} />
            <text x={p.x} y={p.y + 4}>{p.label}</text>
          </g>
        );
      })}
      {releases.map((r, i) => <rect key={i} className={"release" + (st.at === CORE + i ? " here" : "")} x={r.x - 10} y={r.y - 9} width={20} height={18} />)}
    </svg>
  );
}

export default function RandomWalkPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const links = site(st.releases, st.statusHome), count = linksTo(links), exact = shares(links, st.jump);
  const seen = (p: number) => (st.steps ? st.visits[p] / st.steps : 0);
  const best = (xs: number[]) => { const i = xs.indexOf(Math.max(...xs)); return i < CORE ? PAGES[i].label : "a release page"; };
  const caught = seen(STATUS) + seen(INCIDENTS);
  return (
    <PgFrame title="The reader who clicks at random" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="Eight release pages link to Importer, and nobody links to the release pages. Home has four links, from pages that people do read. A reader clicks random links for hours. Which page do they see most?"
        options={[{ value: "importer", label: "Importer, with 8 links" }, { value: "home", label: "Home, with 4 links" }, { value: "equal", label: "Both the same" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="home"
        explain={<>A link only brings readers if somebody is on the page that holds it. The release pages have almost no readers to send. The pages that link to Home have many.</>}
      />

      <div className="pg-card">
        <Site st={st} links={links} />
        <p className="pg-note">The {st.releases} small boxes are release pages. The outlined page is where the reader is{st.jumped ? ", after a jump" : ""}. A box fills with its share of the visits.</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "walk", steps: 1 })}>One step</PgButton>
          <PgButton primary onClick={() => dispatch({ type: "walk", steps: LONG })}>{num(LONG)} steps</PgButton>
          <PgButton onClick={() => dispatch({ type: "releases", by: 1 })} disabled={st.releases === MAX_RELEASES}>Publish a release page</PgButton>
          <PgButton onClick={() => dispatch({ type: "releases", by: -1 })} disabled={st.releases === 0}>Delete one</PgButton>
          <PgButton onClick={() => dispatch({ type: "status" })}>{st.statusHome ? "Remove the link Status → Home" : "Restore the link Status → Home"}</PgButton>
        </div>
        <span className="label">Chance to jump to any page instead of clicking</span>
        <PgChoice label="Chance to jump" value={String(st.jump)} onChange={(v) => dispatch({ type: "jump", value: Number(v) })}
          options={JUMPS.map((j) => ({ value: String(j), label: j === 0 ? "Never" : `${j * 100}%` }))} />
      </div>

      <table className="mrp-table">
        <caption className="label">Two ways to rank · {num(st.steps)} steps so far</caption>
        <thead><tr><th scope="col">Page</th><th scope="col">Links to it</th><th scope="col">Visits</th><th scope="col">Exact</th></tr></thead>
        <tbody>
          {PAGES.map((p, i) => (
            <tr key={p.id}><th scope="row">{p.label}</th><td>{count[i]}</td>
              <td><span className="mrp-bar"><i style={{ width: `${seen(i) * 100}%` }} /></span>{pct(seen(i))}</td><td>{exact ? pct(exact[i]) : "–"}</td></tr>
          ))}
        </tbody>
      </table>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your walk says</span>
        {st.steps < 100 ? <p>Take {num(LONG)} steps to see where the reader spends the time.</p>
          : !st.statusHome && st.jump === 0 ? <p className="pg-takeaway">{pct(caught)} of your {num(st.steps)} steps were spent on Status and Incidents. The two only link to each other, so a reader who never jumps cannot get out, and every other page looks worthless.</p>
          : <p className="pg-takeaway">Counting links puts {best(count)} first with {Math.max(...count)}. Your reader spent {pct(seen(HOME))} of {num(st.steps)} steps on Home and {pct(seen(IMPORTER))} on Importer, and saw {best(st.visits)} most. A link is worth the readers of the page it sits on.</p>}
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="mrp-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "the PageRank model in NetLogo", href: "https://ccl.northwestern.edu/netlogo/models/PageRank" },
        { title: "Markov Chains Explained Visually (Setosa)", href: "https://setosa.io/ev/markov-chains/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mrp-site { width: 100%; max-width: 520px; margin: 0 auto; display: block; }
.mrp-site line { stroke: var(--ink-2); stroke-width: 1; }
.mrp-site marker path { fill: var(--ink-2); }
.mrp-site .box, .mrp-site .release { fill: var(--surface); stroke: var(--line); }
.mrp-site .fill { fill: var(--accent); opacity: .4; }
.mrp-site .here .box, .mrp-site .release.here { stroke: var(--accent); stroke-width: 2.5; }
.mrp-site text { text-anchor: middle; font-family: var(--f-code); font-size: 11px; fill: var(--ink); }
.mrp-table { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .78rem; }
.mrp-table caption { text-align: left; padding-bottom: 4px; }
.mrp-table th, .mrp-table td { border: 1px solid var(--line); padding: 3px 7px; text-align: right; font-weight: 400; }
.mrp-table th:first-child { text-align: left; }
.mrp-bar { display: inline-block; width: 34%; height: 7px; margin-right: 8px; background: var(--surface-2); }
.mrp-bar i { display: block; height: 100%; background: var(--accent); }
.mrp-list { list-style: none; padding-left: 0 !important; }
.mrp-list li.got { color: var(--good); }
`;
