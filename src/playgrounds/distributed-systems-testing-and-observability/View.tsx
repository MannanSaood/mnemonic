"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CODES, CODE_LABEL, FAULTS, FAULT_LABEL, PREDICT_ANSWER, RUNS,
  challengeDone, failures, init, step, type Code,
} from "./model";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default function SimulationPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const bad = failures(st.runs), open = st.runs.find((r) => r.seed === st.open);
  return (
    <PgFrame title="Find the order that charges twice" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A shop charges a card at a payment provider. If no answer comes within 300 ms, it sends the charge again. The rule to keep: each order is charged exactly once. The simulator plays one payment for each seed.</p>
      </div>

      <PgPredict
        question="On a perfect network, 100 of 100 runs are fine. Now one message in ten gets lost. In how many of 100 runs is the customer charged twice?"
        options={[{ value: "none", label: "None" }, { value: "few", label: "1 or 2" }, { value: "many", label: "10 or more" }]}
        value={st.predict}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer={PREDICT_ANSWER}
        explain={<>More than ten. When the answer gets lost, the card has been charged already, and the shop cannot know that. A test on a perfect network never sees this order.</>}
      />

      <div className="dsto-ctl">
        <div><span className="label">What the shop does after 300 ms</span><PgChoice<Code> label="What the shop does" value={st.code} options={CODES.map((c) => ({ value: c, label: CODE_LABEL[c] }))} onChange={(code) => dispatch({ type: "code", code })} /></div>
        <fieldset><legend className="label">What goes wrong, each about 1 time in 10</legend>
          {FAULTS.map((f) => <label key={f}><input type="checkbox" checked={st.faults.includes(f)} onChange={() => dispatch({ type: "fault", fault: f })} /> {FAULT_LABEL[f]}</label>)}
        </fieldset>
        <PgButton primary onClick={() => dispatch({ type: "run" })}>{st.runs.length ? `Run the next ${RUNS} seeds` : `Run ${RUNS} seeds`}</PgButton>
      </div>

      {st.runs.length > 0 && (
        <div className="dsto-box">
          <span className="label">Seeds {st.runs[0].seed} to {st.runs[st.runs.length - 1].seed}. Press one to play it.</span>
          <div className="dsto-grid" role="group" aria-label="Runs">
            {st.runs.map((r) => <button key={r.seed} className={(r.ok ? "" : "bad") + (r.seed === st.open ? " on" : "")} onClick={() => dispatch({ type: "open", seed: r.seed })} aria-label={`Seed ${r.seed}, ${r.ok ? "charged once" : `charged ${r.charges} times`}`}>{r.ok ? "·" : "✗"}</button>)}
          </div>
          <p className={bad.length ? "dsto-bad" : "dsto-ok"} aria-live="polite">{bad.length ? `${plural(bad.length, "run")} of ${RUNS} charged the card more than once.` : `All ${RUNS} runs charged the card once.${st.faults.length ? "" : " Nothing went wrong on the way, so they all tested the same case."}`}</p>
        </div>
      )}

      {open && (
        <div className="dsto-box" aria-live="polite">
          <span className="label">Seed {open.seed}, event by event</span>
          <ol className="dsto-ev">{open.events.map((e, i) => <li key={i} className={`${e.where} ${e.tone ?? ""}`}><span>{e.at} ms</span><b>{e.where}</b><p>{e.text}</p></li>)}</ol>
          <p>{open.ok ? "Charged once, marked as paid." : `The customer paid ${open.charges} times. Seed ${open.seed} will do this every time, so you can fix it and check.`}</p>
        </div>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="dsto-ch">{CHALLENGES.map((c) => <li key={c.id} className={challengeDone(st, c.id) ? "done" : ""}>{challengeDone(st, c.id) ? "✓ " : ""}{c.text}</li>)}</ol>
      </div>

      {st.total >= RUNS && st.runs.length > 0 && st.faults.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your search</span>
          <p>You played {plural(st.total, "payment")} in a moment. With {st.faults.map((f) => FAULT_LABEL[f].toLowerCase()).join(", ")} switched on, "{CODE_LABEL[st.code].toLowerCase()}" broke the rule in {bad.length} of the last {RUNS}.</p>
          <p className="pg-takeaway">Do not repeat the friendly case. Let the test decide what gets lost, late or cut off, check one rule after each run, and keep the seed of every failure. Clean runs do not prove that the code is right. They say that these orders are.</p>
        </div>
      )}
      <PgSources links={[
        { title: "FoundationDB on simulation testing", href: "https://apple.github.io/foundationdb/testing.html" },
        { title: "Jepsen", href: "https://jepsen.io/analyses" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.dsto-ctl { display: grid; gap: 10px; justify-items: start; }
.dsto-ctl > div { display: grid; gap: 4px; justify-items: start; }
.dsto-ctl fieldset { border: 1px solid var(--line); margin: 0; padding: 6px 10px; display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: .92rem; min-width: 0; }
.dsto-ctl label { display: inline-flex; gap: 6px; align-items: center; cursor: pointer; }
.dsto-box { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; min-width: 0; }
.dsto-box p { margin: 0; font-size: .93rem; }
.dsto-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(24px, 1fr)); gap: 3px; }
.dsto-grid button { height: 24px; padding: 0; border: 1px solid var(--line); background: var(--good-bg); color: var(--good); font-size: .8rem; line-height: 1; cursor: pointer; }
.dsto-grid button.bad { background: var(--pain-bg); color: var(--pain); border-color: var(--pain); font-weight: 700; }
.dsto-grid button.on { outline: 2px solid var(--accent); outline-offset: 1px; }
.dsto-bad { color: var(--pain); font-weight: 600; }
.dsto-ok { color: var(--good); font-weight: 600; }
.dsto-ev { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.dsto-ev li { display: grid; grid-template-columns: 4.6em 5.4em minmax(0, 1fr); gap: 8px; border-left: 3px solid var(--line); padding: 2px 0 2px 8px; font-size: .86rem; align-items: baseline; }
.dsto-ev span { font-family: var(--f-code); font-size: .74rem; color: var(--ink-2); }
.dsto-ev b { font-family: var(--f-code); font-size: .72rem; text-transform: uppercase; font-weight: 500; }
.dsto-ev .provider { border-left-color: var(--accent); }
.dsto-ev .fault p { font-style: italic; }
.dsto-ev .bad { border-left-color: var(--pain); background: var(--pain-bg); }
.dsto-ev .bad p { color: var(--pain); font-weight: 600; }
.dsto-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.dsto-ch li.done { color: var(--good); }
`;
