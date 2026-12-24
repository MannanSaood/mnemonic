"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { NAME, PAGES, SCRIPT, TOTAL, describe, explain, init, isDirty, recover, step, summary, sweep, total, type Guess } from "./model";

export default function WalAndRecovery() {
  const { state: s, dispatch } = useModel(step, init);
  const { m, phase } = s;
  const running = phase === "running";
  const r = running ? null : recover(m);
  const disk = r === null || phase === "crashed" ? m.disk : phase === "redo" ? r.afterRedo : r.final;
  const line = summary(s);
  const sum = total(disk);

  return (
    <PgFrame title="Pull the plug" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="T1 has committed, but its two pages are not on disk yet. T2 has not committed, but its page is. The power goes. After recovery, whose changes are in the data?"
        options={[
          { value: "disk", label: "T2's, as on disk" },
          { value: "t1", label: "T1's only" },
          { value: "neither", label: "Neither" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="t1"
        explain="The log on disk decides. It holds T1's changes and its commit, so they are redone. It also holds T2's change with the old value and no commit, so that one is undone." />

      <div className="pg-req">
        <span className="label">T1 pays Ben $100 from Ana. T2 pays Ben $50 from Cara.</span>
        <div className="pg-actions">
          {running && <PgButton onClick={() => dispatch({ type: "setup" })}>Set up the question</PgButton>}
          {running && <PgButton onClick={() => dispatch({ type: "next" })} disabled={m.done === SCRIPT.length}>{m.done < SCRIPT.length ? `Run: ${describe(SCRIPT[m.done])}` : "Both committed"}</PgButton>}
          {running && <PgButton primary onClick={() => dispatch({ type: "crash" })}>⚡ Pull the plug</PgButton>}
          {phase === "crashed" && <PgButton primary onClick={() => dispatch({ type: "recover" })}>Recover: redo from the log</PgButton>}
          {phase === "redo" && <PgButton primary onClick={() => dispatch({ type: "recover" })}>Recover: undo the unfinished</PgButton>}
          {phase === "undo" && <PgButton primary onClick={() => dispatch({ type: "again" })}>Start over and crash elsewhere</PgButton>}
        </div>
        <p className="pg-note" aria-live="polite">{explain(s)}</p>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">The log</span>
          <ol className="wcr-log">
            {SCRIPT.map((rec, i) => {
              const state = i < m.flushed ? "disk" : i < m.done ? (running ? "mem" : "lost") : "todo";
              const act = !r || state !== "disk" ? "" : phase !== "crashed" && r.redone.includes(rec.lsn) && !(phase === "undo" && r.undone.includes(rec.lsn)) ? "redone" : phase === "undo" && r.undone.includes(rec.lsn) ? "undone" : "";
              return (
                <li key={rec.lsn} className={state}>
                  <span>{rec.lsn} · {describe(rec)}</span>
                  <small>{act || { disk: "on disk", mem: "in memory", lost: "lost", todo: "" }[state]}</small>
                </li>
              );
            })}
          </ol>
        </div>
        <div className="pg-card">
          <span className="label">The data pages</span>
          <table className="wcr-pages">
            <thead><tr><th scope="col">Page</th><th scope="col">Memory</th><th scope="col">Disk</th><th scope="col"><span className="wcr-sr">Action</span></th></tr></thead>
            <tbody>
              {PAGES.map((p) => (
                <tr key={p}>
                  <th scope="row">{NAME[p]}</th>
                  <td className={running && isDirty(m, p) ? "dirty" : ""}>{running ? m.mem[p].value : "gone"}</td>
                  <td>{disk[p].value}</td>
                  <td>{running && <button className="pg-btn" disabled={!isDirty(m, p)} onClick={() => dispatch({ type: "write", page: p })} aria-label={`Write ${NAME[p]}'s page to disk`}>write</button>}</td>
                </tr>
              ))}
              <tr><th scope="row">Total</th><td>{running ? total(m.mem) : ""}</td><td className={sum === TOTAL ? "" : "bad"}>{sum}</td><td /></tr>
            </tbody>
          </table>
          {phase === "undo" && r && <p className={"wcr-verdict" + (r.right ? " ok" : "")}>{r.right ? "Right: exactly the committed state" : `Wrong: committed was ${PAGES.map((p) => r.expected[p]).join(" / ")}`}</p>}
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Before a page goes to disk</span>
        <PgChoice label="What happens before a page is written to disk" value={s.rule ? "on" : "off"} onChange={(v) => dispatch({ type: "rule", on: v === "on" })}
          options={[{ value: "on", label: "Flush its log records first" }, { value: "off", label: "Just write the page" }]} />
        {!s.rule && <p className="pg-rule">Try it: run two steps, write Cara, pull the plug, recover.</p>}
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "sweep" })}>Try every possible crash</PgButton></div>
        {s.swept && (
          <dl className="pg-stats wcr-sweep" aria-live="polite">
            <div><dt>Log first</dt><dd>{sweep(true).right} of {sweep(true).crashes} right</dd></div>
            <div className="bad"><dt>Page first</dt><dd>{sweep(false).right} of {sweep(false).crashes} right</dd></div>
          </dl>
        )}
      </div>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your crashes</span>
          <p>{line}</p>
          <p className="pg-takeaway">Pages may reach the disk late, early or in any order. As long as the log gets there first, the log can put them right.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the ARIES simulator by Larry Xu and Michael Whittaker", href: "https://mwhittaker.github.io/aries/" },
        { title: "PostgreSQL's introduction to WAL", href: "https://www.postgresql.org/docs/current/wal-intro.html" },
      ]} />

      <style>{`
        .wcr-log { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 4px; }
        .wcr-log li { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; border-left: 3px solid var(--line); background: var(--surface); padding: 4px 8px; font-family: var(--f-code); font-size: .78rem; }
        .wcr-log small { color: var(--ink-2); font-size: .7rem; white-space: nowrap; }
        .wcr-log li.disk { border-left-color: var(--good); }
        .wcr-log li.mem { border-left-color: var(--accent); border-left-style: dashed; }
        .wcr-log li.lost { border-left-color: var(--pain); text-decoration: line-through; }
        .wcr-log li.todo { opacity: .5; }
        .wcr-pages { width: 100%; border-collapse: collapse; font-size: .85rem; margin: 0; }
        .wcr-pages th, .wcr-pages td { text-align: left; padding: 4px 6px; border-bottom: 1px solid var(--line); }
        .wcr-pages td { font-family: var(--f-code); font-variant-numeric: tabular-nums; }
        .wcr-pages td.dirty { color: var(--accent); font-weight: 600; }
        .wcr-pages td.bad { color: var(--pain); font-weight: 600; }
        .wcr-pages .pg-btn { padding: 2px 8px; font-size: .76rem; }
        .wcr-verdict { margin: 0; border-left: 3px solid var(--pain); padding-left: 8px; }
        .wcr-verdict.ok { border-left-color: var(--good); }
        .wcr-sweep { grid-template-columns: 1fr 1fr; }
        .wcr-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
      `}</style>
    </PgFrame>
  );
}
