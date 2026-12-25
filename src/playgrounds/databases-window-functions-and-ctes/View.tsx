"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { frame, groups, init, partitionOf, result, sql, step, summary, tied, why, type Guess, type Mode } from "./model";

const MODES: { value: Mode; label: string }[] = [
  { value: "group", label: "GROUP BY" },
  { value: "default", label: "Running total" },
  { value: "rows", label: "Running total, ROWS" },
  { value: "last3", label: "Last 3 orders" },
  { value: "latest", label: "Latest per customer" },
];

export default function SlideTheFrame() {
  const { state: st, dispatch } = useModel(step, init);
  const line = summary(st);
  const sums = st.mode !== "group" && st.mode !== "latest";
  const inFrame = new Set(frame(st, st.selected).map((o) => o.id));
  const inPart = new Set(partitionOf(st, st.selected).map((o) => o.id));

  return (
    <PgFrame title="Slide the frame" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Customer 7 spent $30 on 1 May, then $40 and $25 on 3 May. A running total is ordered by day. What does the row of the $40 order say?"
        options={[{ value: "70", label: "$70" }, { value: "95", label: "$95" }, { value: "65", label: "$65" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.seen} answer="95"
        explain="Both orders of 3 May say $95. Without a frame clause, rows with the same day are added together." />

      <div className="pg-req">
        <span className="label">Pick what to compute</span>
        <PgChoice<Mode> label="What to compute" value={st.mode} options={MODES} onChange={(mode) => dispatch({ type: "mode", mode })} />
        <pre className="wf-sql">{sql(st)}</pre>
        {sums && (
          <div className="pg-actions">
            <PgChoice label="Sort key" value={st.unique ? "id" : "day"} onChange={(v) => dispatch({ type: "unique", unique: v === "id" })}
              options={[{ value: "day", label: "ORDER BY day" }, { value: "id", label: "ORDER BY day, id" }]} />
            <PgChoice label="Partition" value={st.partition ? "on" : "off"} onChange={(v) => dispatch({ type: "partition", partition: v === "on" })}
              options={[{ value: "on", label: "Per customer" }, { value: "off", label: "No partition" }]} />
            <PgButton onClick={() => dispatch({ type: "move" })}>{tied(st) ? "Move order 3 to 4 May" : "Move order 3 back to 3 May"}</PgButton>
          </div>
        )}
      </div>

      {st.mode === "group" ? (
        <ul className="wf-rows" aria-label="Result, one row per customer">
          {groups(st).map((g) => (
            <li key={g.customer} className="wf-folded">
              <span>customer {g.customer}</span><small>orders {g.ids.join(", ")} folded into one row</small><b>${g.total}</b>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="wf-rows" aria-label="Result, one row per order. Pick a row to see what it reads.">
          {result(st).map((r) => {
            const o = r.order;
            const on = sums && inFrame.has(o.id);
            return (
              <li key={o.id}>
                <button aria-pressed={sums ? st.selected === o.id : undefined} onClick={() => dispatch({ type: "select", id: o.id })} disabled={!sums}
                  className={[on ? "in" : "", sums && !inPart.has(o.id) ? "other" : "", sums && st.selected === o.id ? "me" : "", !r.kept ? "cut" : "", st.mode === "latest" && r.kept ? "in" : ""].join(" ")}>
                  <span>#{o.id} · cust {o.customer}</span>
                  <span>{o.day} May · ${o.total}</span>
                  <small>{sums ? (on ? "in frame" : "") : r.kept ? "kept" : "cut"}</small>
                  <b className={r.early ? "early" : ""}>{sums ? `$${r.value}` : `rn ${r.value}`}</b>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {sums && <p className="muted">Pick a row. The marked rows are its frame, the ones its total adds up. A red total already includes a row below it.</p>}
      <p className="pg-explain" aria-live="polite">{why(st)}</p>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your running total</span>
          <p>{line}</p>
          <p className="pg-takeaway">A window function reads neighbours and keeps every row. For a running total, write ROWS and give ORDER BY a unique last column.</p>
        </div>
      )}

      <PgSources links={[
        { title: "SQL Window Functions Explained by Anton Zhiyanov", href: "https://antonz.org/sql-window-functions-book/" },
        { title: "the SQLite window function documentation", href: "https://www.sqlite.org/windowfunctions.html" },
      ]} />

      <style>{`
        .wf-sql { margin: 0; padding: 8px 10px; border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .72rem; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
        .wf-rows { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 4px !important; font-family: var(--f-code); font-size: .78rem; }
        .wf-rows button, .wf-folded { width: 100%; display: grid; grid-template-columns: 6.6em minmax(0, 1fr) auto 4em; gap: 6px; align-items: center; text-align: left; border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; font: inherit; transition: background .2s, border-color .2s; }
        .wf-folded { grid-template-columns: 6.6em minmax(0, 1fr) 4em; }
        .wf-rows small { color: var(--ink-2); font-size: .66rem; }
        .wf-rows b { text-align: right; }
        .wf-rows .in { border-left-color: var(--accent); background: var(--hl); }
        .wf-rows .me { outline: 2px solid var(--accent); outline-offset: -2px; }
        .wf-rows .other, .wf-rows .cut { opacity: .55; }
        .wf-rows b.early { color: var(--pain); }
        @media (prefers-reduced-motion: reduce) { .wf-rows button { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
