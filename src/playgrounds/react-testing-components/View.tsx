"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHECK, FIND, GOALS, IDS, PREDICT_ANSWER, VERDICTS, VERSIONS, count, init, revealed, runTest, step, verdict, type Check, type Find, type Predict, type Version, type VersionId } from "./model";

/** The checkout itself, for trying it with the keyboard. */
function Checkout({ v }: { v: Version }) {
  const [paid, setPaid] = useState(false);
  const pay = () => setPaid(true);
  return (
    <div className="rts-shop">
      <label>Card holder<input placeholder="click here, then press Tab" /></label>
      {/* The div is the mistake that this lesson is about. It is here on purpose. */}
      {v.tag === "button" ? <button className="rts-pay" onClick={pay}>{v.label}</button> : <div className="rts-pay" onClick={pay}>{v.label}</div>}
      <p role="status">{paid && v.says ? "Paid. Thank you." : ""}</p>
    </div>
  );
}

const KINDS = { same: "unchanged", tidy: "refactoring", bug: "bug", wish: "wanted change" };

export default function TestingComponentsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const { find, check } = s;
  const alarms = count(find, check, "alarm"), misses = count(find, check, "miss"), look = count(find, check, "look");

  return (
    <PgFrame title="Build the test, then change the code" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A checkout with one button, and seven versions of it. Three are refactorings that no user can notice. Two are real bugs. One is a change that somebody asked for. The test run is a small simulation with the rules of the real queries.</p>
        <p className="pg-rule"><b>Choose how the test finds the button and what it checks. Then run it against all versions.</b></p>
      </div>

      <PgPredict<Predict>
        question="The button has become a div that reacts to clicks. A test finds it by its text, clicks it, and sees the message. What does the test say?"
        options={[{ value: "pass", label: "It passes" }, { value: "fail", label: "It fails" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>The text is there and a click works. People who use the keyboard or a screen reader cannot pay, and only a search by role notices.</>}
      />

      <div className="rts-set">
        <div><span className="label">Find the button</span><PgChoice<Find> label="Find the button" value={find} onChange={(value) => dispatch({ type: "find", value })} options={(Object.keys(FIND) as Find[]).map((f) => ({ value: f, label: FIND[f].label }))} /></div>
        <div><span className="label">Then check</span><PgChoice<Check> label="Then check" value={check} onChange={(value) => dispatch({ type: "check", value })} options={(Object.keys(CHECK) as Check[]).map((c) => ({ value: c, label: CHECK[c].label }))} /></div>
      </div>
      <pre className="rts-code">{`await user.click(${FIND[find].code});\n${CHECK[check].code};`}</pre>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run against all versions</PgButton></div>

      <ul className="rts-list">
        {IDS.map((id) => {
          const v = VERSIONS[id], o = runTest(find, check, v), ver = verdict(v.kind, o.pass);
          return (
            <li key={id} className={s.ran ? `v-${ver}` : ""}>
              <div><b>{v.name}</b> <span className="rts-kind">{KINDS[v.kind]}</span><p>{v.what}</p></div>
              <div className="rts-out">{s.ran ? <><b>{o.pass ? "passes" : "fails"}: {VERDICTS[ver]}</b><span>{o.why}</span></> : <span>not run</span>}</div>
            </li>
          );
        })}
      </ul>

      <div className="pg-sides">
        <div className="pg-side"><span className="label">Use it yourself, with the Tab key and Enter</span>
          <PgChoice<VersionId> label="Version to use" value={s.shown} onChange={(id) => dispatch({ type: "show", id })} options={(["original", "div", "silent"] as VersionId[]).map((id) => ({ value: id, label: VERSIONS[id].name }))} />
          <Checkout key={s.shown} v={VERSIONS[s.shown]} /></div>
        <div className="pg-side"><span className="label">What a screen reader is told</span>
          <p className="rts-tree">edit, Card holder<br />{VERSIONS[s.shown].tag === "button" ? "button, Pay" : "text, Pay"}</p>
          <p className="rts-small">{VERSIONS[s.shown].tag === "button" ? "Role and name are the two facts that the search by role uses." : "There is no role. A search for a button called Pay finds nothing, in the test and for the user."}</p></div>
      </div>

      <dl className="pg-stats">
        <div className={s.ran && alarms ? "bad" : ""}><dt>False alarms</dt><dd>{s.ran ? `${alarms} of 3` : "not run"}</dd></div>
        <div className={s.ran && misses ? "bad" : ""}><dt>Bugs missed</dt><dd>{s.ran ? `${misses} of 2` : "not run"}</dd></div>
        <div><dt>Tests to update</dt><dd>{s.ran ? look : "not run"}</dd></div>
        <div><dt>Runs</dt><dd>{s.runs}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p aria-live="polite">{s.ran ? `${FIND[find].label}, checking ${CHECK[check].label.toLowerCase()}: ${alarms} of 3 refactorings raised a false alarm, and ${misses} of 2 bugs got through.` : "The test has not run in this form."}</p>
        <p className="pg-takeaway">{!s.ran ? "Think first: which of the seven versions would you want to hear about?"
          : alarms === 0 && misses === 0 ? "The test uses what the user uses. It speaks when the user is affected. The new wording affects them too, so there you update the test."
            : check === "state" ? "The state inside can be right while the screen is wrong, and the other way round. Users only ever see the screen."
              : find === "class" ? "Class names are for the styles. Whoever changes the styles has to repair your test."
                : "Clicking works for the test and for the mouse. Nothing here asks whether it is a button."}</p>
      </div>

      <div className="rts-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "Guiding principles of Testing Library", href: "https://testing-library.com/docs/guiding-principles" },
        { title: "About queries, with their order of priority", href: "https://testing-library.com/docs/queries/about" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rts-set { display: grid; gap: 10px; }
.rts-set > div { display: grid; gap: 4px; justify-items: start; }
.rts-code { margin: 0; font-size: .8rem; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; }
.rts-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.rts-list li { display: grid; grid-template-columns: minmax(0, 1fr) 14em; gap: 4px 12px; border: 1px solid var(--line); border-left-width: 3px; background: var(--bg); padding: 7px 10px; }
.rts-list p { margin: 2px 0 0; font-size: .86rem; color: var(--ink-2); }
.rts-kind { font-size: .78rem; color: var(--ink-2); }
.rts-out { display: grid; align-content: center; font-size: .84rem; }
.rts-out span { color: var(--ink-2); font-size: .8rem; }
.rts-list li.v-right { border-left-color: var(--good); }
.rts-list li.v-alarm, .rts-list li.v-miss { border-left-color: var(--pain); }
.rts-list li.v-alarm .rts-out b, .rts-list li.v-miss .rts-out b { color: var(--pain); }
.rts-list li.v-look { border-left-color: var(--accent); }
.rts-shop { display: grid; gap: 8px; justify-items: start; margin-top: 8px; }
.rts-shop label { display: grid; gap: 3px; width: 100%; font-size: .88rem; color: var(--ink-2); }
.rts-shop input { width: 100%; min-width: 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; font: inherit; font-size: .95rem; }
.rts-pay { border: 1px solid var(--accent); background: var(--surface); color: var(--ink); padding: 5px 14px; font: inherit; font-size: .95rem; line-height: 1.4; cursor: pointer; }
.rts-shop p { margin: 0; min-height: 1.5em; font-size: .95rem; color: var(--good); }
.rts-tree { margin: 0; font-family: var(--f-code); font-size: .84rem; }
.rts-small { margin: 6px 0 0; font-size: .9rem; color: var(--ink-2); }
.rts-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.rts-todo li.done { color: var(--good); }
@media (max-width: 560px) { .rts-list li { grid-template-columns: minmax(0, 1fr); } }
`;
