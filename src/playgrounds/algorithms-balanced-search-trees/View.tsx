"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MAX, SOME, atScale, inOrder, init, levels, step, summary, total, type Order, type Prediction, type Tree } from "./model";

/** The column is the key's place in the sorted order, the row is its depth. */
function layout(root: Tree | null) {
  const keys = inOrder(root), spots: { k: number; x: number; row: number; parent: number | null }[] = [];
  const visit = (t: Tree | null, row: number, parent: number | null) => {
    if (!t) return;
    spots.push({ k: t.k, x: ((keys.indexOf(t.k) + 0.5) / Math.max(keys.length, SOME)) * 100, row, parent });
    visit(t.l, row + 1, t.k); visit(t.r, row + 1, t.k);
  };
  visit(root, 0, null);
  return spots.sort((a, b) => a.k - b.k);
}

export default function KeepItShallowPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const spots = layout(st.tree), h = levels(st.tree), y = (row: number) => 4 + row * Math.min(15, 92 / Math.max(h - 1, 1));
  const scale = useMemo(() => atScale(1000), []);
  const full = st.count >= MAX;
  return (
    <PgFrame title="Keep it shallow" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="In a search tree, smaller keys are to the left and larger ones to the right. Keys 1 to 7 arrived in order, so the tree is one long chain. You lift 2 above its parent 1. What happens to the sorted order of the keys?"
        options={[{ value: "same", label: "Nothing, only the height changes" }, { value: "swap", label: "1 and 2 swap places" }, { value: "resort", label: "The keys below have to be sorted again" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="same"
        explain="A rotation moves nodes up and down, and never sideways. Everything that was to the left of a key is still to its left, so every search still works."
      />

      <div className="pg-card">
        <span className="label">{st.auto ? "Each insert repairs the tree" : "Press a node to lift it above its parent"}</span>
        <div className="abs-map" role="group" aria-label="Search tree. Each key keeps its column.">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {spots.map((s) => {
              const p = spots.find((o) => o.k === s.parent);
              return p && <line key={s.k} x1={p.x} y1={y(p.row)} x2={s.x} y2={y(s.row)} className={st.mark.includes(s.k) && st.mark.includes(p.k) ? "on" : ""} vectorEffect="non-scaling-stroke" />;
            })}
          </svg>
          {spots.map((s) => (
            <button key={s.k} className={"abs-node" + (st.mark.includes(s.k) ? " on" : "")} style={{ left: `${s.x}%`, top: `${y(s.row)}%` }} disabled={st.auto} onClick={() => dispatch({ type: "lift", k: s.k })}
              aria-label={`Key ${s.k}, level ${s.row + 1}, ${s.parent ? `below ${s.parent}` : "root"}${st.auto ? "" : ". Lift."}`}>{s.k}</button>
          ))}
        </div>
        <div className="abs-order" aria-label={`Keys read from left to right: ${spots.map((s) => s.k).join(", ")}`}>
          {spots.map((s) => <span key={s.k} style={{ left: `${s.x}%` }}>{s.k}</span>)}
        </div>
        <span className="pg-place">Read from left to right</span>
        <p className="abs-note" aria-live="polite">{st.note}</p>
        <div className="pg-actions">
          <PgButton primary={!st.count} onClick={() => dispatch({ type: "fill", to: SOME })} disabled={st.count >= SOME}>Add {SOME} keys</PgButton>
          <PgButton onClick={() => dispatch({ type: "fill", to: st.count + 1 })} disabled={full}>Add one key</PgButton>
          <PgButton onClick={() => dispatch({ type: "fill", to: MAX })} disabled={full}>Fill to {MAX}</PgButton>
          <PgButton onClick={() => dispatch({ type: "find" })} disabled={!st.count}>Find the newest key</PgButton>
          <PgButton onClick={() => dispatch({ type: "restart" })} disabled={!st.count}>Empty the tree</PgButton>
        </div>
        <PgChoice<Order> label="Order of arrival" value={st.order} options={[{ value: "sorted", label: "Keys arrive in order" }, { value: "mixed", label: "Mixed order" }]} onChange={(order) => dispatch({ type: "order", order })} />
        <PgChoice label="Repair" value={st.auto ? "auto" : "hand"} options={[{ value: "hand", label: "Repair by hand" }, { value: "auto", label: "Repair on every insert" }]} onChange={(v) => dispatch({ type: "auto", on: v === "auto" })} />
        <dl className="pg-stats">
          <div><dt>Keys</dt><dd>{st.count}</dd></div>
          <div className={st.count > 3 && h === st.count ? "bad" : ""}><dt>Levels</dt><dd>{h}</dd></div>
          <div><dt>Average lookup</dt><dd>{st.count ? (total(st.tree) / st.count).toFixed(1) : "0"}</dd></div>
          <div><dt>Rotations</dt><dd>{st.turns}</dd></div>
        </dl>
      </div>

      {st.turns > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your tree</span>
          <p className="pg-takeaway">{summary(st)}</p>
          <span className="label">Comparisons per lookup with 1,000 keys</span>
          {([["In order, no repair", scale.chain], ["Mixed order, no repair", scale.mixed], ["In order, repair on every insert", scale.auto]] as const).map(([name, v]) => (
            <div className="abs-bar" key={name}><span>{name}</span><b>{v >= 100 ? v.toFixed(0) : v.toFixed(1)}</b><i><em style={{ width: `${(100 * v) / scale.chain}%` }} /></i></div>
          ))}
        </div>
      )}

      <PgSources links={[
        { title: "Self-Balancing Trees in Algorithm Playground", href: "https://linnps.github.io/algorithm-playground/05-trees/" },
        { title: "VisuAlgo's AVL tree", href: "https://visualgo.net/en/bst" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.abs-map { position: relative; height: 390px; margin-top: 6px; }
.abs-map svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.abs-map line { stroke: var(--ink-2); stroke-width: 1px; opacity: .7; } .abs-map line.on { stroke: var(--accent); stroke-width: 2px; opacity: 1; }
.abs-node { position: absolute; transform: translate(-50%, -50%); width: 28px; height: 22px; padding: 0; border: 1px solid var(--ink-2); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: .74rem; cursor: pointer; transition: left .3s, top .3s; }
.abs-node.on { background: var(--hl); border: 2px solid var(--accent); font-weight: 700; } .abs-node:disabled { cursor: default; }
.abs-order { position: relative; height: 20px; border-top: 1px solid var(--line); font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
.abs-order span { position: absolute; transform: translateX(-50%); }
.abs-note { margin: 0; min-height: 2.8em; }
.abs-bar { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; font-size: .92rem; width: 100%; }
.abs-bar i { grid-column: 1 / -1; height: 8px; background: var(--surface-2); display: block; } .abs-bar em { display: block; height: 100%; background: var(--accent); }
@media (max-width: 480px) { .abs-node { width: 19px; height: 20px; font-size: .64rem; } .abs-order { font-size: .62rem; letter-spacing: -.06em; } }
@media (prefers-reduced-motion: reduce) { .abs-node { transition: none; } }
`;
