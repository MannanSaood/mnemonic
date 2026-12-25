"use client";
import { useMemo } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { init, network, rate, seconds, step, type Kind, type Pattern } from "./model";

const KINDS: { value: Kind; label: string }[] = [
  { value: "tree", label: "Tree" }, { value: "grid", label: "Grid" }, { value: "spine1", label: "1 spine" }, { value: "spine2", label: "2 spines" }, { value: "spine4", label: "4 spines" },
];
const PATTERNS: { value: Pattern; label: string }[] = [
  { value: "all", label: "Everyone to everyone" }, { value: "next", label: "To the next rack" }, { value: "one", label: "Everyone to one server" },
];
const time = (s: number) => (s < 60 ? `${s.toFixed(1)} s` : `${(s / 60).toFixed(1)} min`);

export default function HottestLinkPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const net = useMemo(() => network(st.kind), [st.kind]), r = useMemo(() => rate(st.kind, st.pattern), [st.kind, st.pattern]);
  const at = new Map(net.nodes.map((n) => [n.id, n]));
  const drawn = net.links.map(([a, b]) => ({ a: at.get(a)!, b: at.get(b)!, v: Math.max(r.load.get(`${a}>${b}`) ?? 0, r.load.get(`${b}>${a}`) ?? 0) })).sort((x, y) => x.v - y.v);
  const name = KINDS.find((k) => k.value === st.kind)!.label.toLowerCase();
  return (
    <PgFrame title="Find the hottest link" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="64 servers in 16 racks are connected as a tree of 31 switches. A job in which everyone sends 1 GB to everyone takes about 14 minutes. You replace the tree by a grid of only 16 switches of the same kind. What happens to the job?"
        options={[{ value: "slower", label: "It gets slower" }, { value: "same", label: "It stays about the same" }, { value: "faster", label: "It gets four times faster" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="faster"
        explain="In the tree, everything that goes from the left half to the right half uses one cable at the top. The grid has four cables between its halves."
      />

      <div className="pg-card">
        <PgChoice label="The network" value={st.kind} options={KINDS} onChange={(v) => dispatch({ type: "kind", value: v as Kind })} />
        <PgChoice label="The traffic" value={st.pattern} options={PATTERNS} onChange={(v) => dispatch({ type: "pattern", value: v as Pattern })} />
        <svg className="mnt-net" viewBox="0 0 360 206" role="img" aria-label={`Network: ${name}. The busiest cable between switches carries ${drawn.at(-1)!.v} flows.`}>
          {drawn.map(({ a, b, v }, i) => <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={v === 0 ? "idle" : v === r.hottest ? "hot" : ""} strokeWidth={v === 0 ? 1 : 1 + (5 * v) / r.hottest} />)}
          {net.nodes.map((n) => <rect key={n.id} x={n.x - 7} y={n.y - 7} width="14" height="14" className={n.rack ? "rack" : ""} />)}
        </svg>
        <p className="pg-note">Filled squares are racks with 4 servers each. A thicker line carries more flows. The cables from the servers to their rack are not drawn, and they are counted.</p>
      </div>

      <div className="pg-card">
        <dl className="mnt-facts">
          <div><dt>switches</dt><dd>{r.switches}</dd></div>
          <div><dt>cables between them</dt><dd>{r.cables}</dd></div>
          <div><dt>longest way, in cables</dt><dd>{r.longest}</dd></div>
          <div className="hot"><dt>flows on the hottest cable</dt><dd>{r.hottest.toLocaleString("en-US")}</dd></div>
        </dl>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">The transfer</span>
        <p>With 1 GB per flow and 10 Gbit/s per cable, it takes at least {time(seconds(r.hottest))}.</p>
        <p className="pg-takeaway">{r.where === "server"
          ? st.pattern === "one" ? "The hottest cable is the one into the receiving server. No network can change that. Send to several servers instead." : "The hottest cable belongs to a server. The network is no longer in the way, and more switches would not help."
          : st.kind === "tree" ? "The hottest cable is at the top of the tree. Faster servers would change nothing." : st.kind === "grid" ? "The hottest cables are in the middle, where most ways cross." : "The hottest cables go up to the spine. Another spine takes half of the load."}</p>
      </div>

      <PgSources links={[
        { title: "MIT 6.042J, Communication Networks", href: "https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-fall-2010/" },
        { title: "RFC 7938: large data centers with leaf and spine", href: "https://www.rfc-editor.org/rfc/rfc7938" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.mnt-net { display: block; width: 100%; max-width: 560px; margin: 10px auto 0; height: auto; }
.mnt-net line { stroke: var(--accent); opacity: .75; } .mnt-net .idle { stroke: var(--line); } .mnt-net .hot { stroke: var(--pain); opacity: 1; }
.mnt-net rect { fill: var(--surface); stroke: var(--ink); } .mnt-net .rack { fill: var(--ink-2); }
.mnt-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px; margin: 0; }
.mnt-facts div { border: 1px solid var(--line); padding: 6px 8px; } .mnt-facts .hot { border-color: var(--pain); }
.mnt-facts dt { font-size: .74rem; color: var(--ink-2); } .mnt-facts dd { margin: 0; font-family: var(--f-code); font-size: .95rem; font-weight: 600; }
`;
