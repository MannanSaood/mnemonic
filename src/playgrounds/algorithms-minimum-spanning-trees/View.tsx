"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AT, BEST, LINKS, SITES, crossing, done, init, kruskal, prim, step, summary, total, type Prediction } from "./model";

export default function AnySplitPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const bought = st.bought.map((b) => b.id), all = done(st), across = crossing(st.side).map((x) => x.id);
  return (
    <PgFrame title="Any split will do" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="Eight sites need one network with as little fibre as possible. You divide the sites into two sides, in any way you like. Which of the links between the sides can you buy without ever regretting it?"
        options={[{ value: "cheapest", label: "The cheapest one" }, { value: "short", label: "The one on the shortest route" }, { value: "depends", label: "It depends on the split" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="cheapest"
        explain="The two sides must be joined by some link. If a finished network used a more expensive one, you could swap it for the cheapest and pay less."
      />

      <div className="pg-card">
        <span className="label">Kilometres of fibre per link</span>
        <div className="amst-map" role="group" aria-label="Eight sites and fourteen possible links. Press a site to move it to the marked side. Press a dashed link to buy it.">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {LINKS.map((x) => (
              <line key={x.id} x1={AT[x.a].x} y1={AT[x.a].y} x2={AT[x.b].x} y2={AT[x.b].y} vectorEffect="non-scaling-stroke"
                className={bought.includes(x.id) ? (st.cut === x.id ? "cut" : "own") : across.includes(x.id) ? "over" : ""} />
            ))}
          </svg>
          {LINKS.map((x) => {
            const own = bought.includes(x.id), over = across.includes(x.id);
            return (
              <button key={x.id} className={`amst-km${own ? " own" : over ? " over" : ""}`} style={{ left: `${(AT[x.a].x + AT[x.b].x) / 2}%`, top: `${(AT[x.a].y + AT[x.b].y) / 2}%` }}
                onClick={() => dispatch({ type: "link", id: x.id })} aria-label={`Link ${x.id}, ${x.km} kilometres${own ? (all ? ", bought, press to cut" : ", bought") : over ? ", leads across the split" : ""}`}>{x.km}</button>
            );
          })}
          {SITES.map((s) => (
            <button key={s} className={`amst-site${st.side.includes(s) ? " on" : ""}`} style={{ left: `${AT[s].x}%`, top: `${AT[s].y}%` }} aria-pressed={st.side.includes(s)} disabled={all}
              onClick={() => dispatch({ type: "site", site: s })} aria-label={`Site ${s}`}>{s}</button>
          ))}
        </div>
        <p className="amst-note" aria-live="polite">{st.note}</p>
        <div className="pg-actions">
          <PgButton primary={across.length > 0} onClick={() => dispatch({ type: "cheapest" })} disabled={!across.length}>Buy the cheapest across</PgButton>
          <PgButton onClick={() => dispatch({ type: "rest", how: "sort" })} disabled={all}>Rest: cheapest first, no loops</PgButton>
          <PgButton onClick={() => dispatch({ type: "rest", how: "grow" })} disabled={all}>Rest: grow from A</PgButton>
          <PgButton onClick={() => dispatch({ type: "again" })} disabled={!st.bought.length && !st.side.length}>Start over</PgButton>
        </div>
        <dl className="pg-stats">
          <div><dt>Links</dt><dd>{bought.length} of 7</dd></div>
          <div className={all && total(bought) > BEST ? "bad" : ""}><dt>Your fibre</dt><dd>{total(bought)} km</dd></div>
          <div><dt>Cheapest first</dt><dd>{all ? `${total(kruskal())} km` : "?"}</dd></div>
          <div><dt>Grown from A</dt><dd>{all ? `${total(prim("A"))} km` : "?"}</dd></div>
        </dl>
      </div>

      {all && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your network</span>
          <p className="pg-takeaway">{summary(st)}</p>
          <p className="pg-rule">Press the number on one of your links to cut it.</p>
        </div>
      )}

      <PgSources links={[
        { title: "VisuAlgo's minimum spanning tree", href: "https://visualgo.net/en/mst" },
        { title: "the Minimum Spanning Tree Visualizer by The Coatless Professor", href: "https://web-apps.thecoatlessprofessor.com/graph-algorithms/minimum-spanning-tree-app/index.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.amst-map { position: relative; height: 340px; margin: 4px 0; }
.amst-map svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.amst-map line { stroke: var(--line); stroke-width: 1.5px; }
.amst-map line.over { stroke: var(--accent); stroke-width: 1.5px; stroke-dasharray: 5 4; }
.amst-map line.own { stroke: var(--accent); stroke-width: 4px; } .amst-map line.cut { stroke: var(--pain); stroke-width: 3px; stroke-dasharray: 2 6; }
.amst-site, .amst-km { position: absolute; transform: translate(-50%, -50%); padding: 0; font-family: var(--f-code); cursor: pointer; }
.amst-site { width: 34px; height: 30px; border: 2px solid var(--ink-2); background: var(--surface); color: var(--ink); font-weight: 700; font-size: .85rem; }
.amst-site.on { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
.amst-site:disabled { cursor: default; }
.amst-km { width: 28px; height: 24px; border: 1px solid transparent; background: var(--bg); color: var(--ink-2); font-size: .78rem; }
.amst-km.over { border-color: var(--accent); color: var(--ink); } .amst-km.own { background: var(--hl); color: var(--ink); font-weight: 700; }
.amst-note { margin: 0; min-height: 4.4em; }
`;
