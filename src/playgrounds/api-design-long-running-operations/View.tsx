"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AWAY, init, result, step, type Event, type Outcome, type State } from "./model";

const min = (v: number) => `${Number.isInteger(v) ? v : v.toFixed(1)} min`;
const WHY = { timeout: "cut by the proxy", laptop: "laptop closed", cancel: "customer hung up", "": "file received" };

function Design({ title, note, o, s, span, op }: { title: string; note: string; o: Outcome; s: State; span: number; op?: boolean }) {
  const pc = (v: number) => `${(v / span) * 100}%`;
  return (
    <div className="pg-side">
      <header><h4>{title}</h4><span className={"pg-status" + (o.gotAt !== null || o.jobs[0].stopped ? " done" : "")}>{o.gotAt !== null ? `file at ${min(o.gotAt)}` : o.jobs[0].stopped ? "stopped" : "no file"}</span></header>
      <p className="pg-note">{note}</p>
      <div className="alo-jobs">
        {o.jobs.map((j, i) => (
          <div key={i} className="alo-job">
            <div className="alo-track">
              <i className="alo-work" style={{ left: pc(j.start), width: pc(j.end - j.start) }} />
              {!op && <i className="alo-line" style={{ left: pc(j.start), width: pc((j.left ?? j.end) - j.start) }} />}
              {op && s.event === "laptop" && <i className="alo-away" style={{ left: pc(s.work / 2), width: pc(AWAY) }} />}
              {j.left !== null && <i className="alo-cut" style={{ left: pc(j.left) }} />}
            </div>
            <span>{op ? (j.stopped ? `op_12, cancelled at ${min(j.end)}` : s.event === "laptop" ? "op_12, found again after the laptop opened" : "op_12, runs to the end") : `export ${i + 1}: ${WHY[j.reason]}${j.left !== null ? ` at ${min(j.left)}` : ""}`}</span>
          </div>
        ))}
      </div>
      <dl className="alo-num">
        <div className={o.jobs.length > 1 ? "bad" : ""}><dt>exports started</dt><dd>{o.jobs.length}</dd></div>
        <div className={o.gotAt === null && !o.jobs[0].stopped ? "bad" : ""}><dt>server worked</dt><dd>{min(o.burnt)}</dd></div>
        <div><dt>calls</dt><dd>{o.calls}</dd></div>
      </dl>
    </div>
  );
}

export default function OperationsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const { long, op } = result(s);
  const span = Math.max(...long.jobs.map((j) => j.end), op.gotAt ?? 0, s.work) * 1.02;
  const wasted = long.gotAt !== null ? long.burnt - s.work : long.burnt;
  return (
    <PgFrame title="Export a year, and close the laptop" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="An export takes 6 minutes. The proxy cuts every request after 1 minute, and the customer tries 3 times. How many exports does the server run?"
        options={[{ value: "none", label: "None, all were cut" }, { value: "one", label: "One" }, { value: "three", label: "Three" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.started}
        answer="three"
        explain="The proxy ended the connection and not the work. This server goes on, and each new try starts a fresh export, because nothing says that one is running."
      />
      <div className="pg-card">
        <label className="alo-slide"><span>The export takes {s.work} min</span><input type="range" min={1} max={12} value={s.work} onChange={(e) => dispatch({ type: "work", minutes: Number(e.target.value) })} /></label>
        <label className="alo-slide"><span>The proxy hangs up after {s.timeout} min</span><input type="range" min={1} max={15} value={s.timeout} onChange={(e) => dispatch({ type: "timeout", minutes: Number(e.target.value) })} /></label>
        <span className="label">What else happens</span>
        <PgChoice<Event> label="What else happens" value={s.event} options={[{ value: "none", label: "Nothing" }, { value: "laptop", label: "Laptop closes half way" }, { value: "cancel", label: "Cancel after a third" }]} onChange={(value) => dispatch({ type: "event", value })} />
        {!s.started && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "start" })}>Start both</PgButton></div>}
      </div>
      {s.started && (
        <div className="alo-both">
          <Design title="One long request" note="The customer waits, and tries up to 3 times." o={long} s={s} span={span} />
          <Design title="An operation" note="202 at once, then a short question every 5 seconds." o={op} s={s} span={span} op />
          <p className="alo-key"><span><i className="alo-work" />server works</span><span><i className="alo-line" />request is open</span><span><i className="alo-cut" />connection ends</span>{s.event === "laptop" && <span><i className="alo-away" />laptop closed</span>}</p>
        </div>
      )}
      {s.started && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your export</span>
          <p>The long request made the server work {min(long.burnt)}{wasted > 0 ? `, ${min(wasted)} of it for nothing` : ""}{long.gotAt === null && s.event !== "cancel" ? ", and the customer has no file" : ""}. The operation worked {min(op.burnt)}{op.gotAt !== null ? ` and the file was picked up at ${min(op.gotAt)}` : " and then stopped"}.</p>
          <p className="pg-takeaway">{s.event === "cancel"
            ? "Hanging up told this server nothing. An operation has a name, and what has a name can be cancelled."
            : wasted === 0 ? "With a timeout longer than the work and a calm connection, both are fine. Now close the laptop."
              : long.gotAt !== null ? "The customer got the file on a later try, and the server had done the work before. With an id, the first run would have been found again."
                : "The work and the connection have different lifetimes. Give the work an id, and a broken connection costs nothing."}</p>
        </div>
      )}
      <PgSources links={[{ title: "AIP-151, long-running operations", href: "https://google.aip.dev/151" }]} />
      <p className="pg-note">A small simulation. This server goes on working when a client leaves. Some runtimes stop the work, and then it is lost as well.</p>
    </PgFrame>
  );
}

const CSS = `
.alo-slide { display: grid; gap: 3px; font-family: var(--f-code); font-size: .78rem; }
.alo-slide input { width: 100%; accent-color: var(--accent); min-height: 24px; margin: 0; }
.alo-both { display: grid; gap: 10px; }
.alo-jobs { display: grid; gap: 6px; }
.alo-job { display: grid; gap: 1px; font-size: .84rem; color: var(--ink-2); }
.alo-track { position: relative; height: 18px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
.alo-track i { position: absolute; }
.alo-work { top: 9px; height: 6px; background: var(--accent); opacity: .55; }
.alo-line { top: 3px; height: 4px; background: var(--good); }
.alo-cut { top: 0; height: 18px; width: 3px; margin-left: -2px; background: var(--pain); }
.alo-away { top: 0; height: 18px; background: repeating-linear-gradient(135deg, var(--line) 0 3px, transparent 3px 7px); }
.alo-num { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 18px; font-size: .84rem; }
.alo-num div { display: flex; gap: 6px; }
.alo-num dt { color: var(--ink-2); }
.alo-num dd { margin: 0; font-family: var(--f-code); font-size: .78rem; font-weight: 600; }
.alo-num div.bad dd { color: var(--pain); }
.alo-key { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0; font-size: .8rem; color: var(--ink-2); }
.alo-key span { display: inline-flex; align-items: center; gap: 6px; }
.alo-key i { display: inline-block; width: 18px; }
.alo-key i.alo-cut { width: 3px; height: 12px; margin: 0; }
.alo-key i.alo-away { height: 12px; }
`;
