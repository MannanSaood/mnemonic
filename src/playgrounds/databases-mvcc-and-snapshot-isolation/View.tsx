"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PER_PAGE, init, load, old, pages, removable, seenBy, size, step, summary, type Guess, type Level } from "./model";

const SEEN = { new: "new readers see this", report: "only the report sees this", nobody: "nobody can see this" };

export default function MvccAndSnapshots() {
  const { state: s, dispatch } = useModel(step, init);
  const line = summary(s);
  const olds = old(s);
  const held = s.hours === null ? null : load(s.hours, true);
  const freed = s.hours === null ? null : load(s.hours, false);

  return (
    <PgFrame title="The report nobody closed" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="A report reads this row and stays open. Then five updates replace the row, one after another. Vacuum runs. How many of the five old versions does it remove?"
        options={[
          { value: "all", label: "All 5" },
          { value: "four", label: "4, it keeps the one the report needs" },
          { value: "none", label: "None" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="none"
        explain="Vacuum compares each old version with the oldest open snapshot. Every version replaced after that snapshot stays, even the ones that no reader can reach." />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Report</span>
          <PgChoice<Level> label="Isolation level of the report" value={s.level} onChange={(level) => dispatch({ type: "level", level })}
            disabledOptions={s.report ? [s.level === "rr" ? "rc" : "rr"] : []}
            options={[{ value: "rr", label: "Repeatable read" }, { value: "rc", label: "Read committed" }]} />
          <div className="pg-actions">
            {!s.report && <PgButton primary onClick={() => dispatch({ type: "open" })}>1. Open the report</PgButton>}
            {s.report && <PgButton onClick={() => dispatch({ type: "read" })}>Read again</PgButton>}
            {s.report && <PgButton onClick={() => dispatch({ type: "end" })}>End the report</PgButton>}
          </div>
          <p className="pg-note">{s.report ? `Open. It has read ${s.report.reads.join(", ")}.` : "Not running."}</p>
        </div>
        <div className="pg-card">
          <span className="label">Everyone else</span>
          <div className="pg-actions">
            <PgButton onClick={() => dispatch({ type: "update", times: 1 })}>Update once</PgButton>
            <PgButton primary onClick={() => dispatch({ type: "update", times: 5 })}>2. Update 5 times</PgButton>
            <PgButton primary onClick={() => dispatch({ type: "vacuum" })}>3. Run vacuum</PgButton>
          </div>
          <p className="pg-note" aria-live="polite">{s.note}</p>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">The table file · one row, customer 7</span>
        <ol className="mvc-slots">
          {s.slots.map((v, i) => {
            if (!v) return <li key={i} className="free"><b>free</b><small>slot {i + 1}</small></li>;
            const seen = seenBy(s, v);
            return (
              <li key={i} className={seen}>
                <b>{v.value} calls</b>
                <small>written by {v.xmin}</small>
                <small>{v.xmax === null ? "current" : `replaced by ${v.xmax}`}</small>
                <small className="who">{SEEN[seen]}</small>
                {v.xmax !== null && <small>{removable(s, v) ? "vacuum may remove it" : "vacuum must keep it"}</small>}
              </li>
            );
          })}
        </ol>
        <dl className="pg-stats">
          <div><dt>Current rows</dt><dd>1</dd></div>
          <div className={olds.length > 1 ? "bad" : ""}><dt>Old versions</dt><dd>{olds.length}</dd></div>
          <div><dt>Vacuum may remove</dt><dd>{olds.filter((v) => removable(s, v)).length}</dd></div>
          <div className={pages(s) > 1 ? "bad" : ""}><dt>File, pages of {PER_PAGE}</dt><dd>{pages(s)}</dd></div>
        </dl>
      </div>

      <div className="pg-req">
        <span className="label">Now 200,000 rows and 500 updates a second. Leave the report open for</span>
        <div className="pg-actions mvc-hours">
          {[1, 4, 8].map((h) => <button key={h} className="pg-btn" aria-pressed={s.hours === h} onClick={() => dispatch({ type: "hours", hours: h })}>{h} {h === 1 ? "hour" : "hours"}</button>)}
        </div>
        {held && freed && (
          <div className="mvc-bars" aria-live="polite">
            {[{ t: "Report open the whole time", r: held }, { t: "Report ended in the first minute", r: freed }].map(({ t, r }, i) => (
              <div key={t}>
                <span>{t}</span><b>{size(r.megabytes)}</b>
                <i className={i === 0 ? "bad" : ""} style={{ width: `${Math.max(1, (100 * r.megabytes) / held.megabytes)}%` }} />
                <small>{r.peakOld.toLocaleString("en-US")} old versions at the peak. Autovacuum ran {r.runs} times{r.useless ? " and removed nothing" : ""}.</small>
              </div>
            ))}
          </div>
        )}
      </div>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your report cost</span>
          <p>{line}</p>
          <p className="pg-takeaway">Vacuum can clean up only to the oldest open snapshot. End the transaction as soon as you have read what you need.</p>
        </div>
      )}

      <PgSources links={[
        { title: "boringSQL's MVCC visualizer", href: "https://boringsql.com/visualizers/mvcc/" },
        { title: "PostgreSQL's page on routine vacuuming", href: "https://www.postgresql.org/docs/current/routine-vacuuming.html" },
      ]} />

      <style>{`
        .mvc-slots { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 6px; }
        .mvc-slots li { border: 1px solid var(--line); border-top-width: 3px; background: var(--surface); padding: 6px 8px; display: grid; gap: 1px; align-content: start; min-height: 104px; }
        .mvc-slots b { font-family: var(--f-code); font-size: .86rem; }
        .mvc-slots small { font-size: .74rem; color: var(--ink-2); line-height: 1.3; }
        .mvc-slots .who { color: var(--ink); }
        .mvc-slots li.new { border-color: var(--good); }
        .mvc-slots li.report { border-color: var(--accent); }
        .mvc-slots li.nobody { border-color: var(--pain); background: var(--pain-bg); }
        .mvc-slots li.free { border-style: dashed; opacity: .7; }
        .mvc-bars { display: grid; gap: 10px; }
        .mvc-bars > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; }
        .mvc-bars i, .mvc-bars small { grid-column: 1 / -1; }
        .mvc-bars i { display: block; height: 10px; background: var(--good); transition: width .3s var(--ease); }
        .mvc-bars i.bad { background: var(--pain); }
        .mvc-bars small { color: var(--ink-2); }
        .mvc-hours .pg-btn[aria-pressed="true"] { border-color: var(--accent); }
        @media (prefers-reduced-motion: reduce) { .mvc-bars i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
