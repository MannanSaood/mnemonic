"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DEFAULTS, STEPS, TOTAL, afterCrash, booksRight, init, result, step, summary, type Design, type Guess } from "./model";

const DESIGN: Record<Design, { title: string; sub: string }> = {
  each: { title: "Three commits", sub: "No BEGIN. Every statement commits by itself." },
  tx: { title: "One transaction", sub: "BEGIN, the same three statements, COMMIT." },
};
const DESIGNS: Design[] = ["each", "tx"];
const yesNo = [{ value: "on" as const, label: "Yes" }, { value: "off" as const, label: "No" }];

export default function TransactionsAndAcid() {
  const { state: s, dispatch } = useModel(step, init);
  const line = summary(s);

  return (
    <PgFrame title="Cut the power during a transfer" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Ana sends Ben $100. The power goes after the debit and before the credit. Where is $100 missing after the restart?"
        options={[
          { value: "both", label: "In both designs" },
          { value: "each", label: "Only with three commits" },
          { value: "none", label: "In neither" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="each"
        explain="On its own, the debit is a finished commit and it stays. In a transaction it is part of a commit that never happened, so it does not count." />

      <div className="pg-req">
        <span className="label">Pick the moment the power goes</span>
        <ol className="tac-line">
          {STEPS.map((x) => (
            <li key={x.at} className={s.crash === null ? "" : x.at <= s.crash ? "ran" : "never"}>
              <span>{x.label}</span>
              <button className="pg-btn" aria-pressed={s.crash === x.at} onClick={() => dispatch({ type: "crash", at: x.at })} aria-label={`Cut the power after: ${x.label}`}>
                {s.crash === x.at ? "⚡ power cut" : "cut here"}
              </button>
            </li>
          ))}
        </ol>
        <div className="tac-knob">
          <span className="pg-place">COMMIT waits for the disk</span>
          <PgChoice label="COMMIT waits for the log to reach the disk" value={s.settings.flush ? "on" : "off"} options={yesNo} onChange={(v) => dispatch({ type: "flush", on: v === "on" })} />
        </div>
        <div className="tac-knob">
          <span className="pg-place">Bug: credit only $90</span>
          <PgChoice label="A bug credits only 90 dollars" value={s.settings.bug ? "on" : "off"} options={yesNo} onChange={(v) => dispatch({ type: "bug", on: v === "on" })} />
        </div>
      </div>

      <div className="pg-sides" aria-live="polite">
        {DESIGNS.map((d) => {
          const r = s.crash === null ? null : result(d, s.crash, s.settings, s.retry);
          const b = r?.books ?? { ana: 500, ben: 200, records: 0 };
          return (
            <section key={d} className="pg-side" aria-label={DESIGN[d].title}>
              <header><h4>{DESIGN[d].title}</h4>{r && <span className={"pg-status" + (r.good ? " done" : "")}>{r.label}</span>}</header>
              <p className="muted">{DESIGN[d].sub}</p>
              <dl className="pg-stats tac-books">
                <div><dt>Ana</dt><dd>${b.ana}</dd></div>
                <div><dt>Ben</dt><dd>${b.ben}</dd></div>
                <div className={b.ana + b.ben === TOTAL ? "" : "bad"}><dt>Total</dt><dd>${b.ana + b.ben}</dd></div>
                <div><dt>Transfer records</dt><dd>{b.records}</dd></div>
              </dl>
              <p className="tac-why">{r ? r.why : "Before the transfer."}</p>
              <div className="tac-map" role="img" aria-label={`Crash points tried: ${s.tried.map((p) => `${STEPS[p - 1].short} ${booksRight(afterCrash(d, p, DEFAULTS)) ? "books right" : "books wrong"}`).join(", ") || "none"}`}>
                {STEPS.map((x) => {
                  const seen = s.tried.includes(x.at);
                  const ok = booksRight(afterCrash(d, x.at, DEFAULTS));
                  return <span key={x.at} className={!seen ? "" : ok ? "ok" : "bad"}>{x.short}<b>{!seen ? "?" : ok ? "right" : "wrong"}</b></span>;
                })}
              </div>
            </section>
          );
        })}
      </div>

      {s.crash !== null && s.crash < 5 && (
        <div className="pg-req">
          <span className="label">The client got no answer. Send it again?</span>
          <div className="pg-actions">
            <PgButton onClick={() => dispatch({ type: "retry", retry: "same" })} disabled={s.retry !== null}>Retry with the same transfer id</PgButton>
            <PgButton onClick={() => dispatch({ type: "retry", retry: "new" })} disabled={s.retry !== null}>Retry as a new transfer</PgButton>
          </div>
          {s.retry && <p className="pg-rule">Retried once, with {s.retry === "same" ? "the same id" : "a new id"}. Pick a crash point to start over.</p>}
        </div>
      )}

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your crashes</span>
          <p>{line}</p>
          <p className="pg-takeaway">A transaction promises all or nothing, and that a finished commit stays. Making a retry harmless and writing the right amounts are still your job.</p>
        </div>
      )}

      <PgSources links={[
        { title: "SQLite's Atomic Commit page", href: "https://www.sqlite.org/atomiccommit.html" },
        { title: "PostgreSQL's transactions tutorial", href: "https://www.postgresql.org/docs/current/tutorial-transactions.html" },
      ]} />

      <style>{`
        .tac-line { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 4px; }
        .tac-line li { display: flex; justify-content: space-between; align-items: center; gap: 8px; border-left: 3px solid var(--line); background: var(--surface); padding: 4px 8px; font-family: var(--f-code); font-size: .78rem; }
        .tac-line li span { min-width: 0; overflow-wrap: anywhere; }
        .tac-line li.ran { border-left-color: var(--good); }
        .tac-line li.never span { opacity: .45; text-decoration: line-through; }
        .tac-line .pg-btn { flex: none; padding: 2px 9px; font-size: .76rem; }
        .tac-line .pg-btn[aria-pressed="true"] { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
        .tac-knob { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
        .tac-books { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .tac-why { margin: 0; font-size: .95rem; }
        .tac-map { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 2px; }
        .tac-map span { display: grid; justify-items: center; border: 1px solid var(--line); padding: 2px 0; font-family: var(--f-code); font-size: .58rem; color: var(--ink-2); }
        .tac-map span.ok { border-color: var(--good); background: var(--good-bg); color: var(--good); }
        .tac-map span.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
      `}</style>
    </PgFrame>
  );
}
