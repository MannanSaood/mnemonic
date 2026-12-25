"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, LINES, init, lineOf, step, summary, type Guess, type Settings, type State } from "./model";

const CSS = `
.pyop-lines { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); gap: 6px; }
.pyop-lines button { border: 1px solid var(--line); background: var(--surface); padding: 6px 9px; text-align: left; display: grid; gap: 1px; }
.pyop-lines button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.pyop-lines code { background: none; padding: 0; font-size: .8rem; }
.pyop-lines span { font-size: .78rem; color: var(--ink-2); }
.pyop-row { display: grid; gap: 4px; justify-items: start; }
.pyop-has { display: flex; flex-wrap: wrap; gap: 6px; }
.pyop-has button { border: 1px dashed var(--line); background: transparent; padding: 4px 9px; font-family: var(--f-code); font-size: .76rem; color: var(--ink-2); }
.pyop-has button[aria-pressed="true"] { border: 1px solid var(--accent); color: var(--ink); background: var(--surface); }
.pyop-talk { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.pyop-talk li { width: min(100%, 24rem); border: 1px solid var(--line); background: var(--surface); padding: 6px 9px; display: grid; gap: 2px; }
.pyop-talk li.right { justify-self: end; }
.pyop-talk li.result { border-left: 3px solid var(--good); }
.pyop-talk li.raises { border-left: 3px solid var(--pain); }
.pyop-talk li.declines { border-left: 3px solid var(--accent); }
.pyop-talk li.missing { border-style: dashed; }
.pyop-talk small { font-size: .72rem; color: var(--ink-2); }
.pyop-talk code { background: none; padding: 0; font-size: .82rem; font-weight: 600; overflow-wrap: anywhere; }
.pyop-talk span { font-size: .88rem; }
.pyop-out { margin: 0; font-size: .98rem; font-weight: 600; overflow-wrap: anywhere; color: var(--good); }
.pyop-out.fail { color: var(--pain); }
.pyop-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pyop-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pyop-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pyop-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "money", label: "119.00" },
  { value: "error", label: "a TypeError" },
  { value: "none", label: "None" },
];
const METHODS: { key: "vat" | "money" | "estimate"; label: string }[] = [
  { key: "vat", label: "Vat.__radd__" },
  { key: "money", label: "Money.__radd__ for 0" },
  { key: "estimate", label: "Estimate.__radd__" },
];

function Takeaway({ st }: { st: State }) {
  const s = summary(st);
  if (!s) return <p className="pg-note">Run net + Vat(19) with Vat.__radd__ switched on, once with each answer from Money.</p>;
  return (
    <p className="pg-takeaway">
      In {s.runs} runs Python asked {s.questions} {s.questions === 1 ? "question" : "questions"}. {s.ignored === 1 ? "Once" : `${s.ignored} times`} Vat had the answer and was not asked, because Money had raised an error. Return NotImplemented for a type you do not know. Python raises the TypeError by itself when nobody can answer.
    </p>
  );
}

export default function OperatorOverloading() {
  const { state: st, dispatch } = useModel(step, init);
  const set = (settings: Partial<Settings>) => dispatch({ type: "set", settings });
  const r = st.last;
  return (
    <PgFrame title="Who gets asked?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">net is Money with 100.00. <b>Run an addition, then change what the classes do and run it again.</b></p>

      <PgPredict<Guess>
        question="Money.__add__ raises a TypeError for types it does not know. Vat has a __radd__ that knows what to do with money. What does net + Vat(19) give?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer="error"
        explain="Money is asked first and raises. An exception ends the expression, so Vat is never asked." />

      <div className="pg-card">
        <span className="label">The addition</span>
        <div className="pyop-lines">
          {LINES.map((l) => (
            <button key={l.id} aria-pressed={st.line === l.id} onClick={() => dispatch({ type: "line", line: l.id })}><code>{l.code}</code><span>{l.note}</span></button>
          ))}
        </div>
        <div className="pyop-row">
          <span className="label">Money.__add__, for a type it does not know</span>
          <PgChoice<Settings["refuse"]> label="What Money does with an unknown type" value={st.settings.refuse} onChange={(refuse) => set({ refuse })}
            options={[{ value: "raise", label: "raise TypeError" }, { value: "decline", label: "return NotImplemented" }]} />
        </div>
        <div className="pyop-row">
          <span className="label">Methods that exist</span>
          <div className="pyop-has">
            {METHODS.map((m) => <button key={m.key} aria-pressed={st.settings[m.key]} onClick={() => set({ [m.key]: !st.settings[m.key] })}>{m.label}: {st.settings[m.key] ? "yes" : "no"}</button>)}
          </div>
        </div>
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run {lineOf(st.line).code}</PgButton></div>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">The conversation</span>
        {!r && <p className="pg-empty">Run the line to see whom Python asks.</p>}
        {r && <>
          <ol className="pyop-talk">
            {r.asks.map((a, i) => (
              <li key={i} className={`${a.side} ${a.answer}`}><small>{i + 1}. {a.side} operand</small><code>{a.call}</code><span>{a.says}</span></li>
            ))}
          </ol>
          <p className={"pyop-out" + (r.ok ? "" : " fail")}>{r.outcome}</p>
          {r.ignored && <p className="pg-note">Vat.__radd__ exists and could have answered.</p>}
        </>}
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pyop-goals">{CHALLENGES.map((c) => <li key={c.id} className={c.met(st) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway st={st} />
      </div>

      <PgSources links={[
        { title: "the discussion of subclass priority on python-ideas", href: "https://mail.python.org/archives/list/python-ideas@python.org/thread/5KWSJ2OMJHS2KUBEGDFHTVVA3SE2YYJA/" },
        { title: "the Python reference on reflected operators", href: "https://docs.python.org/3/reference/datamodel.html#object.__radd__" },
      ]} />
    </PgFrame>
  );
}
