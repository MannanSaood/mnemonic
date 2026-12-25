"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BUGS, COLLECTED, PAYOUTS, SLOTS, STEPS, init, money, step, type Bug } from "./model";

const n = (k: number, one: string) => `${k} ${k === 1 ? one : one + "s"}`;
type Guess = "first" | "any" | "last";

export default function AssertionsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const r = st.last;
  const acc = st.account;
  const blind = !!r && r.accounted.every((a) => a === COLLECTED);
  const active = r && !r.stripped ? r.asserted.length : 0;

  return (
    <PgFrame title="How far from the bug?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="A payout job has four steps, and one has a bug. The only assertion sits after step 4, just before the money is sent. It fails. What do you know?"
        options={[{ value: "first", label: "Step 1 is wrong" }, { value: "any", label: "One of the four is wrong" }, { value: "last", label: "Step 4 is wrong" }]}
        value={guess}
        onChange={setGuess}
        revealed={st.runs.some((x) => x.stopped !== null)}
        answer="any"
        explain="A failing assertion says that the rule was broken at some point since it was last checked. The closer the previous check, the fewer steps are left to look at."
      />

      <p className="pg-rule"><b>Pick a bug, place assertions between the steps and run the job.</b> Each one checks the same rule: payouts, fees and money on hold add up to the {money(COLLECTED)} that was collected.</p>

      <PgChoice<Bug> label="Bug" value={st.bug} onChange={(bug) => dispatch({ type: "bug", bug })}
        options={(Object.keys(BUGS) as Bug[]).map((b) => ({ value: b, label: `Bug ${b}` }))} />

      <ol className="as-line">
        {SLOTS.map((k) => {
          const on = st.asserts.includes(k);
          const reached = !!r && (r.stopped === null || k <= r.stopped);
          const failed = r?.stopped === k;
          const passed = on && reached && !failed && !!r && !r.stripped;
          return (
            <li key={k}>
              <div className={"as-step" + (r ? (r.suspects.includes(k) ? " suspect" : reached ? " cleared" : " idle") : "")}>
                <span><b>{k}. {STEPS[k - 1]}</b>{r && <small>{!reached ? "did not run" : r.suspects.includes(k) ? "suspect" : "cleared"}</small>}</span>
                <span className="as-sum">{reached && (r!.asserted.includes(k) && !r!.stripped ? money(r!.accounted[k - 1]) : "not checked")}</span>
              </div>
              <button className={"as-slot" + (on ? " on" : "") + (failed ? " fail" : "") + (on && st.stripped ? " off" : "")} aria-pressed={on} onClick={() => dispatch({ type: "assert", slot: k })}>
                {on ? (st.stripped ? "assertion, removed from this build" : failed ? "assertion failed" : passed ? "assertion passed" : "assertion") : "+ add an assertion here"}
              </button>
            </li>
          );
        })}
        <li><div className={"as-step send" + (r && !r.stopped && r.sentWrong ? " bad" : r?.stopped ? " idle" : "")}>
          <span><b>Send the money</b>{r?.stopped && <small>did not run</small>}</span>
          <span className="as-sum">{r && !r.stopped ? `${money(r.sentWrong)} wrong` : ""}</span>
        </div></li>
      </ol>

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the job</PgButton>
        <button className="pg-btn" aria-pressed={st.stripped} onClick={() => dispatch({ type: "strip" })}>{st.stripped ? "Put assertions back in the build" : "Build without assertions"}</button>
      </div>

      <div aria-live="polite">
        {!r && <p className="pg-empty">The job has not run with this setup yet.</p>}
        {r && (
          <p className={"as-msg" + (r.stopped ? "" : " bad")}>
            {r.stopped
              ? <><b>Stopped after step {r.stopped}, before any money moved.</b> {money(r.accounted[r.stopped - 1])} is accounted for and {money(COLLECTED)} was collected.</>
              : <><b>The job finished, and sellers got {money(r.sentWrong)} too much or too little.</b> Finance finds out when somebody compares the numbers.</>}
            {" "}It was in step {BUGS[r.bug].step}. {BUGS[r.bug].what}
            {blind && active > 0 ? " Every cent is still accounted for, so this rule cannot see it. An assertion checks only what it states." : ""}
          </p>
        )}
      </div>

      <dl className="pg-stats as-stats">
        <div><dt>Assertions running</dt><dd>{st.stripped ? 0 : st.asserts.length}</dd></div>
        <div className={r && !r.stopped ? "bad" : ""}><dt>Noticed</dt><dd>{r ? (r.stopped ? `after step ${r.stopped}` : "much later") : "–"}</dd></div>
        <div className={r && r.suspects.length > 1 ? "bad" : ""}><dt>Steps to search</dt><dd>{r ? r.suspects.length : "–"}</dd></div>
        <div className={r?.sentWrong ? "bad" : ""}><dt>Wrong money sent</dt><dd>{r ? money(r.sentWrong) : "–"}</dd></div>
      </dl>

      <div className="pg-req">
        <span className="label">Now a seller mistypes an account number</span>
        <p>The job has no bug this time. One of the {PAYOUTS} payouts has a bad account number. What should the code do with it?</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "account", answer: "assert" })}>Assert that it is valid</PgButton>
          <PgButton onClick={() => dispatch({ type: "account", answer: "handle" })}>Check it and hold that payout</PgButton>
        </div>
        <p aria-live="polite" className={acc ? "as-msg" + (acc.answer === "assert" ? " bad" : "") : "pg-empty"}>
          {!acc ? "Choose one to see what happens to the other sellers."
            : acc.answer === "handle" ? <><b>{acc.paid} of {PAYOUTS} paid, {acc.waiting} on hold.</b> The seller is asked to correct the number. This works in every build.</>
            : acc.bad ? <><b>The check is not in this build.</b> {n(acc.bad, "payout")} went to the bad account number.</>
            : <><b>0 of {PAYOUTS} paid.</b> One seller&apos;s typing mistake stopped the job for everybody, and the report calls it a bug in your code.</>}
        </p>
      </div>

      {r && (
        <div className="pg-result">
          <p className="pg-takeaway">
            With {n(active, "assertion")} running, bug {r.bug} {r.stopped ? `was stopped after step ${r.stopped}` : "reached the sellers"} and left {n(r.suspects.length, "step")} to search.
            {r.stopped && r.suspects.length > 1 ? " Add one right after an earlier step and run it again." : ""}
            {" "}Assert what your own code promises, close to the code that promises it. Handle what other people send you.
          </p>
        </div>
      )}

      <PgSources links={[{ title: "John Regehr, Use of Assertions", href: "https://blog.regehr.org/archives/1091" }]} />
    </PgFrame>
  );
}

const CSS = `
.as-line { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.as-line li { display: grid; gap: 4px; }
.as-step { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; border: 1px solid var(--line); background: var(--surface); padding: 6px 10px; font-size: .92rem; }
.as-step small { margin-left: 8px; font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; color: var(--ink-2); }
.as-step.suspect { border-color: var(--pain); background: var(--pain-bg); }
.as-step.cleared { border-color: var(--good); }
.as-step.idle { opacity: .55; }
.as-step.send { border-width: 2px; }
.as-step.send.bad { border-color: var(--pain); background: var(--pain-bg); }
.as-sum { font-family: var(--f-code); font-size: .74rem; white-space: nowrap; }
.as-slot { margin-left: 18px; justify-self: start; border: 1px dashed var(--line); background: transparent; color: var(--ink-2); padding: 3px 10px; font-size: .78rem; font-family: var(--f-code); }
.as-slot.on { border: 1px solid var(--accent); color: var(--ink); background: var(--bg); }
.as-slot.fail { border-color: var(--pain); background: var(--pain-bg); font-weight: 700; }
.as-slot.off { text-decoration: line-through; color: var(--ink-2); border-style: dashed; }
.as-msg { margin: 0; border-left: 3px solid var(--good); background: var(--good-bg); padding: 6px 10px; font-size: .95rem; }
.as-msg.bad { border-left-color: var(--pain); background: var(--pain-bg); }
@media (max-width: 760px) { .as-stats { grid-template-columns: 1fr 1fr; } }
`;
