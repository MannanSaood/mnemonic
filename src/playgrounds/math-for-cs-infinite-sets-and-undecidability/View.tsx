"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { SCRIPTS, SIZE, contrary, count, init, limited, result, step, verdict, type Rule } from "./model";

const RULES: { value: Rule; label: string; about: string }[] = [
  { value: "text", label: "Reject while (true)", about: "The rule reads the text and refuses a script that begins with while (true)." },
  { value: "loops", label: "Reject every while", about: "The rule allows only loops over a given list." },
  { value: "trial", label: "Try 1,000 steps", about: "The rule runs the script first and refuses it if it is not done after 1,000 steps." },
];
const WORD = { right: "right", missed: "missed", alarm: "false alarm", open: "nobody knows" } as const;
const SAYS = { accept: "it ends", reject: "it never ends", none: "no answer, the rule itself never ends" } as const;

export default function EndlessScriptsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { rule } = st, line = contrary(st.grid);
  return (
    <PgFrame title="Which script never ends?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Customers upload scripts. You want a rule that says for each one whether it will end. Which of these rules gets all seven right?"
        options={[...RULES.map(({ value, label }) => ({ value, label })), { value: "no" as const, label: "None of them" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="no"
        explain="Each rule is wrong somewhere. The last script is written so that it does the opposite of what your rule says about it, so no cleverer rule helps either."
      />

      <div className="pg-card">
        <PgChoice label="Your rule" value={rule ?? ""} options={RULES.map(({ value, label }) => ({ value, label }))} onChange={(v) => dispatch({ type: "rule", value: v as Rule })} />
        <p className="pg-note">{rule ? RULES.find((r) => r.value === rule)!.about : "Choose a rule. It checks all seven scripts."}</p>
        <ul className="mun-list">
          {SCRIPTS.map((s) => {
            const r = rule && !st.limit ? result(rule, s) : null;
            return (
              <li key={s.id} className={st.limit ? "" : r === "missed" || r === "alarm" ? "bad" : r === "right" ? "good" : ""}>
                <code>{s.source}</code>
                <span>{s.about}</span>
                {st.limit ? <b>{limited(s) === "done" ? "runs to its end" : "stopped after a million steps"}</b>
                  : rule && r && <b>Rule says: {SAYS[verdict(rule, s)]}. {WORD[r]}</b>}
              </li>
            );
          })}
        </ul>
        <div className="pg-actions"><PgButton primary={st.limit} disabled={!rule} onClick={() => dispatch({ type: "limit" })}>{st.limit ? "Back to the rule" : "No rule: run all, stop after a million steps"}</PgButton></div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Result</span>
        {st.limit ? <>
          <p>All seven run. Three are stopped, and each worker is free again.</p>
          <p className="pg-takeaway">The limit does not know which script would have ended. The counting script would have, and it is stopped as well. That is a rule you can keep: nobody gets more than a million steps.</p>
        </> : rule ? <>
          <p>{count(rule, "right")} right, {count(rule, "missed")} missed, {count(rule, "alarm")} false alarms, and one that nobody can judge.</p>
          <p className="pg-takeaway">{rule === "loops" ? "No endless script gets through. The price is that scripts are refused that would have ended." : rule === "text" ? "Endless loops can be written in many ways, and the text shows only some of them." : "A trial shows that a script ends. It can never show that a script will not end."}</p>
        </> : <p>Choose a rule above.</p>}
      </div>

      <div className="pg-card">
        <span className="label">Why no list of programs is complete</span>
        <p>Each row is a program, each column an input. Tap a cell to change whether the program ends (●) or not (○). The last row does the opposite of the diagonal.</p>
        <table className="mun-grid">
          <thead><tr><th /><>{Array.from({ length: SIZE }, (_, i) => <th key={i}>{i + 1}</th>)}</><th /></tr></thead>
          <tbody>
            {st.grid.map((row, p) => <tr key={p}><th scope="row">P{p + 1}</th>{row.map((x, i) => (
              <td key={i} className={p === i ? "diag" : ""}><button type="button" aria-label={`Program ${p + 1} on input ${i + 1}: ${x ? "ends" : "never ends"}`} onClick={() => dispatch({ type: "flip", p, i })}>{x ? "●" : "○"}</button></td>
            ))}<td><button type="button" className="put" onClick={() => dispatch({ type: "copy", p })}>put new here</button></td></tr>)}
            <tr className="new"><th scope="row">new</th>{line.map((x, i) => <td key={i}>{x ? "●" : "○"}</td>)}<td /></tr>
          </tbody>
        </table>
        <p className="pg-note">The new row differs from P1 at input 1, from P2 at input 2, and so on. If you put it into the list, the diagonal changes, and the new row with it.</p>
      </div>

      <PgSources links={[
        { title: "Computerphile, Turing & The Halting Problem", href: "https://www.youtube.com/watch?v=macM_MtS_w4" },
        { title: "MIT 6.042J, Mathematics for Computer Science", href: "https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-fall-2010/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.mun-list { list-style: none; margin: 8px 0; padding: 0; display: grid; gap: 6px; }
.mun-list li { margin: 0; border: 1px solid var(--line); border-left: 4px solid var(--line); padding: 6px 10px; display: grid; gap: 2px; font-size: .84rem; }
.mun-list code { font-size: .76rem; overflow-wrap: anywhere; white-space: normal; }
.mun-list span { color: var(--ink-2); }
.mun-list .bad { border-left-color: var(--pain); background: var(--pain-bg); }
.mun-list .good { border-left-color: var(--good); }
.mun-grid { border-collapse: collapse; margin: 8px 0; font-family: var(--f-code); font-size: .8rem; }
.mun-grid th { padding: 4px 6px; font-weight: 400; color: var(--ink-2); }
.mun-grid td { text-align: center; padding: 0; }
.mun-grid td button { width: 34px; height: 30px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; font: inherit; }
.mun-grid .diag button { background: var(--accent); color: var(--accent-ink); }
.mun-grid td .put { width: 104px; font-size: .68rem; margin-left: 6px; }
.mun-grid .new td { border-top: 2px solid var(--accent); height: 32px; font-weight: 600; }
@media (max-width: 480px) { .mun-grid th { padding: 4px 3px; } .mun-grid td button { width: 26px; } .mun-grid td .put { width: 58px; margin-left: 4px; font-size: .62rem; line-height: 1.1; padding: 0; } }
`;
