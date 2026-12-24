"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  MAX_ITEMS, MAX_PAYMENTS, answer, init, report, step, summary, truth, why,
  type Guess, type Join, type Order, type Query, type Row,
} from "./model";

const QUERIES: { value: Query; label: string }[] = [
  { value: "payments", label: "Payments only" },
  { value: "join", label: "Join items, then SUM" },
  { value: "distinct", label: "SUM(DISTINCT)" },
  { value: "aggregate", label: "Group first, then join" },
];

function sql(q: Query, join: Join): string {
  const j = join === "left" ? "LEFT JOIN" : "JOIN";
  if (q === "payments") return "SELECT SUM(p.amount)\nFROM orders o\nJOIN payments p ON p.order_id = o.id";
  if (q === "aggregate")
    return `SELECT SUM(p.amount), SUM(i.qty)\nFROM orders o\nJOIN (SELECT order_id, SUM(amount) AS amount\n      FROM payments GROUP BY order_id) p ON p.order_id = o.id\n${j} (SELECT order_id, SUM(qty) AS qty\n      FROM order_items GROUP BY order_id) i ON i.order_id = o.id`;
  return `SELECT SUM(${q === "distinct" ? "DISTINCT " : ""}p.amount), SUM(i.qty)\nFROM orders o\nJOIN payments p ON p.order_id = o.id\n${j} order_items i ON i.order_id = o.id`;
}

function Stepper({ label, n, min, max, on }: { label: string; n: number; min: number; max: number; on: (by: 1 | -1) => void }) {
  return (
    <span className="sja-step">
      <span className="pg-place">{label}</span>
      <button className="pg-btn" onClick={() => on(-1)} disabled={n <= min} aria-label={`Remove one of ${label}`}>−</button>
      <b>{n}</b>
      <button className="pg-btn" onClick={() => on(1)} disabled={n >= max} aria-label={`Add one to ${label}`}>+</button>
    </span>
  );
}

function Cells({ rows, order, query }: { rows: Row[]; order: Order; query: Query }) {
  if (!rows.length) return <p className="sja-gone">No row. The inner join dropped this order.</p>;
  const cols = query === "join" || query === "distinct" ? Math.max(1, order.items.length) : 1;
  return (
    <ul className="sja-cells" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} aria-label={`Rows for order ${order.id}`}>
      {rows.map((r) => (
        <li key={`${r.payment}-${r.item}`} className={!r.counted ? (r.copy ? "skip" : "skip real") : r.copy ? "copy" : ""}>
          <b>${r.amount}</b>
          <small>{query === "payments" ? `pay ${r.payment + 1}` : query === "aggregate" ? `${r.units} units` : r.item === null ? "NULL item" : `item ${r.item + 1}`}</small>
        </li>
      ))}
    </ul>
  );
}

export default function SelectJoinsAggregates() {
  const { state: st, dispatch } = useModel(step, init);
  const t = truth(st.orders);
  const r = report(st.orders, st.query, st.join);
  const line = summary(st);
  const joined = st.query !== "payments";

  return (
    <PgFrame title="The revenue report that grew" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question={`Payments add up to $${st.first?.truth ?? t.revenue}. Someone joins order_items so the report can also show units. What will SUM(p.amount) say now?`}
        options={[{ value: "less", label: "Less" }, { value: "same", label: "The same" }, { value: "more", label: "More" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={!!st.first} answer={st.first ? answer(st.first) : "more"}
        explain={st.first ? `It reported $${st.first.got}. The join makes one row per payment and item pair, so a payment appears once for every item in its order.` : ""} />

      <div className="pg-req">
        <span className="label">Pick the query to run</span>
        <PgChoice<Query> label="Query" value={st.query} options={QUERIES} onChange={(query) => dispatch({ type: "query", query })} />
        {joined && (
          <div className="sja-step">
            <span className="pg-place">Join to items</span>
            <PgChoice<Join> label="Join type for order_items" value={st.join} onChange={(join) => dispatch({ type: "join", join })}
              options={[{ value: "left", label: "LEFT JOIN" }, { value: "inner", label: "JOIN" }]} />
          </div>
        )}
        <pre className="sja-sql">{sql(st.query, st.join)}</pre>
      </div>

      <div className="pg-req">
        <span className="label">The rows SUM adds up · change the orders</span>
        {st.orders.map((o) => (
          <section key={o.id} className="sja-order" aria-label={`Order ${o.id}`}>
            <div className="sja-ctl">
              <b className="sja-id">Order {o.id}</b>
              <Stepper label="payments" n={o.payments.length} min={1} max={MAX_PAYMENTS} on={(by) => dispatch({ type: "payments", id: o.id, by })} />
              <Stepper label="items" n={o.items.length} min={0} max={MAX_ITEMS} on={(by) => dispatch({ type: "items", id: o.id, by })} />
            </div>
            <Cells rows={r.rows.filter((x) => x.order === o.id)} order={o} query={st.query} />
          </section>
        ))}
        <p className="muted sja-key">Red rows repeat a payment and are added again. Struck rows are ignored by DISTINCT.</p>
      </div>

      <dl className="pg-stats" aria-live="polite">
        <div><dt>Really paid</dt><dd>${t.revenue}</dd></div>
        <div className={r.revenue === t.revenue ? "" : "bad"}><dt>Report says</dt><dd>${r.revenue}</dd></div>
        <div><dt>Really sold</dt><dd>{t.units} units</dd></div>
        <div className={!joined || r.units === t.units ? "" : "bad"}><dt>Report says</dt><dd>{joined ? `${r.units} units` : "not asked"}</dd></div>
      </dl>
      <p className="pg-explain" aria-live="polite">{why(st)}</p>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your report</span>
          <p>{line}</p>
          <p className="pg-takeaway">Before you SUM over a join, ask what one row stands for. If a row is no longer one payment, group each table down to one row per order first, and join after that.</p>
        </div>
      )}

      <PgSources links={[
        { title: "The problem of SQL fanouts", href: "https://discuss.google.dev/t/the-problem-of-sql-fanouts/119220" },
        { title: "Database Joins: An Interactive Exploration", href: "https://web-apps.thecoatlessprofessor.com/database/joins-demo.html" },
      ]} />

      <style>{`
        .sja-step { display: inline-flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .sja-step .pg-btn { padding: 1px 9px; }
        .sja-step b { min-width: 1em; text-align: center; font-family: var(--f-code); font-size: .85rem; }
        .sja-sql { margin: 0; padding: 8px 10px; border: 1px solid var(--line); background: var(--surface); font-family: var(--f-code); font-size: .7rem; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
        .sja-order { display: grid; gap: 6px; border-top: 1px solid var(--line); padding-top: 8px; }
        .sja-ctl { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; }
        .sja-id { font-family: var(--f-code); font-size: .78rem; }
        .sja-cells { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 4px !important; max-width: 460px; }
        .sja-cells li { display: grid; gap: 0; border: 1px solid var(--good); background: var(--surface); padding: 3px 6px; font-family: var(--f-code); font-size: .8rem; min-width: 0; transition: background .2s, border-color .2s; }
        .sja-cells small { color: var(--ink-2); font-size: .62rem; }
        .sja-cells li.copy { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
        .sja-cells li.skip { border-style: dashed; border-color: var(--line); color: var(--ink-2); }
        .sja-cells li.skip b { text-decoration: line-through; }
        .sja-cells li.real { border-color: var(--pain); color: var(--pain); }
        .sja-gone { color: var(--pain); font-size: .9rem; }
        .sja-key { font-size: .85rem; }
        @media (prefers-reduced-motion: reduce) { .sja-cells li { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
