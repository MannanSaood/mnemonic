"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BUGS, CHANGES, CREDITS, PREDICT_ANSWER, REFACTORS, STYLE, STYLES, TODAY, init, isRefactor, money, predictRevealed, runAll, score, step, takeaway,
  type Action, type ChangeId, type State, type Style, type SuiteRun,
} from "./model";

function ChangeList({ ids, label, st, dispatch }: { ids: ChangeId[]; label: string; st: State; dispatch: (a: Action) => void }) {
  return (
    <div className="tsu-list" role="group" aria-label={label}>
      <span className="label">{label}</span>
      {ids.map((c) => {
        const on = st.active === c;
        return (
          <button key={c} className={"tsu-act" + (isRefactor(c) ? "" : " bug") + (on ? " on" : "")} aria-pressed={on} onClick={() => dispatch({ type: "apply", change: c })}>
            <span>{CHANGES[c].title}</span>
            <i aria-label={st.tried.includes(c) ? "tried" : "not tried"}>{st.tried.includes(c) ? "✓" : "○"}</i>
          </button>
        );
      })}
    </div>
  );
}

function Suite({ run, st, dispatch }: { run: SuiteRun; st: State; dispatch: (a: Action) => void }) {
  const info = STYLE[run.style];
  const on = st.tuning[run.style];
  let verdict = "";
  if (st.active) {
    if (isRefactor(st.active)) verdict = run.red ? "False alarm. Nobody lost a cent." : "Green, as it should be.";
    else verdict = run.red ? "Bug caught." : "Bug missed. What it looks at did not change.";
  }
  const good = st.active ? run.red !== isRefactor(st.active) : true;
  return (
    <section className={"pg-side tsu-suite" + (run.red ? " red" : "")} aria-label={`Suite: ${info.name}`}>
      <header>
        <h4>{info.name}</h4>
        <span className={"pg-status" + (run.red ? "" : " done")}>{run.red ? "red" : "green"}</span>
      </header>
      <p className="muted">{info.looks}</p>
      {run.checks.map((c) => (
        <div key={c.order} className={"tsu-check" + (c.red ? " red" : "")}>
          <b>{c.red ? "✗" : "✓"} order of {money(c.order)}</b>
          <span>want</span><code>{c.want}</code>
          {c.red && <><span>got</span><code>{c.got}</code></>}
        </div>
      ))}
      {verdict && <p className={"tsu-verdict " + (good ? "good" : "bad")}>{verdict}</p>}
      <button className="tsu-tune" role="switch" aria-checked={on} onClick={() => dispatch({ type: "tune", style: run.style })}>
        <i aria-hidden="true">{on ? "■" : "□"}</i>
        <span>{on ? info.tuned : info.loose}<small>{on ? `switch back: ${info.loose}` : `switch to: ${info.tuned}`}</small></span>
      </button>
    </section>
  );
}

export default function StylesOfUnitTestingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const runs = runAll(st.active, st.tuning);
  const k = score(st);
  const total = (r: Record<Style, number>) => STYLES.map((s) => `${STYLE[s].name.toLowerCase()} ${r[s]}`).join(", ");

  return (
    <PgFrame title="One function, three kinds of test" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The code under test</span>
        <p><code>pay(order)</code> uses the customer&apos;s store credit, soonest expiry first, and charges the card for the rest. Three suites run the same two orders and look at different things.</p>
        <ul className="tsu-credits" aria-label="Store credit in every test">
          {CREDITS.map((c) => <li key={c.id}><b>{c.id}</b> {money(c.cents)} <span className="muted">{c.expires < TODAY ? "expired" : `${c.expires - TODAY} days left`}</span></li>)}
        </ul>
      </div>

      <PgPredict<Style>
        question="You will make five changes that no customer can notice. Which suite goes red most often?"
        options={STYLES.map((s) => ({ value: s, label: STYLE[s].name }))}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={predictRevealed(st)}
        answer={PREDICT_ANSWER}
        explain={<>With the switches as they are now, the false alarms out of five are: {total(k.alarms)}. A list of calls describes how the work is done, and that is what a rewrite changes.</>}
      />

      <div className="tsu-changes">
        <ChangeList ids={REFACTORS} label="Harmless changes · should stay green" st={st} dispatch={dispatch} />
        <ChangeList ids={BUGS} label="Real bugs · should go red" st={st} dispatch={dispatch} />
      </div>

      <div className={"tsu-now" + (st.active ? (isRefactor(st.active) ? " ok" : " bug") : "")} aria-live="polite">
        {st.active
          ? <><p><b>{CHANGES[st.active].title}.</b> {CHANGES[st.active].what}</p><PgButton onClick={() => dispatch({ type: "revert" })}>Undo this change</PgButton></>
          : <p className="muted">Today&apos;s code. All three suites are green. Pick a change above.</p>}
      </div>

      <div className="tsu-suites">{runs.map((r) => <Suite key={r.style} run={r} st={st} dispatch={dispatch} />)}</div>

      <table className="tsu-score">
        <caption className="label">Your count so far</caption>
        <thead><tr><th scope="col">Suite</th><th scope="col">False alarms</th><th scope="col">Bugs missed</th></tr></thead>
        <tbody>
          {STYLES.map((s) => (
            <tr key={s}><th scope="row">{STYLE[s].name}</th>
              <td className={k.alarms[s] ? "bad" : ""}>{k.alarms[s]} of {k.refactors}</td>
              <td className={k.missed[s] ? "bad" : ""}>{k.missed[s]} of {k.bugs}</td></tr>
          ))}
        </tbody>
      </table>

      {st.tried.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your changes showed</span>
          {k.refactors > 0 && <p>False alarms after {k.refactors} harmless change{k.refactors === 1 ? "" : "s"}: {total(k.alarms)}.</p>}
          {k.bugs > 0 && <p>Of {k.bugs} bug{k.bugs === 1 ? "" : "s"}, {k.missedByAll} got past all three suites.</p>}
          <p className="pg-takeaway">{takeaway(st)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Martin Fowler: Mocks Aren't Stubs", href: "https://martinfowler.com/articles/mocksArentStubs.html" },
        { title: "Kent Beck's Test Desiderata", href: "https://testdesiderata.com/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsu-credits { list-style: none; margin: 0; padding: 0 !important; display: flex !important; flex-wrap: wrap; gap: 6px !important; }
.tsu-credits li { border: 1px solid var(--line); padding: 2px 8px; font-family: var(--f-code); font-size: .78rem; }
.tsu-credits .muted { font-size: .74rem; }
.tsu-changes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.tsu-list { display: grid; gap: 4px; align-content: start; }
.tsu-act { display: flex; justify-content: space-between; gap: 8px; text-align: left; border: 1px solid var(--line); border-left: 3px solid var(--accent); background: var(--surface); color: var(--ink); padding: 6px 8px; font-size: .88rem; min-height: 36px; align-items: center; }
.tsu-act.bug { border-left-color: var(--pain); }
.tsu-act i { font-style: normal; color: var(--ink-2); }
.tsu-act.on { background: var(--ink); color: var(--bg); }
.tsu-act.on i { color: var(--bg); }
.tsu-now { border: 1px solid var(--line); background: var(--surface); padding: 8px 12px; display: grid; gap: 6px; justify-items: start; min-height: 88px; align-content: center; }
.tsu-now p { margin: 0; }
.tsu-now.ok { border-color: var(--accent); }
.tsu-now.bug { border-color: var(--pain); }
.tsu-suites { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.tsu-suite { border-top: 3px solid var(--good); grid-template-rows: auto auto auto auto auto 1fr; }
.tsu-suite.red { border-top-color: var(--pain); }
.tsu-check { display: grid; grid-template-columns: 2.6em minmax(0, 1fr); gap: 2px 6px; background: var(--surface); border: 1px solid var(--line); padding: 5px 7px; font-size: .78rem; align-items: baseline; }
.tsu-check b { grid-column: 1 / -1; font-size: .84rem; }
.tsu-check span { color: var(--ink-2); }
.tsu-check code { font-size: .7rem; overflow-wrap: anywhere; }
.tsu-check.red { background: var(--pain-bg); border-color: var(--pain); }
.tsu-verdict { margin: 0; font-size: .88rem; }
.tsu-verdict.good { color: var(--good); }
.tsu-verdict.bad { color: var(--pain); }
.tsu-tune { align-self: end; display: flex; gap: 8px; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; font-size: .84rem; }
.tsu-tune[aria-checked="true"] { border-color: var(--accent); }
.tsu-tune i { font-style: normal; color: var(--accent); }
.tsu-tune small { display: block; color: var(--ink-2); font-size: .74rem; }
.tsu-score { width: 100%; border-collapse: collapse; font-size: .88rem; }
.tsu-score caption { text-align: left; padding-bottom: 4px; }
.tsu-score th, .tsu-score td { border: 1px solid var(--line); padding: 4px 8px; text-align: left; font-weight: 400; }
.tsu-score thead th { color: var(--ink-2); font-size: .78rem; }
.tsu-score td { font-family: var(--f-code); font-variant-numeric: tabular-nums; }
.tsu-score td.bad { color: var(--pain); font-weight: 600; }
@media (max-width: 760px) { .tsu-changes, .tsu-suites { grid-template-columns: 1fr; } }
`;
