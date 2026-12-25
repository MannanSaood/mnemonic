"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BUDGET, WINDOW, init, result, step, type Wait } from "./model";

export default function QuotaPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s);
  const top = Math.max(...r.seconds.map((x) => x.ok + x.refused));
  return (
    <PgFrame title="Thirty programs at midnight" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="30 programs ask in the same second. 10 fit into each window of 10 seconds. A refused program tries again every second. How many refusals are there until all 30 are done?"
        options={[{ value: "20", label: "20" }, { value: "60", label: "About 60" }, { value: "300", label: "300" }]}
        value={s.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.ran}
        answer="300"
        explain="20 programs are refused ten times in the first window, and 10 programs ten times in the second. That is 200 and 100, for 30 jobs."
      />
      <div className="pg-card aqu-set">
        <span className="label">A refused program waits</span>
        <PgChoice<Wait> label="How a refused program waits" value={s.wait} options={[{ value: "second", label: "one second" }, { value: "double", label: "1, 2, 4, 8… seconds" }, { value: "told", label: "as Retry-After says" }]} onChange={(value) => dispatch({ type: "wait", value })} />
        <label><input type="checkbox" checked={s.random} onChange={() => dispatch({ type: "random" })} /> and a random bit more</label>
        <span className="label">Your server</span>
        <label><input type="checkbox" checked={s.cost} onChange={() => dispatch({ type: "cost" })} /> counts by work. A report costs 8 units, an order 1</label>
        {!s.ran && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Start at midnight</PgButton></div>}
      </div>
      {s.ran && (
        <>
          <div className="pg-card">
            <span className="label">Requests in each second, {r.done} seconds in all</span>
            <div className="aqu-chart" role="img" aria-label={`${r.requests} requests over ${r.done} seconds. ${r.refused} were refused. The largest crowd after the start was ${r.crowd} in one second.`}>
              {r.seconds.map((x, i) => (
                <span key={i} className={i % WINDOW === 0 ? "win" : ""}>
                  <i className="no" style={{ height: `${(x.refused / top) * 100}%` }} />
                  <i className="ok" style={{ height: `${(x.ok / top) * 100}%` }} />
                </span>
              ))}
            </div>
            <p className="aqu-key"><b className="ok" /> done <b className="no" /> refused. A line marks each new window with {BUDGET} units.</p>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your night</span>
            <p>{r.requests} requests for 30 jobs, {r.refused} of them refused. All done after {r.done} seconds. The largest crowd after the start: {r.crowd} in one second. The most work in one window: {r.hardest} units, with {BUDGET} planned.</p>
            <p className="pg-takeaway">{s.wait === "second" ? "Every refusal costs you a request and brings nobody forward. The programs were not told when to return, so they knock."
              : s.wait === "double" ? "Fewer refusals, and still a guess. Some programs come just before the window opens, and then wait far too long."
                : !s.random ? `Each program returns at the right time, and it is the same time for all. ${r.crowd} of them arrive in one second.`
                  : s.cost ? "Told when to return, spread out, and counted by work. The night is longer, and the database never gets more than you planned."
                    : r.hardest > BUDGET ? `The crowd is gone. But the limit counts a report as one, so a window can hold ${r.hardest} units of work. Count by work.`
                      : "The crowd is gone."}</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "HTTP semantics, Retry-After", href: "https://www.rfc-editor.org/rfc/rfc9110#field.retry-after" }, { title: "the draft for RateLimit headers", href: "https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/" }]} />
      <p className="pg-note">A small simulation. Three of the 30 programs ask for a report. The random waits are the same in each run, so you can compare.</p>
    </PgFrame>
  );
}

const CSS = `
.aqu-set { justify-items: start; }
.aqu-set label { display: inline-flex; align-items: center; gap: 6px; font-size: .92rem; }
.aqu-set input { accent-color: var(--accent); width: 16px; height: 16px; margin: 0; flex: none; }
.aqu-chart { display: flex; align-items: stretch; height: 120px; border-bottom: 1px solid var(--ink-2); }
.aqu-chart span { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; padding: 0 .5px; }
.aqu-chart span.win { border-left: 1px dashed var(--ink-2); }
.aqu-chart .no, .aqu-key .no { background: var(--pain); }
.aqu-chart .ok, .aqu-key .ok { background: var(--good); }
.aqu-key { margin: 0; font-size: .82rem; color: var(--ink-2); }
.aqu-key b { display: inline-block; width: 10px; height: 10px; }
`;
