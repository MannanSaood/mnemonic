"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MAX_HOURS, NAMES, fetches, indexPages, init, size, step, summary, tablePages, type Guess, type Name } from "./model";

const TITLE: Record<Name, string> = { plain: "Plain", covering: "Covering", partial: "Covering + partial" };
const SQL: Record<Name, string> = {
  plain: "(status, customer_id)",
  covering: "(status, customer_id) INCLUDE (amount_cents, due_date)",
  partial: "(customer_id) INCLUDE (amount_cents, due_date) WHERE status = 'open'",
};

export default function CoveringAndPartial() {
  const { state: s, dispatch } = useModel(step, init);
  const line = summary(s), hit = tablePages(s, s.index), rows = fetches(s, s.index).length;

  return (
    <PgFrame title="Answer it from the index" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="An index holds every column that a query needs. In the last hour some invoices were issued and others were paid. How often does PostgreSQL still go to the table for this query?"
        options={[
          { value: "never", label: "Never, the index has it all" },
          { value: "changed", label: "For rows on pages that changed" },
          { value: "every", label: "For every row" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="changed"
        explain="An index entry does not say whether its row is visible to you. A page that changed since the last cleanup has to be checked in the table. The untouched pages do not." />

      <div className="pg-req">
        <code className="cpi-sql">SELECT customer_id, sum(amount_cents), min(due_date){s.note ? <b>, max(note)</b> : null} FROM invoices WHERE status = &apos;open&apos; GROUP BY customer_id</code>
        <div className="cpi-knobs">
          <span className="pg-place">Query</span>
          <PgChoice label="Columns of the query" value={s.note ? "note" : "short"} onChange={(v) => dispatch({ type: "note", on: v === "note" })}
            options={[{ value: "short", label: "Amount and due date" }, { value: "note", label: "And the note" }]} />
          <span className="pg-place">Index</span>
          <PgChoice<Name> label="Index to look at" value={s.index} onChange={(index) => dispatch({ type: "index", index })}
            options={NAMES.map((n) => ({ value: n, label: TITLE[n] }))} />
        </div>
        <code className="cpi-sql">{SQL[s.index]}</code>
        <div className="pg-actions">
          <PgButton primary disabled={s.hours >= MAX_HOURS} onClick={() => dispatch({ type: "hour" })}>Run a busy hour</PgButton>
          <PgButton onClick={() => dispatch({ type: "vacuum" })}>VACUUM</PgButton>
        </div>
      </div>

      <div className="cpi-map">
        <span className="label">Table pages. {hit.size} of {s.visible.length} visited with the {TITLE[s.index].toLowerCase()} index, for {rows} rows</span>
        <div role="img" aria-label={`${hit.size} of ${s.visible.length} table pages visited, ${s.visible.filter((v) => !v).length} not marked all-visible`}>
          {s.visible.map((v, p) => <i key={p} className={(v ? "vis" : "dirty") + (hit.has(p) ? " hit" : "")} title={`page ${p}: ${v ? "all-visible" : "changed"}${hit.has(p) ? ", visited" : ""}`} />)}
        </div>
        <p className="cpi-key"><i className="vis" /> all-visible <i className="dirty" /> changed since VACUUM <i className="vis hit" /> visited by the query</p>
      </div>

      <table className="cpi-tab">
        <thead><tr><th>Index</th><th>Its size</th><th>Index pages read</th><th>Table pages read</th><th>Entries written</th></tr></thead>
        <tbody>{NAMES.map((n) => (
          <tr key={n} className={n === s.index ? "on" : ""}>
            <td>{TITLE[n]}</td><td>{size(s, n)} p.</td><td>{indexPages(s, n)}</td>
            <td className={tablePages(s, n).size ? "bad" : "ok"}>{tablePages(s, n).size}</td><td>{s.written[n]}</td>
          </tr>
        ))}</tbody>
      </table>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your query had to read</span>
          <p>{line}</p>
          <p className="pg-takeaway">Put the columns of the query into the index, and only the rows it asks for. Then keep the table vacuumed, or the visits come back.</p>
        </div>
      )}
      <p className="pg-note">Pages are tiny here, 10 invoices each. Real pages hold far more, and the same rules apply.</p>

      <PgSources links={[
        { title: "Markus Winand's page on covering indexes", href: "https://use-the-index-luke.com/sql/clustering/index-only-scan-covering-index" },
        { title: "his page on partial indexes", href: "https://use-the-index-luke.com/sql/where-clause/partial-and-filtered-indexes" },
        { title: "the PostgreSQL wiki on index-only scans", href: "https://wiki.postgresql.org/wiki/Index-only_scans" },
      ]} />

      <style>{`
        .cpi-sql { font-size: .74rem; overflow-wrap: anywhere; }
        .cpi-sql b { color: var(--pain); }
        .cpi-knobs { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 10px; align-items: center; justify-items: start; }
        .cpi-map { display: grid; gap: 6px; }
        .cpi-map > div { display: grid; grid-template-columns: repeat(auto-fill, minmax(20px, 1fr)); gap: 4px; }
        .cpi-map i { display: block; height: 22px; border: 1px solid var(--line); background: var(--surface); }
        .cpi-map i.dirty { border-style: dashed; border-color: var(--pain); background: var(--pain-bg); }
        .cpi-map i.hit { box-shadow: inset 0 0 0 4px var(--accent); }
        .cpi-key { margin: 0; font-size: .84rem; display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; }
        .cpi-key i { width: 16px; height: 16px; }
        .cpi-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
        .cpi-tab th, .cpi-tab td { border: 1px solid var(--line); padding: 4px 5px; text-align: left; }
        .cpi-tab th { font-family: var(--f-code); font-size: .56rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
        .cpi-tab .on { background: var(--hl); }
        .cpi-tab .bad { color: var(--pain); font-weight: 700; }
        .cpi-tab .ok { color: var(--good); font-weight: 700; }
      `}</style>
    </PgFrame>
  );
}
