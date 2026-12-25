"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PER_DAY, euro, init, result, step, type Mode } from "./model";

export default function Incremental() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), saved = Math.round((1 - r.read / r.full) * 100);
  return (
    <PgFrame title="Thirty nights of new rows" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="One sale in ten arrives late, by up to 5 days. Each night the job takes the rows that are newer than the newest row it has. How much of the late money is missing after 30 nights?"
        options={[{ value: "none", label: "None, a later run finds it" }, { value: "some", label: "The part from the last days" }, { value: "all", label: "All of it" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.ran} answer="all"
        explain="A late row carries an old date. When it arrives, the job already has newer rows, so the row is never “new” again." />

      <div className="pg-req">
        <span className="label">Your source</span>
        <label className="deim-slide"><span><b>{s.late}%</b> of the sales arrive late</span><input type="range" min={0} max={50} step={5} value={s.late} onChange={(e) => dispatch({ type: "late", value: Number(e.target.value) })} /></label>
        <label className="deim-slide"><span>by up to <b>{s.delay} {s.delay === 1 ? "day" : "days"}</b></span><input type="range" min={1} max={10} value={s.delay} onChange={(e) => dispatch({ type: "delay", value: Number(e.target.value) })} /></label>
        <span className="label">Your job</span>
        <PgChoice<Mode> label="What counts as new" value={s.mode} options={[{ value: "event", label: "new by date of the sale" }, { value: "arrival", label: "new by time of arrival" }]} onChange={(value) => dispatch({ type: "mode", value })} />
        {s.mode === "event" && <label className="deim-slide"><span>Each run also reads the last <b>{s.back} {s.back === 1 ? "day" : "days"}</b> again</span><input type="range" min={0} max={10} value={s.back} onChange={(e) => dispatch({ type: "back", value: Number(e.target.value) })} /></label>}
        <PgChoice label="Full rebuild" value={s.weekly ? "yes" : "no"} options={[{ value: "no", label: "never rebuild" }, { value: "yes", label: "rebuild all once a week" }]} onChange={(v) => dispatch({ type: "weekly", on: v === "yes" })} />
        {!s.ran && <PgButton primary onClick={() => dispatch({ type: "run" })}>Run 30 nights</PgButton>}
      </div>

      {s.ran && (
        <>
          <div className="deim-chart" role="img" aria-label={`Sales in the report for each of 30 days. ${r.days.filter((d) => d.loaded < d.there).length} days are incomplete.`}>
            {r.days.map((d, i) => (
              <div key={i}><i className="miss" style={{ height: `${((d.there - d.loaded) / PER_DAY) * 100}%` }} /><i className="have" style={{ height: `${(d.loaded / PER_DAY) * 100}%` }} /></div>
            ))}
          </div>
          <p className="muted">One bar for each day. The upper part has arrived at the source and is not in the report.</p>
          <dl className="pg-stats deim-stats" aria-live="polite">
            <div className={r.missing ? "bad" : ""}><dt>Missing in the report</dt><dd>{euro(r.missing)}</dd></div>
            <div><dt>Arrived late</dt><dd>{euro(r.late)}</dd></div>
            <div><dt>Rows read</dt><dd>{r.read.toLocaleString("en")}</dd></div>
            <div><dt>Full rebuild each night</dt><dd>{r.full.toLocaleString("en")}</dd></div>
          </dl>
          {s.tried.length > 1 && <p className="deim-tried">{s.tried.map((t) => <span key={t.back} className={t.missing ? "" : "ok"}>{t.back} back: {euro(t.missing)}</span>)}</p>}
          <div className="pg-result" aria-live="polite">
            <span className="label">Your trade</span>
            <p>Your job reads {saved}% fewer rows than a full rebuild each night, and {r.missing ? `${euro(r.missing)} of sales never reach the report` : "nothing that has arrived is missing"}.{s.mode === "event" && !s.weekly && (r.missing ? ` Rows are up to ${s.delay} days late and the job looks back ${s.back}.` : s.late > 0 ? ` Looking back ${s.back} days covers rows that are up to ${s.delay} days late.` : "")}{s.mode === "arrival" && " It needs a column with the time of arrival, and it has to write into old days."}{s.weekly && r.missing > 0 && " The weekly rebuild repaired the days before it."}</p>
            <p className="pg-takeaway">“Newer than what I have” leaves out what comes late. Look back as far as your rows are late, and rebuild everything now and then for the ones that are later still.</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "dbt on incremental models", href: "https://docs.getdbt.com/docs/build/incremental-models" }]} />
      <p className="pg-note">A small simulation: 100 sales of €10 a day.</p>
    </PgFrame>
  );
}

const CSS = `
.deim-slide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 12px; align-items: center; font-size: .92rem; }
.deim-slide input { width: 100%; accent-color: var(--accent); }
.pg-req > .pg-choice { justify-self: start; }
.pg-req > .pg-btn.primary { justify-self: start; }
.deim-chart { display: grid; grid-template-columns: repeat(30, minmax(0, 1fr)); gap: 2px; height: 120px; border-bottom: 1px solid var(--line); }
.deim-chart div { display: flex; flex-direction: column; justify-content: flex-end; }
.deim-chart i { transition: height .25s; }
.deim-chart .have { background: var(--accent); }
.deim-chart .miss { background: var(--pain); }
.deim-tried { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 6px; }
.deim-tried span { border: 1px solid var(--pain); color: var(--pain); font-family: var(--f-code); font-size: .72rem; padding: 1px 6px; }
.deim-tried span.ok { border-color: var(--good); color: var(--good); }
@media (max-width: 640px) { .deim-slide { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .deim-chart i { transition: none; } }
`;
