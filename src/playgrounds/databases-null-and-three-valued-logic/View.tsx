"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CUSTOMERS, MAX_ORDERS, customerId, init, kept, step, summary, verdicts, why, type Guess, type Query, type Truth } from "./model";

const QUERIES: { value: Query; label: string }[] = [
  { value: "notin", label: "NOT IN" },
  { value: "notexists", label: "NOT EXISTS" },
  { value: "filtered", label: "NOT IN, no NULLs" },
  { value: "in", label: "IN" },
];

const SQL: Record<Query, string> = {
  notin: "WHERE c.id NOT IN\n  (SELECT o.customer_id FROM orders o)",
  notexists: "WHERE NOT EXISTS\n  (SELECT 1 FROM orders o\n   WHERE o.customer_id = c.id)",
  filtered: "WHERE c.id NOT IN\n  (SELECT o.customer_id FROM orders o\n   WHERE o.customer_id IS NOT NULL)",
  in: "WHERE c.id IN\n  (SELECT o.customer_id FROM orders o)",
};

function Mark({ t }: { t: Truth | null }) {
  return t === null ? <span className="tl-t gone">left out</span> : <span className={`tl-t ${t}`}>{t}</span>;
}

export default function NullTruthLab() {
  const { state: st, dispatch } = useModel(step, init);
  const rows = verdicts(st.orders, st.query);
  const line = summary(st);
  const op = st.query === "notin" || st.query === "filtered" ? "≠" : "=";
  const full = st.orders.length >= MAX_ORDERS;
  const found = kept(st.orders, st.query);

  return (
    <PgFrame title="Truth lab: who never ordered?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Customers 102 and 104 have no order, and NOT IN finds both. Now a guest checks out, so one order has customer_id NULL. Who does NOT IN find?"
        options={[{ value: "both", label: "Still both" }, { value: "one", label: "One of them" }, { value: "none", label: "Nobody" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.seen} answer="none"
        explain="The guest might be 102 or 104. SQL cannot say, so the test is unknown for both, and WHERE keeps only true." />

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "guest" })} disabled={full}>A guest checks out</PgButton>
        <PgButton onClick={() => dispatch({ type: "order", who: 102 })} disabled={full}>Customer 102 orders</PgButton>
      </div>

      <div className="pg-req">
        <span className="label">Pick the query</span>
        <PgChoice<Query> label="Query" value={st.query} options={QUERIES} onChange={(query) => dispatch({ type: "query", query })} />
        <pre className="tl-sql">{SQL[st.query]}</pre>
      </div>

      <div className="tl-wrap" tabIndex={0} role="region" aria-label="Truth value of every test">
        <table className="tl">
          <thead>
            <tr>
              <th scope="col">Customer</th>
              {st.orders.map((o) => (
                <th scope="col" key={o.id}>
                  <button className={"pg-btn" + (o.guest ? " tl-null" : "")} onClick={() => dispatch({ type: "identify", id: o.id })}
                    aria-label={`Order ${o.id}, customer_id ${customerId(o) ?? "NULL"}. ${o.guest ? "Fill in the customer" : "Set it to NULL"}`}>
                    {op} {customerId(o) ?? "NULL"}
                  </button>
                  <button className="tl-x" onClick={() => dispatch({ type: "remove", id: o.id })} aria-label={`Remove order ${o.id}`}>remove</button>
                </th>
              ))}
              <th scope="col">WHERE gets</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.customer} className={v.kept ? "kept" : ""}>
                <th scope="row">{v.customer}</th>
                {v.cells.map((c, i) => <td key={st.orders[i].id}><Mark t={c} /></td>)}
                <td><Mark t={v.result} /> <b>{v.kept ? "kept" : "dropped"}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">Each column is one order. Click its customer_id to hide or fill in who placed it.</p>

      <p className="pg-explain" aria-live="polite"><b>Found {found.length} of {CUSTOMERS.length}. </b>{why(st)}</p>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your report</span>
          <p>{line}</p>
          <p className="pg-takeaway">NULL means not known. For &quot;has no matching row&quot;, write NOT EXISTS: it asks whether a match is there, and that is never unknown.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Modern SQL: The Three-Valued Logic of SQL", href: "https://modern-sql.com/concept/three-valued-logic" },
      ]} />

      <style>{`
        .tl-sql { margin: 0; padding: 8px 10px; border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .72rem; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
        .tl-wrap { overflow-x: auto; border: 1px solid var(--line); background: var(--bg); }
        .tl { border-collapse: collapse; width: 100%; margin: 0; font-family: var(--f-code); font-size: .76rem; }
        .tl th, .tl td { padding: 6px 7px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; white-space: nowrap; }
        .tl thead th { font-size: .66rem; color: var(--ink-2); font-weight: 500; }
        .tl thead .pg-btn { padding: 3px 7px; font-family: var(--f-code); font-size: .74rem; display: block; color: var(--ink); }
        .tl thead .tl-null { border-color: var(--pain); color: var(--pain); border-style: dashed; }
        .tl-x { border: 0; background: none; padding: 3px 0 0; font-size: .64rem; color: var(--ink-2); text-decoration: underline; }
        .tl tr.kept { background: var(--good-bg); }
        .tl-t { padding: 1px 5px; border: 1px solid var(--line); background: var(--surface); }
        .tl-t.true { border-color: var(--good); color: var(--good); }
        .tl-t.unknown { border: 1px dashed var(--pain); color: var(--pain); }
        .tl-t.gone { border: 0; background: none; color: var(--ink-2); }
      `}</style>
    </PgFrame>
  );
}
