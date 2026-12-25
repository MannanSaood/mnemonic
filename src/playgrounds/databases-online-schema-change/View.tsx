"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { END, MAX_REPORT, NAME, POOL, init, step, summary, why, type Guess, type Plan } from "./model";

const pct = (x: number) => `${(100 * Math.min(x, END)) / END}%`;

export default function OnlineSchemaChange() {
  const { state: s, dispatch } = useModel(step, init);
  const o = s.last, line = summary(s);

  return (
    <PgFrame title="Change a table while it is in use" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Adding an empty column takes 10 ms. A report that only reads the table has half a minute left to run. You start the ALTER TABLE now. What do the checkouts on this table feel?"
        options={[
          { value: "ms", label: "A pause of about 10 ms" },
          { value: "report", label: "They stop until the report ends" },
          { value: "none", label: "Nothing, the ALTER waits alone" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="report"
        explain="The ALTER needs the table for itself, so it waits for the report. Requests that arrive later line up behind the ALTER, although they would get along with the report." />

      <div className="pg-req">
        <div className="osc-knobs">
          <span className="pg-place">Change</span>
          <PgChoice<Plan> label="How to make the change" value={s.plan} onChange={(plan) => dispatch({ type: "plan", plan })}
            options={(["add", "single", "split"] as Plan[]).map((p) => ({ value: p, label: NAME[p] }))} />
          <span className="pg-place">Lock timeout</span>
          <PgChoice label="Lock timeout" value={s.timeout ? "on" : "off"} onChange={(v) => dispatch({ type: "timeout", on: v === "on" })}
            options={[{ value: "off", label: "None" }, { value: "on", label: "1 s, then try again" }]} />
          <label className="pg-place" htmlFor="osc-report">Report runs</label>
          <span className="osc-range"><input id="osc-report" type="range" min={0} max={MAX_REPORT} step={5} value={s.report} onChange={(e) => dispatch({ type: "report", seconds: Number(e.target.value) })} /> <b>{s.report} s</b></span>
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the migration</PgButton></div>
      </div>

      <div className="osc-time">
        <div className="osc-row"><span className="label">Report</span><div className="osc-lane"><i className="rep" style={{ left: 0, width: pct(s.report) }} /></div></div>
        <div className="osc-row"><span className="label">Migration</span>
          <div className="osc-lane" role="img" aria-label={o ? `Finished after ${o.done} seconds, gave up ${o.gaveUp} times` : "Not run yet"}>
            {o?.spans.map((p, i) => <i key={i} className={p.kind + (p.ok ? "" : " no")} style={{ left: pct(p.from), width: `max(3px, ${pct(p.to - p.from)})` }} />)}
          </div>
        </div>
        <div className="osc-row"><span className="label">Requests in line</span>
          <div className="osc-line" role="img" aria-label={o ? `At most ${Math.max(...o.line)} requests in line` : "Not run yet"}>
            {(o?.line ?? Array(END).fill(0)).map((q, i) => <i key={i} className={q >= POOL ? "full" : ""} style={{ height: `${(100 * q) / POOL}%` }} />)}
          </div>
        </div>
        <p className="osc-key"><i className="wait" /> waits for the lock <i className="hold" /> holds it <i className="fill" /> fills in batches. The width is {END} seconds, a full line is {POOL} requests.</p>
      </div>

      <p className="osc-why" aria-live="polite">{o ? why(o) : "Press Run the migration. Ten requests per second use the table."}</p>

      {s.runs.length > 0 && (
        <table className="osc-runs">
          <thead><tr><th>Change</th><th>Timeout</th><th>Report</th><th>Longest wait</th><th>Errors</th><th>Done after</th></tr></thead>
          <tbody>{s.runs.map((r, i) => (
            <tr key={i}><td>{NAME[r.plan]}</td><td>{r.timeout ? "1 s" : "none"}</td><td>{r.report} s</td><td className={r.worst > 1 ? "bad" : ""}>{r.worst} s</td><td className={r.errors ? "bad" : ""}>{r.errors}</td><td>{r.done} s</td></tr>
          ))}</tbody>
        </table>
      )}

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your migration did to the site</span>
          <p>{line}</p>
          <p className="pg-takeaway">Two things stop a site: waiting for the lock and holding it. A short lock timeout limits the first, small steps avoid the second.</p>
        </div>
      )}

      <PgSources links={[
        { title: "xata on the Postgres lock queue", href: "https://xata.io/blog/migrations-and-exclusive-locks" },
        { title: "PostgresAI on lock_timeout and retries", href: "https://postgres.ai/blog/20210923-zero-downtime-postgres-schema-migrations-lock-timeout-and-retries" },
      ]} />

      <style>{`
        .osc-knobs { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 10px; align-items: center; justify-items: start; }
        .osc-range { display: inline-flex; gap: 8px; align-items: center; max-width: 100%; font-size: .9rem; }
        .osc-range input { min-width: 0; flex: 1; accent-color: var(--accent); }
        .osc-time { display: grid; gap: 6px; }
        .osc-row { display: grid; grid-template-columns: 78px minmax(0, 1fr); gap: 8px; align-items: center; }
        .osc-lane { position: relative; height: 22px; border: 1px solid var(--line); background: var(--surface); overflow: hidden; }
        .osc-lane i { position: absolute; top: 0; bottom: 0; }
        .osc-time .rep { background: var(--ink-2); opacity: .5; }
        .osc-time .wait { background: var(--pain-bg); border: 1px solid var(--pain); }
        .osc-time .hold { background: var(--pain); }
        .osc-time .fill { background: var(--good-bg); border: 1px solid var(--good); }
        .osc-line { display: flex; align-items: flex-end; height: 64px; border: 1px solid var(--line); background: var(--surface); }
        .osc-line i { flex: 1; background: var(--accent); }
        .osc-line i.full { background: var(--pain); }
        .osc-key { margin: 0; font-size: .84rem; }
        .osc-key i { display: inline-block; width: 12px; height: 12px; vertical-align: -1px; margin-left: 4px; }
        .osc-why { margin: 0; border-left: 3px solid var(--accent); padding-left: 8px; }
        .osc-runs { width: 100%; border-collapse: collapse; font-size: .8rem; }
        .osc-runs th, .osc-runs td { border: 1px solid var(--line); padding: 3px 5px; text-align: left; }
        .osc-runs th { font-family: var(--f-code); font-size: .56rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
        .osc-runs .bad { color: var(--pain); font-weight: 700; }
        @media (max-width: 480px) { .osc-knobs { grid-template-columns: minmax(0, 1fr); } }
      `}</style>
    </PgFrame>
  );
}
