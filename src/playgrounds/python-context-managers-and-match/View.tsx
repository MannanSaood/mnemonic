"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AT, CHALLENGES, CLEANUPS, MERCHANTS, WAYS,
  init, revealed, source, step,
  type Cleanup, type Event, type Guess, type Run, type State, type Way,
} from "./model";

const CSS = `
.pycm-code { margin: 0; font-size: .72rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pycm-range { display: grid; gap: 4px; font-size: .88rem; }
.pycm-range input { width: 100%; accent-color: var(--accent); }
.pycm-trace { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pycm-trace li { display: grid; grid-template-columns: 5.4em minmax(0, 1fr); gap: 8px; border-left: 3px solid var(--good); background: var(--surface); padding: 5px 8px; font-size: .84rem; overflow-wrap: anywhere; }
.pycm-trace li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.pycm-trace li.go { animation: pycm-in .25s ease-out both; }
.pycm-trace b { font-family: var(--f-code); font-size: .62rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-2); padding-top: .25em; }
@keyframes pycm-in { from { opacity: 0; transform: translateX(-6px); } }
@media (prefers-reduced-motion: reduce) { .pycm-trace li.go { animation: none; } }
.pycm-grid { width: 100%; border-collapse: collapse; font-size: .74rem; table-layout: fixed; }
.pycm-grid th, .pycm-grid td { border: 1px solid var(--line); padding: 4px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
.pycm-grid th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); }
.pycm-grid td.ok { background: var(--good-bg); color: var(--good); }
.pycm-grid td.bad { background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.pycm-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pycm-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pycm-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pycm-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const CLEANUP: Record<Cleanup, string> = { manual: "release() at the end", none: "with", count: "with, __exit__ returns 1" };
const WAY: Record<Way, string> = { end: "runs to the end", return: "return", break: "break", raise: "exception" };
const KIND: Record<Event["kind"], string> = { enter: "enter", pay: "block", leave: "way out", exit: "cleanup", after: "after", caller: "caller", skipped: "missed" };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "error", label: "The ConnectionError" },
  { value: "done", label: "A normal return" },
  { value: "typeerror", label: "A TypeError from __exit__" },
];

function cell(r: Run | undefined): { cls: string; text: string } {
  if (!r) return { cls: "", text: "not run" };
  const o = r.outcome;
  if (o.held) return { cls: "bad", text: o.heard ? "lease held, error heard" : "lease held" };
  if (o.hidden) return { cls: "bad", text: "freed, error lost" };
  return { cls: "ok", text: o.heard ? "freed, error heard" : "freed" };
}

function why(r: Run): string {
  const o = r.outcome, left = MERCHANTS - o.paid, c = r.config;
  if (o.held) return `The job left before the line with release(). The next run finds the lease taken${o.heard ? "" : ", and no error says why"}.`;
  if (o.hidden) return `store.delete() returned 1, the number of keys it deleted, and __exit__ handed that to Python as "I dealt with the exception". ${left} ${left === 1 ? "merchant is" : "merchants are"} unpaid and the log says "payouts done".`;
  if (o.heard) return "The lease is free and the error is on its way to someone who can act on it.";
  if (c.way === "end") return "The easy case. Every version of the cleanup gets it right, which is why the tests pass.";
  if (c.cleanup === "count") return "No exception, so the 1 is ignored. The mistake stays hidden until something raises.";
  return c.cleanup === "manual" ? "break only leaves the loop, so the line with release() is still reached." : `The block ended with ${WAY[c.way]}, and __exit__ ran on the way out.`;
}

function Takeaway({ st }: { st: State }) {
  const held = st.runs.filter((r) => r.outcome.held).length;
  const lost = st.runs.find((r) => r.outcome.hidden);
  const withRuns = st.runs.filter((r) => r.config.cleanup !== "manual").length;
  if (st.runs.length < 2 || withRuns === 0) return <p className="pg-note">Run two or more combinations, at least one of them using with.</p>;
  return (
    <p className="pg-takeaway">
      You ran {st.runs.length} of 12 combinations. release() at the end left the lease held {held} {held === 1 ? "time" : "times"}. with freed it in all {withRuns} of its runs.{" "}
      {lost ? `The one that returned 1 also hid an error, and left ${MERCHANTS - lost.outcome.paid} of ${MERCHANTS} merchants unpaid under a log line that says "payouts done". ` : "Now try an exception with the __exit__ that returns 1. "}
      with guarantees the cleanup. The return value of __exit__ decides what happens to the exception, so return nothing unless you mean to stop it.
    </p>
  );
}

export default function ContextManagers() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const c = st.config, src = source(c), last = st.last;
  return (
    <PgFrame title="Four ways out of a block" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A nightly job takes a lease so that only one copy runs, then pays {MERCHANTS} merchants. <b>Choose how the block ends and how the lease is given back, then run it.</b>
      </p>

      <PgPredict<Guess>
        question="__exit__ ends with return self.store.delete(self.key), which gives 1. A payout raises ConnectionError. What does the caller of the job get?"
        options={GUESSES} value={st.guess} onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)} answer="done"
        explain="1 is a true value, and a true value from __exit__ tells Python to drop the exception. The program continues after the block." />

      <div className="pg-card">
        <span className="label">How the lease is given back</span>
        <PgChoice<Cleanup> label="How the lease is given back" value={c.cleanup} onChange={(v) => dispatch({ type: "cleanup", cleanup: v })} options={CLEANUPS.map((v) => ({ value: v, label: CLEANUP[v] }))} />
        <span className="label">How the block ends</span>
        <PgChoice<Way> label="How the block ends" value={c.way} onChange={(v) => dispatch({ type: "way", way: v })} options={WAYS.map((v) => ({ value: v, label: WAY[v] }))} />
        {c.way !== "end" && (
          <label className="pycm-range">
            It happens at merchant {c.at} of {MERCHANTS}
            <input type="range" min={AT.min} max={AT.max} value={c.at} onChange={(e) => dispatch({ type: "at", at: Number(e.target.value) })} />
          </label>
        )}
        {src.lease.length > 0 && <pre className="pycm-code">{src.lease.join("\n")}</pre>}
        <pre className="pycm-code">{src.job.join("\n")}</pre>
        <div className="pg-actions"><button className="pg-btn primary" onClick={() => dispatch({ type: "run" })}>Run the job</button></div>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">What happened, in order</span>
        {!last && <p className="pg-empty">Not run yet with these settings.</p>}
        {last && (
          <>
            <ol className="pycm-trace">
              {last.outcome.events.map((e, i) => (
                <li key={`${last.key}-${st.runs.length}-${i}`} className={(e.bad ? "bad " : "") + (reduced ? "" : "go")} style={reduced ? undefined : { animationDelay: `${i * 160}ms` }}>
                  <b>{KIND[e.kind]}</b><span>{e.text}</span>
                </li>
              ))}
            </ol>
            <dl className="pg-stats">
              <div><dt>Merchants paid</dt><dd>{last.outcome.paid} of {MERCHANTS}</dd></div>
              <div className={last.outcome.held ? "bad" : ""}><dt>Lease afterwards</dt><dd>{last.outcome.held ? "held" : "free"}</dd></div>
              <div className={last.outcome.hidden ? "bad" : ""}><dt>Log says done</dt><dd>{last.outcome.done ? "yes" : "no"}</dd></div>
              <div className={last.outcome.hidden ? "bad" : ""}><dt>Caller sees an error</dt><dd>{last.outcome.heard ? "yes" : last.outcome.hidden ? "no, it is lost" : "there is none"}</dd></div>
            </dl>
            <p className="pg-note">{why(last)}</p>
          </>
        )}
      </div>

      <div className="pg-card">
        <span className="label">Your runs so far</span>
        <table className="pycm-grid">
          <thead><tr><th scope="col">Way out</th>{CLEANUPS.map((k) => <th key={k} scope="col">{CLEANUP[k]}</th>)}</tr></thead>
          <tbody>
            {WAYS.map((w) => (
              <tr key={w}><th scope="row">{WAY[w]}</th>{CLEANUPS.map((k) => { const x = cell(st.runs.find((r) => r.key === `${k}|${w}`)); return <td key={k} className={x.cls}>{x.text}</td>; })}</tr>
            ))}
          </tbody>
        </table>
        <span className="label">Challenges</span>
        <ul className="pycm-goals">{CHALLENGES.map((ch) => <li key={ch.id} className={ch.met(st.runs) ? "met" : ""}>{ch.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "the expansion of with in the language reference", href: "https://docs.python.org/3/reference/compound_stmts.html#the-with-statement" },
        { title: "PEP 343", href: "https://peps.python.org/pep-0343/" },
        { title: "the contextlib documentation", href: "https://docs.python.org/3/library/contextlib.html" },
      ]} />
    </PgFrame>
  );
}
