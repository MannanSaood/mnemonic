"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AMOUNT, PROGS, acmePayouts, everyOrder, finished, init, numberOf, step, summary, type Guess, type Phase, type Rule } from "./model";

const NEXT: Record<Phase, string> = { start: "Look", looked: "Insert", inserted: "Commit", waiting: "Waiting", paid: "Done", skipped: "Done", refused: "Done", failed: "Done" };
const STATE: Record<Phase, string> = {
  start: "has the invoice", looked: "found nothing", inserted: "row stored, not committed", waiting: "waits for the other program",
  paid: "paid", skipped: "found it, did nothing", refused: "refused by the key", failed: "crashed, row gone",
};
const SQL: Record<Rule, string> = { none: "PRIMARY KEY (id)", number: "UNIQUE (invoice_no)", pair: "UNIQUE (supplier_id, invoice_no)" };

export default function RelationalModelAndKeys() {
  const { state: s, dispatch } = useModel(step, init);
  const line = summary(s), n = acmePayouts(s), orders = everyOrder(s.rule, s.lower);
  return (
    <PgFrame title="Pay each invoice once" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Acme's invoice reached two programs. Each one looks in the table first, and inserts a payout only if it finds none. They run at the same moment. How many payouts are stored?"
        options={[{ value: "zero", label: "None" }, { value: "one", label: "One" }, { value: "two", label: "Two" }]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="two"
        explain="Both looked before either had committed, so both found nothing. Each program did what it should. The rule was never written where both of them meet, in the table." />

      <div className="pg-req">
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "both", how: "together" })}>Run both at the same moment</PgButton>
          <PgButton onClick={() => dispatch({ type: "both", how: "turn" })}>Run one after the other</PgButton>
        </div>
        <span className="label">What the table promises</span>
        <PgChoice<Rule> label="What the table promises" value={s.rule} onChange={(rule) => dispatch({ type: "rule", rule })}
          options={[{ value: "none", label: "Only a made-up id" }, { value: "number", label: "Number is unique" }, { value: "pair", label: "Supplier and number are unique" }]} />
        <code className="rmk-sql">{SQL[s.rule]}</code>
        <span className="label">The file writes the number as</span>
        <PgChoice<"INV" | "inv"> label="The file writes the number as" value={s.lower ? "inv" : "INV"} onChange={(v) => dispatch({ type: "spelling", lower: v === "inv" })}
          options={[{ value: "INV", label: `INV-${s.invoice}` }, { value: "inv", label: `inv-${s.invoice}` }]} />
      </div>
      <p className="rmk-say" aria-live="polite">{s.said}</p>

      <div className="pg-sides">
        {PROGS.map((p) => {
          const phase = s.phase[p], name = p === "portal" ? "Portal" : "Import";
          return (
            <section key={p} className="pg-side" aria-label={name}>
              <header><h4>{name}</h4><span className={"pg-status" + (phase === "waiting" ? "" : " done")}>{STATE[phase]}</span></header>
              <span className="label">Acme, {numberOf(s, p)}, ${AMOUNT.toLocaleString("en-US")}</span>
              <div className="pg-actions">
                <PgButton disabled={finished(phase) || phase === "waiting"} onClick={() => dispatch({ type: "step", prog: p })}>{NEXT[phase]}</PgButton>
                <PgButton disabled={phase !== "inserted"} onClick={() => dispatch({ type: "crash", prog: p })}>Crash</PgButton>
              </div>
            </section>
          );
        })}
      </div>

      <div className={"rmk-table" + (n > 1 ? " bad" : "")} aria-live="polite">
        <div className="rmk-head"><span className="label">id</span><span className="label">supplier</span><span className="label">invoice_no</span><span className="label">stored by</span></div>
        {s.rows.length === 0 && <p className="pg-empty">payouts is empty</p>}
        {s.rows.map((r) => (
          <div key={r.id} className={r.supplier === "Acme" && n > 1 ? "rmk-twice" : r.committed ? "" : "rmk-open"}>
            <span>{r.id}</span><span>{r.supplier}</span><span>{r.no}</span><span>{r.by}{r.committed ? "" : ", open"}</span>
          </div>
        ))}
      </div>
      <div className="pg-actions">
        <PgButton disabled={s.birch !== "none" || s.rows.some((r) => !r.committed)} onClick={() => dispatch({ type: "birch" })}>Birch sends its own INV-{s.invoice}</PgButton>
        <PgButton onClick={() => dispatch({ type: "next" })}>Next invoice</PgButton>
      </div>

      <dl className="pg-stats">
        <div><dt>Payouts for Acme</dt><dd>{n}</dd></div>
        <div className={n > 1 ? "bad" : ""}><dt>Paid too much</dt><dd>${(Math.max(0, n - 1) * AMOUNT).toLocaleString("en-US")}</dd></div>
        <div><dt>Possible orders</dt><dd>{orders.orders}</dd></div>
        <div className={orders.twice ? "bad" : ""}><dt>Of these pay twice</dt><dd>{orders.twice}</dd></div>
      </dl>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your table let through</span>
          <p>{line}</p>
          <p className="pg-takeaway">A made-up id makes every row different, so it stops no duplicate. Declare what makes two rows the same thing as unique, and the table keeps that promise for every program.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Evil Martians on threads that create duplicates", href: "https://evilmartians.com/chronicles/one-row-many-threads-how-to-avoid-database-duplicates-in-rails-applications" },
        { title: "PostgreSQL's notes on uniqueness checks", href: "https://www.postgresql.org/docs/current/index-unique-checks.html" },
      ]} />

      <style>{`
        .rmk-say { margin: 0; min-height: 4.4em; font-weight: 600; }
        .rmk-sql { font-size: .8rem; justify-self: start; overflow-wrap: anywhere; }
        .rmk-table { border: 1px solid var(--line); background: var(--bg); min-height: 7em; }
        .rmk-table.bad { border-color: var(--pain); }
        .rmk-table > div { display: grid; grid-template-columns: 2.2em 1fr 1.2fr 1.3fr; gap: 8px; padding: 5px 10px; font-size: .86rem; border-top: 1px solid var(--line); }
        .rmk-table > .rmk-head { border-top: 0; }
        .rmk-table > p { padding: 8px 10px; }
        .rmk-table span { min-width: 0; overflow-wrap: anywhere; }
        .rmk-table > .rmk-open { color: var(--ink-2); font-style: italic; }
        .rmk-table > .rmk-twice { background: var(--pain-bg); color: var(--pain); }
      `}</style>
    </PgFrame>
  );
}
