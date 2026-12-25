"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MAX, RUNS, init, isFair, kept, pct, step, summary, verdict, type Action, type Prediction, type State } from "./model";

export default function OneFairExamplePlayground() {
  const { state: st, dispatch } = useModel<State, Action>(step, init);
  const p = kept(st.oneIn), n = p.length, fair = isFair(st.oneIn), text = summary(st), top = Math.max(0.5, ...p);
  return (
    <PgFrame title="One fair example" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="An alert shows one example out of all errors of the last minute. Only one is kept in memory. Each new error replaces it on a coin flip. After 4 errors, which one is most likely in the alert?"
        options={[{ value: "first", label: "The first" }, { value: "equal", label: "All are equally likely" }, { value: "last", label: "The last" }]}
        value={st.prediction}
        onChange={(value) => { dispatch({ type: "predict", value }); }}
        revealed={st.shown}
        answer="last"
        explain="The last error needs to win one coin flip. The first has to survive three, so it is shown 4 times less often."
      />
      {!st.shown && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "show" })}>Show the chances</PgButton></div>}
      {st.shown && (
        <div className="pg-card">
          <span className="label">Make all bars equal</span>
          <ol className="algrnd-list">
            {st.oneIn.map((k, i) => (
              <li key={i}>
                <span className="algrnd-name">error {i + 1}</span>
                <span className="algrnd-set">
                  <button className="pg-btn" disabled={i === 0 || k <= 1} aria-label={`Error ${i + 1}: raise the chance`} onClick={() => dispatch({ type: "chance", i, by: -1 })}>−</button>
                  <b>1 in {k}</b>
                  <button className="pg-btn" disabled={i === 0 || k >= 9} aria-label={`Error ${i + 1}: lower the chance`} onClick={() => dispatch({ type: "chance", i, by: 1 })}>+</button>
                </span>
                <span className={"algrnd-bar" + (fair ? " fair" : "")} role="img" aria-label={`shown ${pct(p[i])} of the time`}>
                  <i style={{ width: `${(100 * p[i]) / top}%` }} />
                  <u style={{ left: `${100 / n / top}%` }} />
                  <em>{pct(p[i])}{st.runs ? ` · ${st.runs[i]} of ${RUNS.toLocaleString("en")}` : ""}</em>
                </span>
              </li>
            ))}
          </ol>
          <p className="pg-note">Left: the chance that this error replaces the one in memory when it arrives. Right: the chance that it is in the alert at the end. The line marks 1 in {n}.</p>
          <p className="algrnd-say" aria-live="polite">{verdict(st)}</p>
          <div className="pg-actions">
            <PgButton primary={fair} disabled={n >= MAX} onClick={() => dispatch({ type: "more" })}>One more error arrives</PgButton>
            <PgButton onClick={() => dispatch({ type: "run", seed: Math.floor(Math.random() * 2 ** 31) })}>Run 1,000 minutes</PgButton>
          </div>
        </div>
      )}
      {text && <div className="pg-result" aria-live="polite"><span className="label">Your rule</span><p className="pg-takeaway">{text}</p></div>}
      <PgSources links={[
        { title: "the biased shuffle visualizer by OmsinKrissada", href: "https://github.com/OmsinKrissada/biased-shuffle-algorithm-visualizer" },
        { title: "The Danger of Naïveté by Jeff Atwood", href: "https://blog.codinghorror.com/the-danger-of-naivete/" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.algrnd-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.algrnd-list li { display: grid; grid-template-columns: 4.4em auto minmax(0, 1fr); gap: 8px; align-items: center; }
.algrnd-name { font-family: var(--f-code); font-size: .76rem; }
.algrnd-set { display: inline-flex; align-items: center; gap: 4px; } .algrnd-set b { min-width: 3.6em; text-align: center; font-size: .88rem; } .algrnd-set button { padding: 2px 9px; }
.algrnd-bar { position: relative; height: 26px; border: 1px solid var(--line); background: var(--surface); overflow: hidden; }
.algrnd-bar i { position: absolute; inset: 0 auto 0 0; background: var(--accent); opacity: .4; transition: width .25s var(--ease); } .algrnd-bar.fair i { background: var(--good); }
.algrnd-bar u { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--ink); }
.algrnd-bar em { position: absolute; right: 6px; top: 3px; font-style: normal; font-family: var(--f-code); font-size: .72rem; }
.algrnd-say { margin: 0; font-weight: 600; }
@media (max-width: 480px) { .algrnd-list li { grid-template-columns: 1fr auto; } .algrnd-bar { grid-column: 1 / -1; } }
@media (prefers-reduced-motion: reduce) { .algrnd-bar i { transition: none; } }
`;
