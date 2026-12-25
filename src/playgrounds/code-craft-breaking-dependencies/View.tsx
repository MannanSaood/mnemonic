"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DEPS, DUE, LINES, amounts, init, money, overpaid, step, type Bank, type Dep } from "./model";

const lines = (n: number) => `${n} ${n === 1 ? "line" : "lines"}`;
const WHAT: Record<Dep, [string, string]> = {
  settings: ["Settings", "read from the environment"],
  fees: ["Fee table", "1%, at least 0.30"],
  log: ["Logger", "writes a line per payout"],
  clock: ["Clock", "dates the log"],
};

export default function BreakingDependenciesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const run = st.last, green = !!run?.sent && !run.red, over = overpaid(st);
  const first = st.recorded !== null;

  return (
    <PgFrame title="Get it into a test" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="This payout class uses five things from outside. How many must you replace before a first test can run?"
        options={[{ value: "one", label: "One" }, { value: "some", label: "Two or three" }, { value: "all", label: "All five" }]}
        value={st.guess}
        onChange={(value) => dispatch({ type: "guess", value })}
        revealed={first}
        answer="one"
        explain="Only the bank login stops the class on a test machine. The settings, the fee table, the logger and the clock work there as they are."
      />
      <p className="pg-rule"><b>Get a first test around this class, then pass in whatever else you like.</b> Run it to see where it stops. Each thing you pass in edits a few lines of the class.</p>

      <div className="pg-sides">
        <section className="pg-side">
          <header><h4>PayoutRun</h4><span className={"pg-status" + (first ? " done" : "")}>{first ? "has a test" : "no tests"}</span></header>
          <div className="cbd-row bank">
            <span><b>Bank</b><small>logs in when the object is created · {lines(LINES.bank)}</small></span>
            <PgChoice<Bank> label="What the class gets as its bank" value={st.bank} onChange={(value) => dispatch({ type: "bank", value })}
              disabledOptions={first ? ["real", "nothing"] : []}
              options={[{ value: "real", label: "Real" }, { value: "nothing", label: "Nothing" }, { value: "recorder", label: "Recorder" }]} />
          </div>
          {DEPS.map((d) => {
            const on = st.passed.includes(d);
            return (
              <div key={d} className="cbd-row">
                <span><b>{WHAT[d][0]}</b><small>{WHAT[d][1]} · {lines(LINES[d])}</small></span>
                <button className="pg-btn" disabled={on || st.shipped} aria-label={`${WHAT[d][0]}: ${on ? "passed in" : "pass it in"}`} onClick={() => dispatch({ type: "pass", dep: d })}>{on ? "Passed in" : "Pass it in"}</button>
              </div>
            );
          })}
        </section>

        <section className="pg-side">
          <header><h4>The test</h4><span className={"pg-status" + (green ? " done" : "")}>{!run ? "not run" : run.stop ? "stopped" : run.red ? "red" : "green"}</span></header>
          <ol className="cbd-trace" aria-live="polite">
            {!run && <li className="idle">{st.blind + st.watched ? "The class has changed since the last run." : "Nothing has run yet."}</li>}
            {run?.trace.map((l) => <li key={l.text} className={l.ok ? "" : "bad"}>{l.text}</li>)}
          </ol>
          {run?.sent && (
            <table className="cbd-table">
              <thead><tr><th scope="col">Payout</th><th scope="col">Recorded</th><th scope="col">Now</th></tr></thead>
              <tbody>{DUE.map((c, i) => (
                <tr key={c} className={run.sent![i] !== st.recorded![i] ? "bad" : ""}><th scope="row">{money(c)}</th><td>{money(st.recorded![i])}</td><td>{money(run.sent![i])}</td></tr>
              ))}</tbody>
            </table>
          )}
          {run?.stop === "login" && <p className="pg-note">It stopped while being created. No line of the payout logic ran.</p>}
          {run?.stop === "transfer" && <p className="pg-note">It can be created now. The logic calls the bank, though, so the test needs something that answers.</p>}
          {run?.red && <p className="pg-note">The minimum fee was lost when the fee table moved. The test holds the old amounts, so you see it here.</p>}
        </section>
      </div>

      <div className="pg-actions">
        <PgButton primary disabled={st.shipped} onClick={() => dispatch({ type: "run" })}>Run the test</PgButton>
        {run?.red && <PgButton onClick={() => dispatch({ type: "repair" })}>Put the minimum fee back</PgButton>}
        <PgButton disabled={st.shipped || (st.passed.length === DEPS.length && st.bank === "recorder")} onClick={() => dispatch({ type: "passAll" })}>Pass in all five</PgButton>
        <PgButton disabled={!green || st.shipped} onClick={() => dispatch({ type: "ship" })}>Ship it</PgButton>
      </div>

      <dl className="pg-stats cbd-stats">
        <div className={st.blind > LINES.bank ? "bad" : ""}><dt>Edited, no test</dt><dd>{lines(st.blind)}</dd></div>
        <div><dt>Edited, test watching</dt><dd>{lines(st.watched)}</dd></div>
      </dl>

      {st.shipped && (
        <div className="pg-result" aria-live="polite">
          <p><b>{over
            ? `Shipped green, and wrong. The three payouts used to be ${amounts(false).map(money).join(", ")}. They are now ${amounts(st.slip).map(money).join(", ")}, which is ${money(over)} too much.`
            : `Shipped. The three payouts are still ${amounts(false).map(money).join(", ")}.`}</b></p>
          <p className="pg-takeaway">
            You edited {lines(st.blind)} with nothing watching and {lines(st.watched)} under a test.{" "}
            {over
              ? "The fee edit went in before the first test, so the test recorded its mistake as normal. Reset, break only the bank, and make the same edit afterwards."
              : st.caught
                ? "The same slip that would have shipped went red, because the test was there first."
                : st.passed.length ? "Keep the edits before the first test few, and do the rest after it." : "The other four never got in the way. Pass one in after the first test if you want the cleaner design."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "the dependency-breaking katas", href: "https://github.com/codecop/dependency-breaking-katas" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.cbd-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px 10px; border-top: 1px solid var(--line); padding-top: 8px; }
.cbd-row > span { display: grid; min-width: 0; }
.cbd-row small { font-size: .78rem; color: var(--ink-2); }
.cbd-row.bank { border-left: 3px solid var(--accent); padding-left: 8px; }
.cbd-trace { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-family: var(--f-code); font-size: .74rem; min-height: 9.5em; align-content: start; }
.cbd-trace li { border-left: 3px solid var(--good); padding: 2px 8px; overflow-wrap: anywhere; }
.cbd-trace li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.cbd-trace li.idle { border-left-color: var(--line); color: var(--ink-2); }
.cbd-table { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .76rem; margin: 0; }
.cbd-table th, .cbd-table td { text-align: right; padding: 3px 6px; border-bottom: 1px solid var(--line); }
.cbd-table tr.bad td:last-child { background: var(--pain-bg); color: var(--pain); font-weight: 700; }
.cbd-stats { grid-template-columns: 1fr 1fr; }
@media (max-width: 760px) { .cbd-stats { grid-template-columns: 1fr 1fr; } }
`;
