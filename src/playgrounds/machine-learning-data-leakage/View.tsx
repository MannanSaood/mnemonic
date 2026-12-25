"use client";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COLUMNS, LATE, LEAVERS, TOP, init, step } from "./model";

export default function Leakage() {
  const { state: s, dispatch } = useModel(step, init);
  const last = s.tries[s.tries.length - 1], first = s.tries[0], late = s.used.filter((id) => LATE.includes(id)).length;
  const dirty = last && last.used.some((id) => LATE.includes(id));
  return (
    <PgFrame title="Who will cancel?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`A model learns from last year's customers. In the test, all of the ${TOP} customers it is most worried about really left. You launch it. How many of its ${TOP} will leave now?`}
        options={[{ value: "95", label: "about 95" }, { value: "60", label: "about 60" }, { value: "20", label: "about 20" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.tries.length > 0} answer="20"
        explain="Its best columns were written after the customers had left. For people who are still here those columns are empty, and the model takes that as a sign that all is well." />

      <div className="pg-req">
        <span className="label">Columns in the customer table · take out what you would not know on the day of the forecast</span>
        <ul className="mldl-cols">
          {COLUMNS.map((c) => { const on = s.used.includes(c.id); return (
            <li key={c.id} className={on ? "" : "out"}>
              <button className="pg-btn" aria-pressed={on} onClick={() => dispatch({ type: "toggle", id: c.id })}>{on ? "● " : "○ "}{c.label}</button>
              <span className="mldl-share" aria-label={`yes for ${Math.round(c.leaver * 100)}% of leavers and ${Math.round(c.stayer * 100)}% of the others`}>
                <i style={{ width: `${c.leaver * 100}%` }} className="l" /><i style={{ width: `${c.stayer * 100}%` }} /></span>
              {s.tries.length > 1 && <small className={LATE.includes(c.id) ? "late" : ""}>{c.when}</small>}
            </li>); })}
        </ul>
        <p className="pg-note"><span className="mldl-dot l" /> yes among those who left <span className="mldl-dot" /> yes among those who stayed. {s.tries.length < 2 && "After your second launch the list shows when each column is written."}</p>
        <div className="pg-actions"><button className="pg-btn primary" disabled={!s.used.length} onClick={() => dispatch({ type: "launch" })}>Train, test and launch</button></div>
      </div>

      {last && (
        <div className="pg-req">
          <span className="label">Of the {TOP} customers on the list, how many left? · {LEAVERS} of 1,000 leave, so guessing finds 10</span>
          <ul className="mldl-tries" aria-live="polite">
            {s.tries.map((t, i) => (
              <li key={i}><span>{t.used.length} columns</span>
                <span className="mldl-bar"><i style={{ width: `${t.test}%` }} /><b>{t.test}</b><small>in the test</small></span>
                <span className="mldl-bar live"><i style={{ width: `${t.live}%` }} /><b>{t.live}</b><small>after the launch</small></span></li>
            ))}
          </ul>
        </div>
      )}
      {last && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your list</span>
          <p>{s.tries.length > 1 ? `You went from ${first.test} in the test and ${first.live} live to ${last.test} in the test and ${last.live} live.` : `${last.test} in the test, ${last.live} live.`} {dirty ? `Your last launch still used ${late === 0 ? "columns" : "at least one column"} that nobody can fill in before a customer leaves.` : last.used.length >= 5 ? "The test is less impressive now, and it tells the truth." : "All columns left are honest. You may have taken out some that would help."}</p>
          <p className="pg-takeaway">For every column ask one question: would I have had this value on the day of the forecast? A score that looks too good is a reason to search.</p>
        </div>
      )}
      <PgSources links={[{ title: "scikit-learn on common pitfalls", href: "https://scikit-learn.org/stable/common_pitfalls.html" }]} />
    </PgFrame>
  );
}

const CSS = `
.mldl-cols, .mldl-tries { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 6px; }
.mldl-cols li { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 2px 12px; align-items: center; }
.mldl-cols .pg-btn { text-align: left; }
.mldl-cols li.out .pg-btn { text-decoration: line-through; opacity: .7; }
.mldl-cols li.out .mldl-share { opacity: .3; }
.mldl-share { display: grid; gap: 2px; background: var(--surface-2); }
.mldl-share i { height: 7px; background: var(--ink-2); }
.mldl-share i.l { background: var(--pain); }
.mldl-cols small { grid-column: 1 / -1; color: var(--ink-2); padding-left: 12px; }
.mldl-cols small.late { color: var(--pain); }
.mldl-dot { display: inline-block; width: 10px; height: 10px; background: var(--ink-2); }
.mldl-dot.l { background: var(--pain); }
.mldl-tries li { display: grid; grid-template-columns: 6em minmax(0, 1fr) minmax(0, 1fr); gap: 4px 12px; align-items: end; font-size: .86rem; }
.mldl-bar { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0 6px; align-items: baseline; }
.mldl-bar i { grid-column: 1 / -1; height: 8px; background: var(--ink-2); }
.mldl-bar.live i { background: var(--accent); }
.mldl-bar b { font-family: var(--f-code); }
.mldl-bar small { color: var(--ink-2); }
@media (max-width: 640px) { .mldl-tries li { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .mldl-tries li > span:first-child { grid-column: 1 / -1; } }
`;
