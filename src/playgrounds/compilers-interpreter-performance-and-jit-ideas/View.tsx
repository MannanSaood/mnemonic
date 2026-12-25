"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GOALS, SIZES, VERSIONS, init, step, type Outcome, type Size, type TextMix } from "./model";

type Guess = "wrong" | "bit" | "rest";
const num = (n: number) => n.toLocaleString("en-US");
const PARTS = [["dispatch", "fetch the instruction"], ["questions", "find out the kinds"], ["add", "add"], ["compile", "compile or go back"]] as const;

function why(o: Outcome): string {
  if (!o.right) return "Text amounts were read as 0. No error.";
  if (o.version === "general") return "Never wrong, never quick.";
  if (o.version === "compiled" && o.compiledAt === null) return "Never got hot enough to compile.";
  const back = o.failed === 0 ? "The guess always held." : `The guess failed ${num(o.failed)} ${o.failed === 1 ? "time" : "times"} and was corrected.`;
  return o.version === "compiled" ? `Compiled at payment ${num(o.compiledAt! + 1)}. ${back}` : back;
}

export default function InterpreterSpeedPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const ran = st.ran, most = ran ? Math.max(...VERSIONS.map((v) => ran[v.id].cost)) : 1;

  return (
    <PgFrame title="Guess, check, go back" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="An add has seen only numbers, so it now expects numbers and checks for them. One of 1,000 amounts comes as text. What does that do to this version?"
        options={[{ value: "wrong", label: "The total is wrong" }, { value: "bit", label: "One or two slow adds" }, { value: "rest", label: "It stays slow from there on" }]}
        value={guess} onChange={setGuess} revealed={st.goals.small} answer="bit"
        explain="The check fails before anything is changed. The general add handles this one and the next, sees numbers again, and the guess is back."
      />

      <div className="jitperf-controls">
        <div><span className="label">Payments</span>
          <PgChoice<string> label="Payments" value={`${st.size}`} onChange={(v) => dispatch({ type: "size", size: Number(v) as Size })} options={SIZES.map((n) => ({ value: `${n}`, label: num(n) }))} /></div>
        <div><span className="label">Amounts sent as text</span>
          <PgChoice<TextMix> label="Amounts sent as text" value={st.text} onChange={(text) => dispatch({ type: "text", text })} options={[{ value: "none", label: "none" }, { value: "one", label: "one" }, { value: "half", label: "every second" }]} /></div>
      </div>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run all four</PgButton></div>

      <div className="jitperf-rows" aria-live="polite">
        {VERSIONS.map((v) => {
          const o = ran?.[v.id];
          return (
            <div key={v.id} className={"jitperf-row" + (o ? (o.right ? "" : " bad") : "")}>
              <div className="jitperf-name"><b>{v.name}</b><small>{v.how}</small></div>
              <div className="jitperf-bar" aria-hidden="true">
                {o && PARTS.map(([k]) => o.parts[k] > 0 && <i key={k} className={k} style={{ width: `${(100 * o.parts[k]) / most}%` }} />)}
              </div>
              <p>{o ? <><b>{num(o.cost)}</b> units, total {o.right ? "right" : "wrong"}. {why(o)}</> : "Not run yet."}</p>
            </div>
          );
        })}
        <p className="jitperf-key">{PARTS.map(([k, t]) => <span key={k}><i className={k} />{t}</span>)}</p>
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="jitperf-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {ran && (st.goals.small || st.goals.wrong) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            For {num(st.size)} payments, asking every time cost {num(ran.general.cost)} units and guessing with a check cost {num(ran.guess.cost)}.
            {ran.blind.right ? "" : ` Without the check, the total was ${num((ran.general.total - ran.blind.total) / 100)} short and nobody was told.`} A guess may make a program slower. The check makes sure it can never make it wrong.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "PEP 659, Specializing adaptive interpreter", href: "https://peps.python.org/pep-0659/" },
        { title: "V8, Maglev", href: "https://v8.dev/blog/maglev" },
      ]} />

      <style>{`
        .jitperf-controls { display: flex; flex-wrap: wrap; gap: 10px 20px; }
        .jitperf-rows { display: grid; gap: 8px; }
        .jitperf-row { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--surface); padding: 7px 10px; display: grid; gap: 4px; }
        .jitperf-row.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .jitperf-name { display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: baseline; }
        .jitperf-name small { color: var(--ink-2); font-size: .82rem; }
        .jitperf-row p { margin: 0; font-size: .88rem; }
        .jitperf-bar { height: 14px; background: var(--bg); display: flex; }
        .jitperf-bar i { display: block; height: 100%; min-width: 1px; }
        .jitperf-rows .dispatch { background: var(--ink-2); }
        .jitperf-rows .questions { background: var(--pain); }
        .jitperf-rows .add { background: var(--good); }
        .jitperf-rows .compile { background: var(--accent); }
        .jitperf-key { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
        .jitperf-key span { display: inline-flex; align-items: center; gap: 5px; }
        .jitperf-key i { width: 10px; height: 10px; display: inline-block; }
        .jitperf-goals { list-style: none !important; padding-left: 0 !important; }
        .jitperf-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
