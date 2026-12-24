"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, COLLECTS, TIMES, WORKERS,
  init, outcome, revealed, source, step,
  type Collect, type Fate, type Guess, type Known, type Run, type State,
} from "./model";

const CSS = `
.pyex-code { margin: 0; font-size: .72rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pyex-pick { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 4px; }
.pyex-pick button { border: 1px solid var(--line); background: var(--surface); padding: 6px 0; font-family: var(--f-code); font-size: .8rem; }
.pyex-pick button[aria-pressed="true"] { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.pyex-range { display: grid; gap: 4px; font-size: .88rem; }
.pyex-range input { width: 100%; accent-color: var(--accent); }
.pyex-lanes { display: grid; gap: 4px; }
.pyex-lane { position: relative; height: 26px; border: 1px solid var(--line); background: var(--surface); }
.pyex-lane i { position: absolute; top: 2px; bottom: 2px; border-left: 2px solid var(--bg); background: var(--good); color: var(--bg); font-style: normal; font-family: var(--f-code); font-size: .68rem; display: grid; place-items: center; overflow: hidden; transform-origin: left; animation: pyex-grow .3s ease-out both; }
.pyex-lane i.failed { background: var(--pain); }
.pyex-lane i.still { animation: none; }
@keyframes pyex-grow { from { transform: scaleX(0); } }
@media (prefers-reduced-motion: reduce) { .pyex-lane i { animation: none; } }
.pyex-axis { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); }
.pyex-grid { width: 100%; border-collapse: collapse; font-size: .8rem; table-layout: fixed; }
.pyex-grid th, .pyex-grid td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; overflow-wrap: anywhere; }
.pyex-grid thead th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); }
.pyex-grid th:first-child { width: 4.6em; font-family: var(--f-code); }
.pyex-grid td.ok { color: var(--good); }
.pyex-grid td.bad { color: var(--pain); }
.pyex-grid tr.gap td { background: var(--pain-bg); font-weight: 700; }
.pyex-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pyex-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pyex-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pyex-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const COLLECT: Record<Collect, string> = { submit: "submit, then done", map: "loop over pool.map", each: "ask each future" };
const FATE: Record<Fate, string> = { stored: "stored", failed: "upload failed", cancelled: "never tried" };
const KNOWN: Record<Known, string> = { stored: "stored", failed: "failed", nothing: "nothing" };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "raises", label: "Nothing, the exception stops the job" },
  { value: "seven", label: "archived 7 invoices" },
  { value: "eight", label: "archived 8 invoices" },
];

const list = (ids: number[]) => ids.length < 2 ? ids.join("") : `${ids.slice(0, -1).join(", ")} and ${ids[ids.length - 1]}`;

function why(r: Run): string {
  const o = r.outcome, c = r.config.collect;
  if (o.failed === 0) return "Nothing failed, so all three versions look equally good. Click an invoice above to break it.";
  if (c === "submit") return "Each exception was put into a future, and the futures were thrown away. The log line counts what was submitted.";
  if (c === "each") return "Every future was asked for its result, inside a try of its own. One failure does not hide another.";
  const rest = o.unheard.length ? ` Invoice ${list(o.unheard)} failed as well, and nobody was told.` : "";
  return `map hands out results in input order. At invoice ${o.raised} it raised, the loop ended, and uploads that had not started were cancelled.${rest}`;
}

function Takeaway({ st }: { st: State }) {
  const bad = st.runs.filter((r) => r.outcome.failed > 0);
  if (bad.length < 2 || new Set(bad.map((r) => r.config.collect)).size < 2) return <p className="pg-note">Break at least one invoice and run it with two ways of collecting.</p>;
  const failed = bad.reduce((n, r) => n + r.outcome.failed, 0), unheard = bad.reduce((n, r) => n + r.outcome.unheard.length, 0);
  const lie = bad.filter((r) => r.config.collect === "submit").length;
  return (
    <p className="pg-takeaway">
      In {bad.length} runs {failed} {failed === 1 ? "upload" : "uploads"} failed, and your code never heard about {unheard} of them.
      {lie > 0 && ` The log claimed all ${TIMES.length} were archived ${lie === 1 ? "once" : `${lie} times`} when that was not true.`}{" "}
      The worker keeps the exception in the future. Ask every future for its result, and catch the error per future, or the failure stays there.
    </p>
  );
}

export default function Executors() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const c = st.config, last = st.last, full = Math.max(...outcome(c).tasks.map((t) => t.end));
  return (
    <PgFrame title="Who hears about the failed upload?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A nightly job uploads {TIMES.length} invoices to the archive on a thread pool. <b>Break some uploads, choose how the job collects its results, and run it.</b>
      </p>

      <PgPredict<Guess>
        question="The upload of invoice 3 raises StorageError. The job calls submit() for all eight and never looks at the futures. What does it log?"
        options={GUESSES} value={st.guess} onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)} answer="eight"
        explain="The worker catches the exception and stores it in the future. Nobody asks that future, so the job carries on and counts what it submitted." />

      <div className="pg-card">
        <span className="label">Click an invoice to make its upload fail</span>
        <div className="pyex-pick">
          {TIMES.map((ms, i) => (
            <button key={i} aria-pressed={c.fails.includes(i + 1)} aria-label={`Invoice ${i + 1}, ${ms} ms, ${c.fails.includes(i + 1) ? "will fail" : "works"}`} onClick={() => dispatch({ type: "toggle", id: i + 1 })}>{i + 1}</button>
          ))}
        </div>
        <span className="label">How the job collects results</span>
        <PgChoice<Collect> label="How the job collects results" value={c.collect} onChange={(v) => dispatch({ type: "collect", collect: v })} options={COLLECTS.map((v) => ({ value: v, label: COLLECT[v] }))} />
        <label className="pyex-range">
          Worker threads: {c.workers}
          <input type="range" min={WORKERS.min} max={WORKERS.max} value={c.workers} onChange={(e) => dispatch({ type: "workers", workers: Number(e.target.value) })} />
        </label>
        <pre className="pyex-code">{source(c).join("\n")}</pre>
        <div className="pg-actions"><button className="pg-btn primary" onClick={() => dispatch({ type: "run" })}>Run the job</button></div>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">What happened, and what your code was told</span>
        {!last && <p className="pg-empty">Not run yet with these settings.</p>}
        {last && (
          <>
            <div className="pyex-lanes" aria-hidden="true">
              {Array.from({ length: last.config.workers }, (_, w) => (
                <div key={w} className="pyex-lane">
                  {last.outcome.tasks.filter((t) => t.worker === w).map((t) => (
                    <i key={`${st.runs.length}-${t.id}`} className={(t.fate === "failed" ? "failed " : "") + (reduced ? "still" : "")}
                      style={{ left: `${(t.start / full) * 100}%`, width: `${((t.end - t.start) / full) * 100}%`, animationDelay: reduced ? undefined : `${t.start * 2}ms` }}>{t.id}</i>
                  ))}
                </div>
              ))}
              <div className="pyex-axis"><span>0 ms</span><span>{full} ms</span></div>
            </div>
            <table className="pyex-grid">
              <thead><tr><th scope="col">Invoice</th><th scope="col">What happened</th><th scope="col">Your code was told</th></tr></thead>
              <tbody>
                {last.outcome.tasks.map((t) => (
                  <tr key={t.id} className={t.fate !== "stored" && t.known === "nothing" ? "gap" : ""}>
                    <th scope="row">{t.id}</th>
                    <td className={t.fate === "stored" ? "ok" : "bad"}>{FATE[t.fate]}</td>
                    <td className={t.known === "stored" ? "ok" : t.known === "failed" ? "bad" : ""}>{KNOWN[t.known]}{t.heardAt !== null && `, at ${t.heardAt} ms`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="pg-stats">
              <div><dt>Stored</dt><dd>{last.outcome.stored} of {TIMES.length}</dd></div>
              <div className={last.outcome.unheard.length ? "bad" : ""}><dt>Failures unheard</dt><dd>{last.outcome.unheard.length} of {last.outcome.failed}</dd></div>
              <div className={last.outcome.cancelled ? "bad" : ""}><dt>Never tried</dt><dd>{last.outcome.cancelled}</dd></div>
              <div className={last.outcome.log === null ? "bad" : ""}><dt>The job ends with</dt><dd>{last.outcome.log === null ? "StorageError" : "a log line"}</dd></div>
            </dl>
            {last.outcome.log && <pre className="pyex-code">INFO {last.outcome.log}</pre>}
            <p className="pg-note">{why(last)}</p>
          </>
        )}
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pyex-goals">{CHALLENGES.map((ch) => <li key={ch.id} className={ch.met(st.runs) ? "met" : ""}>{ch.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "the concurrent.futures documentation", href: "https://docs.python.org/3/library/concurrent.futures.html" },
        { title: "Super Fast Python on exceptions in thread pools", href: "https://superfastpython.com/threadpoolexecutor-exception-handling/" },
      ]} />
    </PgFrame>
  );
}
