"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { JOBS, OPENS, TODAY, after, clockText, init, night, rerun, step, type Job, type Plan, type Status } from "./model";

const NAME: Record<Job, string> = { load: "load the sales", sums: "add up the days", report: "make the report" };
const SAY: Record<Status, string> = { ok: "ended, right data", stale: "ended, old data", failed: "failed", waiting: "not started" };
const pos = (m: number) => `${(m / OPENS) * 100}%`;

export default function Orchestration() {
  const { state: s, dispatch } = useModel(step, init);
  const bars = night(s), now = after(s), report = now[2], old = report.euros !== TODAY;
  const green = bars.filter((b) => b.status === "ok" || b.status === "stale").length;
  return (
    <PgFrame title="Three jobs and one slow night" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Three jobs start at 01:00, 02:00 and 03:00. Tonight the first one takes 90 minutes, not 40. What does the report show in the morning?"
        options={[{ value: "error", label: "An error" }, { value: "late", label: "Today's sales, a bit later" }, { value: "old", label: "Yesterday's sales" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.ran} answer="old"
        explain="The second job starts at 02:00 whatever happens. The new sales are not there until 02:30, so it adds up the old ones, and it ends without an error." />

      <div className="pg-req">
        <span className="label">Your night</span>
        <label className="deor-slide"><span>Loading takes <b>{s.load} minutes</b></span><input type="range" min={10} max={300} step={10} value={s.load} onChange={(e) => dispatch({ type: "load", minutes: Number(e.target.value) })} /></label>
        <PgChoice label="Result of loading" value={s.fails ? "yes" : "no"} options={[{ value: "no", label: "loading works" }, { value: "yes", label: "loading fails at the end" }]} onChange={(v) => dispatch({ type: "fails", on: v === "yes" })} />
        <PgChoice<Plan> label="What starts a job" value={s.plan} options={[{ value: "clock", label: "each job at its own time" }, { value: "graph", label: "when the job before it is done" }]} onChange={(value) => dispatch({ type: "plan", value })} />
        {!s.ran && <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the night</PgButton>}
      </div>

      {s.ran && (
        <>
          <ol className="deor-night">
            {bars.map((b) => (
              <li key={b.job}>
                <span>{NAME[b.job]}</span>
                <div className="deor-line" role="img" aria-label={`${NAME[b.job]}: ${b.status === "waiting" ? "not started" : `${clockText(b.start)} to ${clockText(b.end)}, ${SAY[b.status]}`}`}>
                  {b.status !== "waiting" && <i className={b.status} style={{ left: pos(b.start), width: pos(b.end - b.start) }} />}
                </div>
                <small className={b.status}>{b.status === "waiting" ? SAY.waiting : `${clockText(b.start)}–${clockText(b.end)} ${SAY[b.status]}`}</small>
              </li>
            ))}
          </ol>
          <div className="deor-tables" aria-live="polite">
            {now.map((b) => <div key={b.job} className={b.euros === TODAY ? "ok" : "old"}><span className="label">{b.job === "load" ? "sales" : b.job === "sums" ? "day totals" : "report"}</span><b>€{b.euros}</b><small>{b.euros === TODAY ? "today" : "yesterday"}{s.cleared && rerun(s, s.cleared).includes(b.job) ? ", made again" : ""}</small></div>)}
          </div>
          <div className="pg-req">
            <span className="label">It is morning and the source is fine. Run one job again</span>
            <div className="pg-actions">{JOBS.map((j) => <PgButton key={j} onClick={() => dispatch({ type: "clear", job: j })}>{NAME[j]}</PgButton>)}</div>
            {s.cleared && <p className="muted">Ran again: {rerun(s, s.cleared).map((j) => NAME[j]).join(", ")}.</p>}
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">In the morning</span>
            <p>{old
              ? s.plan === "clock"
                ? `The report shows €${report.euros} and the source has €${TODAY}. ${green} of 3 jobs ended without an error${s.cleared ? ", and running one of them again did not start the ones after it" : ""}.`
                : s.cleared ? `You ran a job whose input is still old. Go back to the first job that is wrong.` : `Nothing new was made, because loading failed. The report is old, and one job is red, so somebody knows.`
              : s.cleared ? "The report is right again." : `The report is right. It was ready at ${clockText(bars[2].end)}.`}</p>
            <p className="pg-takeaway">A time says when you hope that the data is there. A dependency says that it is.</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "Airflow on runs, clearing and backfills", href: "https://airflow.apache.org/docs/apache-airflow/stable/core-concepts/dag-run.html" }]} />
      <p className="pg-note">A small simulation. With the graph, a job starts in the minute in which the one before it ends.</p>
    </PgFrame>
  );
}

const CSS = `
.deor-slide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 12px; align-items: center; font-size: .92rem; }
.deor-slide input { width: 100%; accent-color: var(--accent); }
.pg-req > .pg-choice, .pg-req > .pg-btn { justify-self: start; }
.deor-night { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 6px; }
.deor-night li { display: grid; grid-template-columns: 8.5rem minmax(0, 1fr) 13rem; gap: 10px; align-items: center; font-size: .88rem; }
.deor-line { position: relative; height: 18px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
.deor-line i { position: absolute; top: 0; bottom: 0; background: var(--good); }
.deor-line i.stale { background: var(--accent); opacity: .55; }
.deor-line i.failed { background: var(--pain); }
.deor-night small { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
.deor-night small.failed, .deor-night small.stale { color: var(--pain); }
.deor-tables { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.deor-tables > div { display: grid; gap: 2px; padding: 8px 10px; border: 1px solid var(--line); border-left: 3px solid var(--good); }
.deor-tables > div.old { border-left-color: var(--pain); background: var(--pain-bg); }
@media (max-width: 640px) { .deor-slide, .deor-night li { grid-template-columns: minmax(0, 1fr); gap: 3px; } }
`;
