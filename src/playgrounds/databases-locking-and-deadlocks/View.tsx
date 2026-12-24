"use client";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { ROWS, cycle, finished, init, label, name, queue, step, summary, waitsFor, type Guess, type Shop } from "./model";

export default function LockingAndDeadlocks() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const line = summary(s), circle = cycle(s), over = finished(s);

  return (
    <PgFrame title="Checkouts that wait for each other" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Checkout 1 updates the lamp, then the desk. Checkout 2 updates the desk, then the lamp. Both have done their first update. What happens when both send the second?"
        options={[
          { value: "queue", label: "One waits, then both finish" },
          { value: "forever", label: "Both wait until someone restarts the database" },
          { value: "abort", label: "The database aborts one, the other finishes" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="abort"
        explain="Each holds the row that the other needs. The database finds the circle after a second and rolls one back. That frees its rows, and the other goes on." />

      <div className="pg-req">
        <div className="dld-knobs">
          <span className="pg-place">Checkouts</span>
          <PgChoice<Shop> label="Number of checkouts" value={s.shop} onChange={(shop) => dispatch({ type: "shop", shop })}
            options={[{ value: "two", label: "Two" }, { value: "three", label: "Three" }]} />
          <span className="pg-place">Update rows</span>
          <PgChoice label="Order of the updates" value={s.sorted ? "sorted" : "cart"} onChange={(v) => dispatch({ type: "sorted", on: v === "sorted" })}
            options={[{ value: "cart", label: "In cart order" }, { value: "sorted", label: "Sorted by name" }]} />
          <span className="pg-place">After an abort</span>
          <PgChoice label="After an abort" value={s.retry ? "retry" : "error"} onChange={(v) => dispatch({ type: "retry", on: v === "retry" })}
            options={[{ value: "error", label: "Show the error" }, { value: "retry", label: "Run it again" }]} />
        </div>
        <div className="pg-actions">
          <PgButton primary disabled={over} onClick={() => dispatch({ type: "all" })}>Run in turns to the end</PgButton>
          <PgButton onClick={() => dispatch({ type: "again" })}>Start again</PgButton>
          <span className="dld-ms">{(s.ms / 1000).toFixed(2)} s</span>
        </div>
      </div>

      <div className="dld-txs">
        {s.txs.map((t, i) => {
          const w = waitsFor(s, i);
          return (
            <section key={i} className={"dld-tx " + t.status + (circle?.includes(i) ? " stuck" : "")} aria-label={name(i)}>
              <header><b>{name(i)}</b>{t.tries > 1 && <small>try {t.tries}</small>}</header>
              <ol>
                {[...t.rows.map((r) => `UPDATE ${r}`), "COMMIT"].map((sql, j) => (
                  <li key={sql} className={j < t.at || t.status === "placed" ? "did" : j === t.at && t.status !== "failed" ? "now" : ""}>{sql}</li>
                ))}
              </ol>
              {t.status === "ready" && <PgButton onClick={() => dispatch({ type: "next", tx: i })}>Next statement</PgButton>}
              {w !== null && <p className="dld-wait">waits for {name(w)}</p>}
              {t.status === "placed" && <p className="dld-ok">order placed</p>}
              {t.status === "failed" && <p className="dld-wait">error to the customer</p>}
            </section>
          );
        })}
      </div>

      <div className="dld-rows" aria-label="Rows of the stock table">
        {ROWS.map((r) => {
          const h = s.holder[r], q = queue(s, r);
          return <div key={r} className={h === undefined ? "" : "held"}><b>{r}</b><span>{h === undefined ? "free" : `locked by ${h + 1}`}</span>{q.length > 0 && <span className="q">waiting: {q.map((x) => x + 1).join(", ")}</span>}</div>;
        })}
      </div>

      {circle && (
        <div className="dld-alarm" role="status">
          <p>{circle.map(name).join(" waits for ")} waits for {name(circle[0])}. No statement can end this.</p>
          <PgButton primary onClick={() => dispatch({ type: "wait" })}>Let one second pass</PgButton>
        </div>
      )}

      <PgLog entries={s.log.slice(0, 5)} empty="Press Next statement on one of the checkouts, or run them in turns." reduced={reduced} />

      {s.runs.length > 0 && (
        <table className="dld-runs">
          <thead><tr><th>Run</th><th>Orders</th><th>Errors</th><th>Deadlocks</th><th>Seconds</th></tr></thead>
          <tbody>{s.runs.slice(-4).map((r, i) => (
            <tr key={i}><td>{label(r)}</td><td>{r.placed} of {r.placed + r.failed}</td><td className={r.failed ? "bad" : ""}>{r.failed}</td><td className={r.aborts ? "bad" : ""}>{r.aborts}</td><td>{(r.ms / 1000).toFixed(2)}</td></tr>
          ))}</tbody>
        </table>
      )}

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">How your orders ended</span>
          <p>{line}</p>
          <p className="pg-takeaway">Lock rows in one fixed order, so circles do not form. Keep the retry for the ones you did not see coming.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the deadlock example in PostgreSQL's manual", href: "https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-DEADLOCKS" },
        { title: "parthc6416's DBMS Deadlock Simulator", href: "https://github.com/parthc6416/DBMS-Deadlock-Simulator" },
      ]} />

      <style>{`
        .dld-knobs { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 10px; align-items: center; justify-items: start; }
        .dld-ms { font-family: var(--f-code); font-size: .9rem; align-self: center; font-variant-numeric: tabular-nums; }
        .dld-txs { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
        .dld-tx { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 6px; align-content: start; justify-items: start; }
        .dld-tx.stuck { border-color: var(--pain); background: var(--pain-bg); }
        .dld-tx.placed { border-color: var(--good); }
        .dld-tx header { display: flex; gap: 8px; align-items: baseline; }
        .dld-tx ol { list-style: none; margin: 0 !important; padding: 0 !important; width: 100%; font-family: var(--f-code); font-size: .76rem; }
        .dld-tx li { padding: 2px 6px; border-left: 3px solid transparent; color: var(--ink-2); }
        .dld-tx li.did { border-left-color: var(--good); color: var(--ink); }
        .dld-tx li.now { border-left-color: var(--accent); background: var(--hl); color: var(--ink); }
        .dld-tx p { margin: 0; font-size: .9rem; }
        .dld-wait { color: var(--pain); }
        .dld-ok { color: var(--good); }
        .dld-rows { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
        .dld-rows div { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 2px; font-size: .84rem; min-width: 0; }
        .dld-rows .held { border-color: var(--accent); background: var(--hl); }
        .dld-rows .q { color: var(--pain); }
        .dld-alarm { border: 1px solid var(--pain); background: var(--pain-bg); padding: 8px 12px; display: grid; gap: 8px; justify-items: start; }
        .dld-alarm p { margin: 0; }
        .dld-runs { width: 100%; border-collapse: collapse; font-size: .82rem; }
        .dld-runs th, .dld-runs td { border: 1px solid var(--line); padding: 3px 5px; text-align: left; }
        .dld-runs th { font-family: var(--f-code); font-size: .56rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
        .dld-runs .bad { color: var(--pain); font-weight: 700; }
      `}</style>
    </PgFrame>
  );
}
