"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COLUMNS, ROWS, columnStore, init, rowStore, step, summary, value, why, type Guess, type Layout, type Op } from "./model";

const VERB: Record<Op, string> = { report: "read", load: "read", add: "written" };

function Store({ title, layout, op }: { title: string; layout: Layout; op: Op | null }) {
  return (
    <section className="pg-side" aria-label={`${title}: ${layout.touched} of 8 blocks touched`}>
      <header><h4>{title}</h4><span className="rc-n">{op ? `${layout.touched} of 8 blocks ${VERB[op]}` : "8 blocks"}</span></header>
      <ul className="rc-blocks">
        {layout.blocks.map((b) => (
          <li key={b.label} className={b.touched ? "hit" : ""}>
            <span className="rc-label">{b.label}{b.how && b.how !== "plain" ? ` · ${b.how}` : ""}<i>{b.bytes} B</i></span>
            <span className="rc-cells" aria-hidden="true">
              {b.cells.map((c) => <i key={`${c.column}${c.row}`} className={c.needed ? "need" : ""} title={`order ${101 + c.row}, ${c.column}: ${value(c.column, c.row)}`} />)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function RowVsColumn() {
  const { state: st, dispatch } = useModel(step, init);
  const r = rowStore(st), c = columnStore(st);
  const line = summary(st);

  return (
    <PgFrame title="The same table, stored twice" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="A report adds up total per region for some days. It needs 3 of the 8 columns. The row store reads all 8 of its blocks. How many does the column store read?"
        options={[{ value: "8", label: "8 blocks" }, { value: "3", label: "3 blocks" }, { value: "1", label: "1 block" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.seen} answer="3"
        explain="A block holds one column there, so three columns are three blocks. The other five stay on disk." />

      <div className="pg-req">
        <span className="label">Run some work on both</span>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "op", op: "report" })}>Run the report</PgButton>
          <PgButton onClick={() => dispatch({ type: "op", op: "load" })}>Load one order</PgButton>
          <PgButton onClick={() => dispatch({ type: "op", op: "add" })}>Add an order</PgButton>
        </div>
        {st.op === "load" && (
          <label className="rc-range">
            <span className="pg-place">Order {101 + st.order}</span>
            <input type="range" min={0} max={ROWS - 1} value={st.order} aria-label="Order to load" aria-valuetext={`Order ${101 + st.order}`}
              onChange={(e) => dispatch({ type: "order", order: Number(e.target.value) })} />
          </label>
        )}
        <span className="label">Columns the report needs{st.seen ? "" : " · run it once to change them"}</span>
        <div className="rc-cols">
          {COLUMNS.map((col) => (
            <button key={col} className="pg-btn" aria-pressed={st.columns.includes(col)} disabled={!st.seen} onClick={() => dispatch({ type: "column", column: col })}>{col}</button>
          ))}
        </div>
        <PgChoice label="Compress the column blocks" value={st.compress ? "on" : "off"} onChange={(v) => dispatch({ type: "compress", compress: v === "on" })}
          options={[{ value: "off", label: "Plain values" }, { value: "on", label: "Compress columns" }]} />
      </div>

      <div className="pg-sides">
        <Store title="Row store" layout={r} op={st.op} />
        <Store title="Column store" layout={c} op={st.op} />
      </div>
      <p className="muted">Each square is one value. Outlined blocks were touched. Filled squares are the values the work needed.</p>

      <dl className="pg-stats" aria-live="polite">
        <div><dt>Row blocks</dt><dd>{r.touched}</dd></div>
        <div><dt>Row bytes</dt><dd>{r.bytes}</dd></div>
        <div><dt>Column blocks</dt><dd>{c.touched}</dd></div>
        <div><dt>Column bytes</dt><dd>{c.bytes}</dd></div>
      </dl>
      <p className="pg-explain" aria-live="polite">{why(st)}</p>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your table</span>
          <p>{line}</p>
          <p className="pg-takeaway">A row store keeps together what you change together. A column store keeps together what you add up together. Pick the layout by the work, and keep both if you have both kinds.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Stanford CS145: Storage Layout", href: "https://cs145.web.app/Module3-nanoDB/storage-layout.html" },
        { title: "the Apache Parquet concepts page", href: "https://parquet.apache.org/docs/concepts/" },
      ]} />

      <style>{`
        .rc-n { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
        .rc-cols { display: flex; flex-wrap: wrap; gap: 4px; }
        .rc-cols .pg-btn { font-family: var(--f-code); font-size: .74rem; padding: 3px 8px; }
        .rc-cols .pg-btn[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
        .rc-range { display: grid; gap: 4px; max-width: 320px; }
        .rc-range input { width: 100%; accent-color: var(--accent); }
        .rc-blocks { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px !important; }
        .rc-blocks li { border: 1px solid var(--line); background: var(--surface); padding: 5px 6px; display: grid; gap: 4px; min-width: 0; transition: border-color .2s; }
        .rc-blocks li.hit { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
        .rc-label { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 6px; font-family: var(--f-code); font-size: .64rem; }
        .rc-label i { font-style: normal; color: var(--ink-2); }
        .rc-cells { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 2px; }
        .rc-cells i { height: 9px; border: 1px solid var(--line); background: var(--surface-2); transition: background .2s; }
        .rc-cells i.need { background: var(--accent); border-color: var(--accent); }
        @media (prefers-reduced-motion: reduce) { .rc-blocks li, .rc-cells i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
