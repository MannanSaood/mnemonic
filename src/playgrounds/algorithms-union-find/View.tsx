"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LINKS, N, WRONG, atScale, climb, depth, init, linksDone, question, step, summary, type Prediction } from "./model";

/** Place each record: the row is its distance from the representative, the column follows the leaves. */
function layout(parent: number[]) {
  const kids = new Map<number, number[]>(), pos = new Map<number, { col: number; row: number }>();
  for (let x = 1; x <= N; x++) if (parent[x] !== x) kids.set(parent[x], [...(kids.get(parent[x]) ?? []), x]);
  let col = 0;
  const place = (x: number, row: number): number => {
    const below = (kids.get(x) ?? []).map((k) => place(k, row + 1));
    const c = below.length ? (below[0] + below.at(-1)!) / 2 : col++;
    pos.set(x, { col: c, row });
    return c;
  };
  for (let x = 1; x <= N; x++) if (parent[x] === x) place(x, 0);
  return { pos, cols: col };
}
const people = (n: number) => `${n} ${n === 1 ? "record" : "records"}`;

export default function SameCustomerPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const q = question(st), all = linksDone(st), deep = depth(st);
  const { pos, cols } = layout(st.parent);
  const xy = (r: number) => { const p = pos.get(r)!; return { x: ((p.col + 0.5) / cols) * 100, y: 5 + p.row * Math.min(24, 90 / Math.max(deep, 1)) }; };
  const scale = useMemo(() => atScale(2000), []);
  const small = (n: number) => (n >= 100 ? n.toFixed(0) : n.toFixed(1));
  return (
    <PgFrame title="Same customer" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="Each record points at another record of the same customer, up to one representative. A lookup climbs those pointers. A new link joins a group of 9 with a single record. Which representative should point at the other?"
        options={[{ value: "one", label: "The single record, at the group of 9" }, { value: "nine", label: "The group of 9, at the single record" }, { value: "same", label: "Either, a lookup costs the same" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="one"
        explain="Everyone in the group that moves gets one step further from the representative. Moving the single record costs 1 step. Moving the 9 costs 9, on every later round of lookups."
      />

      <div className="pg-card">
        <span className="label">{q ? `Link ${st.next + 1} of ${LINKS.length}: ${q.link[0]} and ${q.link[1]} are the same customer` : `All ${LINKS.length} links are in`}</span>
        {q && (
          <div className="pg-actions">
            {([[q.a, q.sizeA, q.b, q.sizeB], [q.b, q.sizeB, q.a, q.sizeA]] as const).map(([c, cs, r, rs]) => (
              <PgButton key={c} onClick={() => dispatch({ type: "under", child: c })}>{`Put ${c} (${people(cs)}) under ${r} (${rs})`}</PgButton>
            ))}
          </div>
        )}
        <div className="auf-map" role="group" aria-label="Records and the record each one points at. Press a record to look it up.">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {st.parent.map((p, r) => {
              if (!r || p === r) return null;
              const a = xy(r), b = xy(p), on = st.trail.includes(r) && climb(st.parent, st.trail[0]).includes(r);
              return <line key={r} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={on ? "on" : ""} vectorEffect="non-scaling-stroke" />;
            })}
          </svg>
          {Array.from({ length: N }, (_, i) => i + 1).map((r) => {
            const p = xy(r), root = st.parent[r] === r;
            return (
              <button key={r} className={`auf-node${root ? " root" : ""}${st.trail.includes(r) ? " on" : ""}`} style={{ left: `${p.x}%`, top: `${p.y}%` }} onClick={() => dispatch({ type: "look", id: r })}
                aria-label={`Record ${r}, ${root ? "representative" : `points at ${st.parent[r]}`}. Look up.`}>{r}</button>
            );
          })}
        </div>
        <p className="auf-note" aria-live="polite">{st.note}</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "rest", rule: "small" })} disabled={all}>Rest: smaller under larger</PgButton>
          <PgButton onClick={() => dispatch({ type: "rest", rule: "large" })} disabled={all}>Rest: larger under smaller</PgButton>
          <PgButton primary={all && !st.passes.length} onClick={() => dispatch({ type: "all" })} disabled={!all}>Look up all {N}</PgButton>
          <PgButton onClick={() => dispatch({ type: "restart" })} disabled={!st.merges.length && !st.lookups}>Merge again</PgButton>
        </div>
        <PgChoice label="What a lookup does" value={st.shorten ? "short" : "climb"} options={[{ value: "climb", label: "Lookup only climbs" }, { value: "short", label: "Lookup shortens the path" }]} onChange={(v) => dispatch({ type: "shorten", on: v === "short" })} />
        <dl className="pg-stats">
          <div><dt>Longest climb</dt><dd>{deep}</dd></div>
          <div><dt>Lookups</dt><dd>{st.lookups}</dd></div>
          <div><dt>Steps climbed</dt><dd>{st.steps}</dd></div>
          <div><dt>Rounds of {N}</dt><dd>{st.passes.length ? st.passes.slice(-4).join(", ") : "none yet"}</dd></div>
        </dl>
      </div>

      <div className="pg-req">
        <span className="label">Support asks: take back link {WRONG[0]}–{WRONG[1]}</span>
        <p>It was a shared office phone. Without it, 1 to 6 and 7 to 12 are two customers.</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "undo", how: "cut" })} disabled={!all || st.undo !== "none"}>Cut the pointer it made</PgButton>
          <PgButton onClick={() => dispatch({ type: "undo", how: "rebuild" })} disabled={!all || st.undo === "rebuild"}>Rebuild from the other links</PgButton>
        </div>
        {!all && <p className="pg-rule">Handle all links first.</p>}
      </div>

      {st.passes.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your forest</span>
          <p className="pg-takeaway">{summary(st)}</p>
          <span className="label">Steps per lookup with 2,000 records linked in a row, two rounds</span>
          {([["Larger under smaller", scale.careless], ["The same, lookups shorten", scale.shortened], ["Smaller under larger", scale.sized], ["Both rules", scale.both]] as const).map(([name, v]) => (
            <div className="auf-bar" key={name}><span>{name}</span><b>{small(v)}</b><i><em style={{ width: `${Math.max(0.5, (100 * v) / scale.careless)}%` }} /></i></div>
          ))}
        </div>
      )}

      <PgSources links={[
        { title: "VisuAlgo's disjoint sets", href: "https://visualgo.net/en/ufds" },
        { title: "A Graphical Union-Find Implementation", href: "https://www.cs.unm.edu/~rlpm/499/uf.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.auf-map { position: relative; height: 370px; margin: 6px 0; }
.auf-map svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.auf-map line { stroke: var(--ink-2); stroke-width: 1px; opacity: .6; } .auf-map line.on { stroke: var(--accent); stroke-width: 2px; opacity: 1; }
.auf-node { position: absolute; transform: translate(-50%, -50%); width: 26px; height: 24px; padding: 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: .74rem; cursor: pointer; transition: left .25s, top .25s; }
.auf-node.root { border: 2px solid var(--accent); font-weight: 700; }
.auf-node.on { background: var(--hl); border-color: var(--accent); }
.auf-note { margin: 0; min-height: 4.2em; }
.auf-bar { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; font-size: .92rem; }
.auf-bar i { grid-column: 1 / -1; height: 8px; background: var(--surface-2); display: block; } .auf-bar em { display: block; height: 100%; background: var(--accent); }
@media (max-width: 480px) { .auf-node { width: 23px; } }
@media (prefers-reduced-motion: reduce) { .auf-node { transition: none; } }
`;
