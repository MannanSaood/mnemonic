"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, day, init, over, shown, source, step, tally, type Code, type Guess, type State } from "./model";

const CSS = `
.pyfcf-code { margin: 0; font-size: .72rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); line-height: 1.5; }
.pyfcf-row { display: grid; gap: 4px; margin-top: 6px; }
.pyfcf-day { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.pyfcf-day li { display: grid; grid-template-columns: 3.4em minmax(0, 1fr); gap: 2px 8px; border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--surface); padding: 7px 9px; }
.pyfcf-day li.fail { border-left-color: var(--pain); }
.pyfcf-day li.todo { border-style: dashed; border-left: 1px dashed var(--line); opacity: .6; }
.pyfcf-day time { font-family: var(--f-code); font-size: .82rem; font-weight: 700; }
.pyfcf-day div { display: grid; gap: 2px; min-width: 0; }
.pyfcf-day strong { font-size: .88rem; overflow-wrap: anywhere; }
.pyfcf-day span { font-size: .82rem; color: var(--ink-2); overflow-wrap: anywhere; }
.pyfcf-day b { font-size: .86rem; font-weight: 600; overflow-wrap: anywhere; }
.pyfcf-day li.fail b { color: var(--pain); }
.pyfcf-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pyfcf-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pyfcf-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pyfcf-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "call", label: "14:30" },
  { value: "start", label: "08:00" },
  { value: "error", label: "None, it is an error" },
];
const people = (n: number) => `${n} ${n === 1 ? "receipt" : "receipts"}`;

function Takeaway({ st }: { st: State }) {
  if (!st.early || !st.late) return <p className="pg-note">Run the whole day once with each place for the defaults.</p>;
  return (
    <p className="pg-takeaway">
      With the defaults in the def line, {st.early.wrongTimes} of {st.early.payments} payments got the wrong time and {people(st.early.strangers)} went to another customer. With the defaults made in the body it was {st.late.wrongTimes} and {st.late.strangers}. The def line runs once and makes the function with its defaults. Only the body runs for each event.
    </p>
  );
}

export default function FirstClassFunctions() {
  const { state: st, dispatch } = useModel(step, init);
  const set = (code: Partial<Code>) => dispatch({ type: "code", code });
  const seen = shown(st);
  const all = day(st.code);
  const t = tally(seen);
  return (
    <PgFrame title="What runs when?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        This service starts at 08:00 and gets three events during the day. <b>Run the day, then change the code and run it again.</b>
      </p>

      <PgPredict<Guess>
        question="mark_paid has the default at=now(). The service started at 08:00, and a payment arrives at 14:30. Which time is booked?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer="start"
        explain="now() stands in the def line, and that line ran once, at 08:00. Each call gets the value that was made then." />

      <div className="pg-card">
        <span className="label">webhooks.py</span>
        <pre className="pyfcf-code">{source(st.code).join("\n")}</pre>
        <div className="pyfcf-row">
          <span className="label">Defaults of mark_paid are made</span>
          <PgChoice<Code["defaults"]> label="Where the defaults are made" value={st.code.defaults} onChange={(defaults) => set({ defaults })}
            options={[{ value: "def", label: "in the def line" }, { value: "body", label: "in the body" }]} />
        </div>
        <div className="pyfcf-row">
          <span className="label">In the table</span>
          <PgChoice<Code["entry"]> label="Table entry for payments" value={st.code.entry} onChange={(entry) => set({ entry })}
            options={[{ value: "name", label: "mark_paid" }, { value: "call", label: "mark_paid()" }]} />
        </div>
        <div className="pg-actions">
          <PgButton onClick={() => set({ refund: !st.code.refund })}>{st.code.refund ? "Remove the refund line" : "Add the refund line"}</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The day</span>
        <div className="pg-actions">
          <PgButton primary disabled={over(st)} onClick={() => dispatch({ type: "all" })}>Run the day</PgButton>
          <PgButton disabled={over(st)} onClick={() => dispatch({ type: "next" })}>{st.at === 0 ? "Start the service" : "Next event"}</PgButton>
        </div>
        <ol className="pyfcf-day" aria-live="polite">
          {all.map((m, i) => i < st.at
            ? <li key={m.time} className={m.ok ? "" : "fail"}><time>{m.time}</time><div><strong>{m.title}</strong>{m.ran.map((r) => <span key={r}>{r}</span>)}<b>{m.result}</b></div></li>
            : <li key={m.time} className="todo"><time>{m.time}</time><div><strong>{m.title}</strong></div></li>)}
        </ol>
        <dl className="pg-stats">
          <div><dt>Payments booked</dt><dd>{t.payments}</dd></div>
          <div className={t.wrongTimes ? "bad" : ""}><dt>With a wrong time</dt><dd>{t.wrongTimes}</dd></div>
          <div className={t.strangers ? "bad" : ""}><dt>Receipts to others</dt><dd>{t.strangers}</dd></div>
          <div><dt>Refunds booked</dt><dd>{t.refunds}</dd></div>
        </dl>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pyfcf-goals">{CHALLENGES.map((c) => <li key={c.id} className={c.met(st) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "Python Tutor", href: "https://pythontutor.com/" },
        { title: "the Python FAQ on shared default values", href: "https://docs.python.org/3/faq/programming.html#why-are-default-values-shared-between-objects" },
      ]} />
    </PgFrame>
  );
}
