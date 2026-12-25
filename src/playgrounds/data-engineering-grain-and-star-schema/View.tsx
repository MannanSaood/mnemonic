"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DESIGNS, DESIGN_IDS, MAX_LINES, answer, byProduct, euro, facts, init, realFee, step, total } from "./model";

export default function Grain() {
  const { state: s, dispatch } = useModel(step, init);
  const real = realFee(s.orders), d = s.design, rows = d ? facts(s.orders, d) : [], a = d ? answer(s) : null, parts = d && s.question === "product" ? byProduct(s.orders, d) : null;
  const lines = s.orders.reduce((n, o) => n + o.lines.length, 0);
  return (
    <PgFrame title="Where does the shipping fee go?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Four orders paid €22 for shipping in all. You join the orders to their 8 lines and add up the fee column. What do you get?"
        options={[{ value: "17", label: "€17" }, { value: "22", label: "€22" }, { value: "47", label: "€47" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.tried.includes("wide")} answer="47"
        explain="The join writes the fee of an order on each of its lines. An order with three lines counts its fee three times." />

      <div className="pg-req">
        <span className="label">The source: {s.orders.length} orders, {lines} lines, {euro(real)} shipping</span>
        <ul className="degs-orders">
          {s.orders.map((o) => (
            <li key={o.id}>
              <b>{o.id}</b><span>fee {euro(o.fee)}</span>
              <span className="degs-lines">{o.lines.map((x, i) => <code key={i}>{x.product}</code>)}</span>
              <button className="pg-btn" disabled={o.lines.length >= MAX_LINES} onClick={() => dispatch({ type: "add", order: o.id })} aria-label={`Add a bulb to order ${o.id}`}>+ bulb</button>
            </li>
          ))}
        </ul>
      </div>

      <div className="pg-req">
        <span className="label">Build the table for the report</span>
        <div className="pg-actions" role="group" aria-label="Design">
          {DESIGN_IDS.map((id) => <button key={id} className="pg-btn" aria-pressed={d === id} onClick={() => dispatch({ type: "design", value: id })}>{d === id ? "● " : ""}{DESIGNS[id].label}</button>)}
        </div>
        {d && (
          <>
            <PgChoice label="Question" value={s.question} options={[{ value: "total", label: "Shipping in all" }, { value: "product", label: "Shipping per product" }]} onChange={(value) => dispatch({ type: "question", value })} />
            <p><b>One row is {DESIGNS[d].grain}.</b></p>
            <code className="degs-sql">{DESIGNS[d].sql}</code>
            <ul className="degs-rows" aria-label="Rows of the table">
              {rows.map((r, i) => (
                <li key={i} className={!r.counted ? "skip" : r.repeat ? "rep" : ""}>
                  <code>{r.order}</code><code>{r.product ?? "–"}</code><code>{euro(r.fee)}</code><span>{!r.counted ? "left out" : r.repeat ? "same fee again" : ""}</span>
                </li>
              ))}
            </ul>
            {s.question === "product" && (parts
              ? <p className="degs-parts">{parts.map((p) => <span key={p.product}>{p.product} <b>{euro(p.cents)}</b></span>)}</p>
              : <p>This table has no product column. It cannot answer the question, and it says so instead of guessing.</p>)}
            {a && <p className={"degs-total " + (a.right ? "ok" : "bad")} aria-live="polite">
              {a.cents === null ? "No answer" : <>Report {s.question === "product" ? "adds up to" : "says"} <b>{euro(a.cents)}</b></>}<span>paid: {euro(real)}</span>
            </p>}
          </>
        )}
      </div>

      {s.tried.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your table</span>
          <p>{s.orders.length} fees, {lines} lines. The joined table reports {euro(total(facts(s.orders, "wide")))}, DISTINCT reports {euro(total(facts(s.orders, "distinct")))}, and customers paid {euro(real)}.{s.added > 0 && ` You added ${s.added} ${s.added === 1 ? "bulb" : "bulbs"}. No fee changed, and the joined total still grew.`}</p>
          <p className="pg-takeaway">Say what one row is before you add a column. A fee per order fits a table of orders. On a table of lines, only a share of it fits.</p>
        </div>
      )}
      <PgSources links={[{ title: "Kimball Group on grain", href: "https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/grain/" }]} />
    </PgFrame>
  );
}

const CSS = `
.degs-orders, .degs-rows { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 4px; }
.degs-orders li { display: grid; grid-template-columns: 2em 6em minmax(0, 1fr) auto; gap: 8px; align-items: center; font-size: .86rem; }
.degs-lines { display: flex; flex-wrap: wrap; gap: 3px; }
.degs-lines code { font-size: .7rem; }
.degs-orders .pg-btn { padding: 2px 8px; font-size: .78rem; }
.degs-sql { font-size: .76rem; overflow-wrap: anywhere; }
.degs-rows li { display: grid; grid-template-columns: 2.4em 4em 4.6em minmax(0, 1fr); gap: 8px; padding: 2px 8px; background: var(--surface); border-left: 3px solid var(--line); font-size: .82rem; }
.degs-rows code { background: none; padding: 0; font-size: .78rem; }
.degs-rows li.rep { border-left-color: var(--pain); background: var(--pain-bg); }
.degs-rows li.skip code:nth-child(3) { text-decoration: line-through; opacity: .6; }
.degs-parts { display: flex; flex-wrap: wrap; gap: 4px 14px; font-family: var(--f-code); font-size: .84rem; }
.degs-total { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; padding: 6px 10px; border: 1px solid var(--line); }
.degs-total.ok { border-color: var(--good); background: var(--good-bg); }
.degs-total.bad { border-color: var(--pain); background: var(--pain-bg); }
@media (max-width: 640px) { .degs-orders li { grid-template-columns: 2em minmax(0, 1fr) auto; } .degs-lines { grid-column: 1 / -1; grid-row: 2; } }
`;
