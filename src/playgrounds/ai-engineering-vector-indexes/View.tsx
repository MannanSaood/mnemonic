"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { EFS, K, N, TENANT, TENANTS, ask, init, step } from "./model";

const W = 600, H = 380, X = (v: number) => v * W, Y = (v: number) => v * H;
const pct = (p: number) => `${Math.round(p * 100)}%`;

export default function VectorIndexPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const a = useMemo(() => ask(s.ix, s.q, s.ef, s.filter), [s.ix, s.q, s.ef, s.filter]);
  const got = new Set(a.got), missed = new Set(a.missed), touched = new Set(a.touched);
  const row = s.table.find((r) => r.ef === s.ef)!, pts = s.ix.points;
  const move = (dx: number, dy: number) => dispatch({ type: "ask", q: { x: s.q.x + dx, y: s.q.y + dy } });
  return (
    <PgFrame title="Find the ten nearest of 600" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`An exact search measures the distance to all ${N} points. An index follows links from point to point and checks about 30. How many of the ten nearest does it find on average?`}
        options={[{ value: "all", label: "All ten" }, { value: "some", label: "Seven or eight" }, { value: "few", label: "One or two" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.started} answer="some"
        explain={`Seven or eight with the smallest setting, for a twentieth of the work. Nothing warns you about the missing ones.`} />
      <div className="pg-card">
        <span className="label">Click anywhere to ask</span>
        <svg viewBox={`0 0 ${W} ${H}`} className="aivi-map" tabIndex={0} role="application" aria-label={`Map of ${N} points. Click, or use the arrow keys, to move the question. Found ${a.got.length}, missed ${a.missed.length}.`}
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); dispatch({ type: "ask", q: { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } }); }}
          onKeyDown={(e) => { const d = ({ ArrowLeft: [-0.04, 0], ArrowRight: [0.04, 0], ArrowUp: [0, -0.04], ArrowDown: [0, 0.04] } as Record<string, [number, number]>)[e.key]; if (d) { e.preventDefault(); move(...d); } }}>
          {pts.map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={s.started && (got.has(i) || missed.has(i)) ? 5.5 : 2.6} className={`${s.started ? (got.has(i) ? "got" : missed.has(i) ? "missed" : touched.has(i) ? "touched" : "") : ""}${s.filter && p.tenant !== TENANT ? " other" : ""}`} />)}
          {s.started && <>
            <polyline points={a.path.map((i) => `${X(pts[i].x)},${Y(pts[i].y)}`).join(" ")} />
            <g className="q" transform={`translate(${X(s.q.x)} ${Y(s.q.y)})`}><line x1={-9} x2={9} /><line y1={-9} y2={9} /></g>
          </>}
        </svg>
        <div className="aivi-legend"><span className="got">found</span><span className="missed">missed</span><span className="touched">looked at</span><span className="path">long jumps on the upper layers</span></div>
        {!s.started ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "ask", q: s.q })}>Ask from the middle</PgButton></div> : (
          <>
            <div className="aivi-row"><span className="aivi-k">Candidates kept (ef)</span>
              <PgChoice<string> label="Candidates kept during the search" value={String(s.ef)} onChange={(v) => dispatch({ type: "ef", ef: Number(v) })} options={EFS.map((e) => ({ value: String(e), label: String(e) }))} />
              <span className="aivi-k">Search in</span>
              <PgChoice<string> label="Filter" value={s.filter ? "one" : "all"} onChange={(v) => dispatch({ type: "filter", on: v === "one" })} options={[{ value: "all", label: "All points" }, { value: "one", label: `One customer of ${TENANTS}, filtered afterwards` }]} /></div>
            <dl className="pg-stats">
              <div><dt>Results</dt><dd>{a.got.length} of {K}</dd></div>
              <div className={a.missed.length ? "bad" : ""}><dt>Missed</dt><dd>{a.missed.length}</dd></div>
              <div><dt>Distances measured</dt><dd>{a.checks}</dd></div>
              <div><dt>Exact search</dt><dd>{N}</dd></div>
            </dl>
          </>
        )}
      </div>
      {s.started && (
        <>
          <div className="pg-card">
            <span className="label">Average of 60 questions{s.filter ? ", one customer" : ""}</span>
            <table className="aivi-table"><thead><tr><th>ef</th><th>Recall</th><th aria-label="Bar" /><th>Distances</th></tr></thead>
              <tbody>{s.table.map((r) => <tr key={r.ef} className={r.ef === s.ef ? "on" : ""}><td>{r.ef}</td><td>{pct(r.recall)}</td><td><i style={{ width: pct(r.recall) }} /></td><td>{r.checks}</td></tr>)}</tbody></table>
            <p className="pg-note">Recall: the share of the true ten nearest that the index returned.</p>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your setting</span>
            <p>With ef {s.ef}, the index finds {pct(row.recall)} of the true neighbours on average and measures {row.checks} distances instead of {N}. For your last question it missed {a.missed.length} of {a.truth.length}.</p>
            <p className="pg-takeaway">{s.filter ? (s.ef < 80 ? `Only about one candidate in ${TENANTS} belongs to this customer, so most are thrown away after the search. The list gets short, and no error tells you.` : "Keeping many more candidates repairs the filter, and you pay for it in every search. An index of its own for this customer would be cheaper.")
              : s.ef <= 20 ? "Fast and a little blind. The missed points are real neighbours that no link led to in time." : "More candidates, more work, fewer misses. You choose the place on this scale, so measure it."}</p>
          </div>
        </>
      )}
      <p className="pg-note">The index is real and runs in your browser, with few links per point so that its misses show. The points lie on a plane, while real ones have hundreds of numbers.</p>
      <PgSources links={[
        { title: "the HNSW paper", href: "https://arxiv.org/abs/1603.09320" },
        { title: "the pgvector documentation", href: "https://github.com/pgvector/pgvector" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aivi-map { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); cursor: crosshair; }
.aivi-map circle { fill: var(--line); } .aivi-map .touched { fill: var(--ink-2); } .aivi-map .other { opacity: .35; } .aivi-map .got { fill: var(--accent); opacity: 1; } .aivi-map .missed { fill: var(--surface); stroke: var(--pain); stroke-width: 2.5; opacity: 1; }
.aivi-map polyline { fill: none; stroke: var(--accent); stroke-width: 1.5; stroke-dasharray: 5 4; } .aivi-map .q line { stroke: var(--ink); stroke-width: 2.5; }
.aivi-legend { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: .84rem; } .aivi-legend span::before { content: ""; display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; background: var(--ink-2); } .aivi-legend .got::before { background: var(--accent); } .aivi-legend .missed::before { background: none; border: 2px solid var(--pain); } .aivi-legend .path::before { border-radius: 0; height: 2px; vertical-align: middle; background: var(--accent); width: 16px; }
.aivi-row { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; } .aivi-row .pg-choice { justify-self: start; } .aivi-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.aivi-table { border-collapse: collapse; width: 100%; font-size: .88rem; font-variant-numeric: tabular-nums; } .aivi-table th, .aivi-table td { text-align: left; border-bottom: 1px solid var(--line); padding: 4px 6px; } .aivi-table th { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; color: var(--ink-2); } .aivi-table td:nth-child(3) { width: 45%; } .aivi-table i { display: block; height: 9px; background: var(--accent); } .aivi-table .on { background: var(--hl); font-weight: 600; }
@media (max-width: 560px) { .aivi-row { grid-template-columns: 1fr; } }
`;
