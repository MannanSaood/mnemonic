"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PROBLEMS, REQUESTS, count, init, step, summary, type Action, type Prediction, type Problem, type State } from "./model";

export default function NameThatProblemPlayground() {
  const { state: st, dispatch } = useModel<State, Action>(step, init);
  const r = REQUESTS[st.at], solved = !!st.solved[r.id], text = summary(st);
  return (
    <PgFrame title="Name that problem" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A program finds the smallest chain of updates for a device. A new rule comes in: at most one restart on the way. What has to change?"
        options={[{ value: "new", label: "It needs another algorithm" }, { value: "same", label: "Only what counts as a place" }, { value: "none", label: "All chains must be tried" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={!!st.solved.reboot}
        answer="same"
        explain="A place is now a release together with the restarts used so far. On these places the old search gives the right answer."
      />
      <div className="pg-card">
        <span className="label">The backlog</span>
        <div className="aldm-tabs">{REQUESTS.map((q, i) => (
          <button key={q.id} className="pg-btn" aria-pressed={i === st.at} aria-label={`Request ${i + 1}${st.solved[q.id] ? ", named" : ""}`} onClick={() => dispatch({ type: "open", at: i })}>{i + 1}{st.solved[q.id] ? " ✓" : ""}</button>
        ))}</div>
        <p className="aldm-text">{r.text}</p>
        <dl className="aldm-model">
          <div><dt>Things</dt><dd>{r.things}</dd></div>
          <div><dt>Links</dt><dd>{r.links}</dd></div>
          <div><dt>Asked</dt><dd>{r.ask}</dd></div>
        </dl>
        <span className="label">Which known problem is it?</span>
        <div className="aldm-names">{(Object.keys(PROBLEMS) as Problem[]).map((p) => (
          <button key={p} className={`pg-btn${solved && p === r.answer ? " right" : ""}`} disabled={solved} onClick={() => dispatch({ type: "pick", problem: p })}>{PROBLEMS[p].name}</button>
        ))}</div>
        <div aria-live="polite">
          {st.wrong && <p className="aldm-say bad">{`"${PROBLEMS[st.wrong].name}" finds ${PROBLEMS[st.wrong].answers}. Here someone asks for ${r.ask}.`}</p>}
          {solved && (
            <div className="aldm-say good">
              <p>It is {PROBLEMS[r.answer].name}. {r.how}</p>
              <dl className="pg-stats aldm-stats"><div className="bad"><dt>Combinations to try</dt><dd>{count(r.tries)}</dd></div><div><dt>Steps of the known method</dt><dd>{r.steps > 1000 ? "about " : ""}{r.steps.toLocaleString("en")}</dd></div></dl>
              {st.at < REQUESTS.length - 1 && <PgButton primary onClick={() => dispatch({ type: "open", at: st.at + 1 })}>Next request</PgButton>}
            </div>
          )}
        </div>
      </div>
      {text && <div className="pg-result" aria-live="polite"><span className="label">Your backlog</span><p className="pg-takeaway">{text}</p></div>}
      <PgSources links={[
        { title: "The Algorithm Design Manual, the book's site with its catalog of problems", href: "https://www3.cs.stonybrook.edu/~skiena/algorist/book/" },
        { title: "Choosing an Algorithm on Wikibooks", href: "https://en.wikibooks.org/wiki/Software_Engineers_Handbook/Life_Cycle/Design/Choosing_an_Algorithm" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.aldm-tabs { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; } .aldm-tabs button { padding: 5px 0; } .aldm-tabs button[aria-pressed="true"] { border-color: var(--ink); background: var(--hl); }
.aldm-text { margin: 0; font-size: 1rem; }
.aldm-model { margin: 0; border: 1px solid var(--line); background: var(--surface); } .aldm-model > div { display: grid; grid-template-columns: 5em minmax(0, 1fr); padding: 6px 8px; } .aldm-model > div + div { border-top: 1px solid var(--line); }
.aldm-model dt { color: var(--ink-2); font-size: .85rem; } .aldm-model dd { margin: 0; font-size: .92rem; }
.aldm-names { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 5px; } .aldm-names button { padding: 7px 5px; font-size: .86rem; } .aldm-names .right { background: var(--good-bg); border-color: var(--good); opacity: 1; }
.aldm-say { border-left: 3px solid var(--line); padding: 6px 10px; margin: 0; font-size: .93rem; } .aldm-say p { margin: 0 0 8px; } .aldm-say.bad { border-color: var(--pain); background: var(--pain-bg); } .aldm-say.good { border-color: var(--good); }
.aldm-stats { grid-template-columns: 1fr 1fr; margin-bottom: 8px; }
`;
