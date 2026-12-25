"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { NAMES, init, revealed, run, step, waited, type Cell, type Guess, type Id } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "request", label: "The request, high priority" },
  { value: "report", label: "The report, middle priority" },
  { value: "ship", label: "The log shipper, low priority" },
];
const ORDER: Id[] = ["request", "report", "ship"];
const SAY: Record<Cell, string> = { off: "not there", run: "runs", hold: "runs with the lock", boost: "runs with the lock, at high priority", ready: "waits for the CPU", readyhold: "has the lock and waits for the CPU", blocked: "waits for the lock" };

export default function InversionPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const s = st.setup, r = run(s), first = st.tried[0], w = waited(s);
  return (
    <PgFrame title="Three threads, one CPU" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">The log shipper starts first and takes the lock. <b>At 2 a request arrives. After one unit of work it needs the same lock.</b> At 3 a report starts, which needs only the CPU. The runnable thread with the highest priority always runs.</p>

      <PgPredict<Guess>
        question="Which of the three finishes last?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="request"
        explain="The request waits for the lock. Its holder waits for the CPU, and the report has it. So the report comes first, then the shipper, then the request."
      />

      <div className="pg-card">
        <span className="label">1 · What you can change</span>
        <div className="ppi-rows">
          <span>The shipper compresses</span>
          <PgChoice label="The shipper compresses" value={s.short ? "out" : "in"} onChange={(x) => dispatch({ type: "set", value: { short: x === "out" } })} options={[{ value: "in", label: "Inside the lock" }, { value: "out", label: "Outside the lock" }]} />
          <span>Priority inheritance</span>
          <PgChoice label="Priority inheritance" value={s.inherit ? "on" : "off"} onChange={(x) => dispatch({ type: "set", value: { inherit: x === "on" } })} options={[{ value: "off", label: "Off" }, { value: "on", label: "On" }]} />
          <span>The report</span>
          <PgChoice label="The report" value={s.report ? "y" : "n"} onChange={(x) => dispatch({ type: "set", value: { report: x === "y" } })} options={[{ value: "y", label: "Runs" }, { value: "n", label: "Does not run" }]} />
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })} disabled={st.ran}>Run</PgButton></div>
      </div>

      <div className="pg-card">
        <span className="label">2 · Who has the CPU</span>
        {st.ran ? (
          <div className="ppi-chart">
            {ORDER.map((id) => (
              <div key={id} className="ppi-row">
                <span><b>{NAMES[id].name}</b> {NAMES[id].prio}</span>
                <div className="ppi-bar" style={{ gridTemplateColumns: `repeat(${r.length}, minmax(0, 1fr))` }} role="img" aria-label={`${NAMES[id].name}: ${r.rows[id].map((c, i) => `${i} ${SAY[c]}`).join(", ")}`}>
                  {r.rows[id].map((c, i) => <i key={i} className={c} title={`${i}: ${SAY[c]}`} />)}
                </div>
                <em>{r.end[id] ? `done at ${r.end[id]}` : "–"}</em>
              </div>
            ))}
            <p className="ppi-key"><span><i className="run" />runs</span><span><i className="hold" />runs with the lock</span><span><i className="boost" />the same, at high priority</span><span><i className="blocked" />waits for the lock</span><span><i className="ready" />waits for the CPU</span></p>
          </div>
        ) : <p className="ppi-empty">Press Run to see the time line.</p>}
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your request</span>
        <p>{!st.ran ? "The request has not run yet." : <>It is done at <b>{r.end.request}</b>{first !== r.end.request ? `, instead of ${first}` : ""}. It waited {w} units for the lock. {
          s.short ? (s.inherit ? "The lock was free, so inheritance had nothing to do." : "The lock was free when it was needed.")
          : !s.report ? "Without the report the wait is as long as the compression, and no longer."
          : s.inherit ? "The shipper ran before the report as long as the request waited. The compression itself still had to be waited for."
          : "Most of that time the lock was held by a thread that did not run."}</>}</p>
        <p className="pg-takeaway">A low priority is safe for work that holds nothing others need. First take the slow part out of the lock, then lower the priority.</p>
      </div>

      <PgSources links={[
        { title: "sched(7), nice value and policies", href: "https://man7.org/linux/man-pages/man7/sched.7.html" },
        { title: "Linux kernel, lightweight PI-futexes", href: "https://docs.kernel.org/locking/pi-futex.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ppi-rows { display: grid; grid-template-columns: 12em minmax(0, 1fr); gap: 6px 10px; align-items: center; justify-items: start; font-size: .9rem; }
.ppi-chart { display: grid; gap: 8px; }
.ppi-row { display: grid; grid-template-columns: 10.5em minmax(0, 1fr) 5.5em; gap: 8px; align-items: center; font-size: .86rem; }
.ppi-row em { font-style: normal; font-family: var(--f-code); font-size: .76rem; }
.ppi-bar { display: grid; gap: 1px; height: 22px; }
.ppi-bar i, .ppi-key i { display: block; border: 1px solid transparent; }
.ppi-chart i.run { background: var(--ink-2); }
.ppi-chart i.hold { background: var(--accent); }
.ppi-chart i.boost { background: var(--good); }
.ppi-chart i.blocked { background: var(--pain-bg); border-color: var(--pain); }
.ppi-chart i.ready, .ppi-chart i.readyhold { border-color: var(--line); background: var(--surface); }
.ppi-chart i.readyhold { border-color: var(--accent); }
.ppi-key { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 0; font-size: .78rem; }
.ppi-key span { display: flex; gap: 5px; align-items: center; } .ppi-key i { width: 12px; height: 12px; }
.ppi-empty { margin: 0; color: var(--ink-2); font-size: .9rem; }
@media (max-width: 520px) {
  .ppi-rows { grid-template-columns: 1fr; gap: 3px; } .ppi-rows > .pg-choice { margin-bottom: 6px; }
  .ppi-row { grid-template-columns: minmax(0, 1fr) auto; } .ppi-bar { grid-column: 1 / -1; grid-row: 2; }
}
`;
