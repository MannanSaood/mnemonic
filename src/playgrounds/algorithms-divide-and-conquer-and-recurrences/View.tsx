"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ARRIVALS, MAX_SPLITS, N, PAIRS, init, mergeLimit, run, step, summary, type Join, type Order, type Prediction } from "./model";

const BIG = 1_000_000, ALL = (BIG * (BIG - 1)) / 2;

export default function SplitTheWorkPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const now = run(st), at = new Map(now.cells.map((c) => [`${c.row},${c.col}`, c]));
  const seqs = ARRIVALS[st.order];
  const sorted = st.join === "sorted" && st.splits > 0;
  return (
    <PgFrame title="Where splitting pays" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question={`${N} events make ${PAIRS} pairs. You split them into two halves of 8. You compare all pairs inside each half, then every event on the left with every event on the right. How many comparisons is that?`}
        options={[{ value: "half", label: "About half, 60" }, { value: "inside", label: "56, those inside the halves" }, { value: "same", label: "Still 120" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="same"
        explain="28 and 28 inside the halves, and 8 × 8 = 64 across. A split only sorts the pairs into groups. None of them goes away."
      />

      <div className="pg-card">
        <span className="label">Every cell is a pair: earlier arrival down, later arrival across</span>
        <div className="dcr-grid" role="img" aria-label={`${now.comparisons} of ${PAIRS} pairs were compared, ${now.wrong} pairs are in the wrong order.`}>
          {seqs.map((s, c) => <span key={`h${c}`} className="dcr-head" style={{ gridColumn: c + 2, gridRow: 1 }}>{sorted ? "" : s}</span>)}
          {seqs.map((s, r) => <span key={`r${r}`} className="dcr-head" style={{ gridColumn: 1, gridRow: r + 2 }}>{sorted ? "" : s}</span>)}
          {now.cells.map((c) => {
            const other = (r: number, k: number) => at.get(`${r},${k}`);
            const edge = (o: typeof c | undefined) => !o || o.level !== c.level;
            return <i key={`${c.row},${c.col}`} style={{ gridColumn: c.col + 2, gridRow: c.row + 2 }}
              className={`dcr-cell l${c.level}${c.compared ? " met" : ""}${c.wrong ? " bad" : ""}${c.level && edge(other(c.row, c.col - 1)) ? " el" : ""}${c.level && edge(other(c.row - 1, c.col)) ? " et" : ""}${c.level && edge(other(c.row, c.col + 1)) ? " er" : ""}${c.level && edge(other(c.row + 1, c.col)) ? " eb" : ""}`} />;
          })}
        </div>
        <p className="dcr-key"><span><i className="dcr-cell met" /> compared</span><span><i className="dcr-cell" /> known without a look</span><span><i className="dcr-cell bad" /> wrong order</span></p>
        {sorted && <p className="dcr-key">In each block, both halves are now in sorted order, so the wrong pairs lie together.</p>}
        <div className="pg-actions">
          <PgButton primary={!st.revealed} onClick={() => dispatch({ type: "split", by: 1 })} disabled={st.splits >= MAX_SPLITS}>{st.splits ? "Split every part again" : "Split in two halves"}</PgButton>
          <PgButton onClick={() => dispatch({ type: "split", by: -1 })} disabled={!st.splits}>Undo a split</PgButton>
        </div>
        {st.revealed && (
          <PgChoice<Join> label="How two halves are joined" value={st.join} onChange={(join) => dispatch({ type: "join", join })}
            options={[{ value: "all", label: "Compare left with right, all of it" }, { value: "sorted", label: "Halves come back sorted" }]} />
        )}
        <PgChoice<Order> label="How the events arrived" value={st.order} onChange={(order) => dispatch({ type: "order", order })}
          options={[{ value: "near", label: "Nearly in order" }, { value: "mixed", label: "Jumbled" }, { value: "reversed", label: "In reverse" }]} />
        <dl className="pg-stats">
          <div><dt>Pairs</dt><dd>{PAIRS}</dd></div>
          <div className={now.comparisons === PAIRS ? "bad" : ""}><dt>Comparisons</dt><dd>{now.comparisons}</dd></div>
          <div><dt>Wrong pairs</dt><dd>{now.wrong}</dd></div>
          <div><dt>Splits</dt><dd>{st.splits}</dd></div>
        </dl>
        {st.splits > 0 && (
          <div className="dcr-levels">
            <span className="label">Comparisons on each level</span>
            {now.levels.map((l, i) => (
              <div key={l.size}><span>{l.joins} {l.joins === 1 ? "join" : "joins"} of {l.size} events</span><b>{l.comparisons}</b><i><em style={{ width: `${(100 * l.comparisons) / 64}%` }} className={`l${i + 1}`} /></i></div>
            ))}
            {now.rest > 0 && <div><span>inside the parts that are left</span><b>{now.rest}</b><i><em style={{ width: `${(100 * now.rest) / 64}%` }} /></i></div>}
          </div>
        )}
      </div>

      {st.splits > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your count</span>
          <p className="pg-takeaway">{summary(st)}</p>
          {sorted && <p>With 1,000,000 events, that is at most {mergeLimit(BIG).toLocaleString("en-US")} comparisons in place of {ALL.toLocaleString("en-US")}.</p>}
        </div>
      )}

      <PgSources links={[
        { title: "the recursion tree visualiser at entcs.org", href: "https://entcs.org/tools/recursion-tree-visualizer" },
        { title: "the divide and conquer lecture of CSE 417 at the University of Washington", href: "https://courses.cs.washington.edu/courses/cse417/22au/lecture/09-dc1.pdf" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.dcr-grid { display: grid; grid-template-columns: repeat(17, minmax(0, 1fr)); width: 100%; max-width: 440px; margin: 0 auto; }
.dcr-head { font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); display: grid; place-items: center; aspect-ratio: 1; min-width: 0; }
.dcr-cell { display: block; aspect-ratio: 1; min-width: 0; border: 1px solid transparent; box-shadow: inset 0 0 0 .5px var(--line); position: relative; transition: background .25s; }
.dcr-cell.met { background: color-mix(in srgb, var(--accent) 45%, transparent); }
.dcr-cell.bad::after { content: ""; position: absolute; inset: 30%; background: var(--pain); }
.dcr-cell.el { border-left-color: var(--ink); } .dcr-cell.et { border-top-color: var(--ink); } .dcr-cell.er { border-right-color: var(--ink); } .dcr-cell.eb { border-bottom-color: var(--ink); }
.dcr-key { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: .86rem; color: var(--ink-2); }
.dcr-key span { display: inline-flex; align-items: center; gap: 6px; } .dcr-key .dcr-cell { width: 16px; flex: none; }
.dcr-levels { display: grid; gap: 6px; font-size: .92rem; }
.dcr-levels div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; }
.dcr-levels i { grid-column: 1 / -1; height: 8px; background: var(--surface-2); display: block; } .dcr-levels em { display: block; height: 100%; background: var(--accent); }
@media (prefers-reduced-motion: reduce) { .dcr-cell { transition: none; } }
`;
