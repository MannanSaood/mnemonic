"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DRIVERS, FORMULAS, GOALS, canReduce, canShift, conflict, finished, init, step, type Formula } from "./model";

type Guess = "50" | "90" | "error";
const num = (n: number) => n.toLocaleString("en-US");
const KEYS = Object.keys(FORMULAS) as Formula[];

export default function ShiftReducePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const p = st.p, both = conflict(p), end = finished(p), val = end ? p.stack[0].val : null, right = FORMULAS[st.formula].right;

  return (
    <PgFrame title="Join now or read on?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton onClick={() => dispatch({ type: "again" })} disabled={!p.log.length}>Start over</PgButton>}>
      <PgPredict<Guess>
        question="A parser generator meets a point where it may join or read on, and by default it reads on. What does its parser make of 100 - 30 - 20?"
        options={[{ value: "50", label: "50" }, { value: "90", label: "90" }, { value: "error", label: "A syntax error" }]}
        value={guess} onChange={setGuess} revealed={st.goals.ninety} answer="90"
        explain="It leaves 100 - 30 on the stack and reads the rest. Then the last three entries are joined first, which is 30 - 20, and 100 - 10 is 90."
      />

      <PgChoice<Formula> label="Formula" value={st.formula} onChange={(formula) => dispatch({ type: "formula", formula })} options={KEYS.map((f) => ({ value: f, label: FORMULAS[f].text }))} />

      <div className={"lrparse-board" + (both ? " conflict" : "")}>
        <div>
          <span className="label">Stack</span>
          <div className="lrparse-row">{p.stack.length ? p.stack.map((t, i) => <span key={i} className={"lrparse-tok" + (canReduce(p) && i >= p.stack.length - 3 ? " top" : "")}>{t.text}{t.text.startsWith("(") && <small>= {num(t.val)}</small>}</span>) : <em>empty</em>}</div>
        </div>
        <div>
          <span className="label">Still to read</span>
          <div className="lrparse-row">{p.rest.length ? p.rest.map((t, i) => <span key={i} className="lrparse-tok wait">{t.text}</span>) : <em>the end</em>}</div>
        </div>
        <p aria-live="polite">
          {end ? `Finished: ${p.stack[0].text} is ${num(val!)}. ${val === right ? "That is right." : `It should be ${num(right)}.`}`
            : both ? `A conflict. You can join ${p.stack.slice(-3).map((t) => t.text).join(" ")} now, or read the ${p.rest[0].text} first.`
              : canReduce(p) ? "The input is over, so the only move is to join." : "Nothing is complete yet, so the only move is to read."}
        </p>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "move", move: "shift" })} disabled={end || !canShift(p)}>Shift: read a token</PgButton>
          <PgButton primary onClick={() => dispatch({ type: "move", move: "reduce" })} disabled={end || !canReduce(p)}>Reduce: join three</PgButton>
        </div>
        {p.log.length > 0 && <ol className="lrparse-log">{p.log.map((l, i) => <li key={i} className={l.choice ? "choice" : ""}>{l.text}{l.choice ? " (a choice)" : ""}</li>)}</ol>}
      </div>

      <div className="pg-card">
        <span className="label">Or let a rule decide each conflict</span>
        <div className="pg-actions">{DRIVERS.map((d) => <PgButton key={d.id} onClick={() => dispatch({ type: "drive", driver: d.id })}>{d.name}</PgButton>)}</div>
        <div className="lrparse-scroll">
          <table className="lrparse-table">
            <thead><tr><th>Driver</th>{KEYS.map((f) => <th key={f}>{FORMULAS[f].text}</th>)}</tr></thead>
            <tbody>{DRIVERS.map((d) => <tr key={d.id}><th>{d.name}</th>{KEYS.map((f) => { const v = st.seen[`${d.id} ${f}`]; return <td key={f} className={v === undefined ? "" : v === FORMULAS[f].right ? "ok" : "bad"}>{v === undefined ? "?" : `${num(v)}${v === FORMULAS[f].right ? " ✓" : " ✗"}`}</td>; })}</tr>)}</tbody>
          </table>
        </div>
      </div>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="lrparse-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {end && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            {FORMULAS[st.formula].text} became {p.stack[0].text}, which is {num(val!)}, with {p.log.filter((l) => l.choice).length} real choice among {p.log.length} moves. A conflict is a question the grammar left open. A fixed habit answers it by chance, and a ranking of the operators answers it on purpose.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "POSIX yacc, Conflicts", href: "https://pubs.opengroup.org/onlinepubs/9699919799/utilities/yacc.html" },
        { title: "LALRPOP book", href: "https://lalrpop.github.io/lalrpop/" },
      ]} />

      <style>{`
        .lrparse-board { border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--surface); padding: 10px 12px; display: grid; gap: 10px; }
        .lrparse-board.conflict { border-left-color: var(--pain); }
        .lrparse-board p { margin: 0; font-size: .94rem; min-height: 2.8em; }
        .lrparse-row { display: flex; flex-wrap: wrap; gap: 5px; min-height: 34px; align-items: center; }
        .lrparse-row em { font-style: normal; color: var(--ink-2); font-size: .88rem; }
        .lrparse-tok { font-family: var(--f-code); font-size: .88rem; border: 1px solid var(--line); background: var(--bg); padding: 4px 8px; }
        .lrparse-tok.top { border-color: var(--accent); }
        .lrparse-tok.wait { border-style: dashed; color: var(--ink-2); }
        .lrparse-tok small { color: var(--good); margin-left: 6px; }
        .lrparse-log { margin: 0; padding-left: 1.6em !important; font-family: var(--f-code); font-size: .78rem; color: var(--ink-2); }
        .lrparse-log li { margin: 0; }
        .lrparse-log .choice { color: var(--pain); }
        .lrparse-scroll { overflow-x: auto; }
        .lrparse-table { border-collapse: collapse; width: 100%; font-size: .82rem; margin: 8px 0 0; }
        .lrparse-table th, .lrparse-table td { border: 1px solid var(--line); padding: 5px 7px; text-align: left; font-family: var(--f-code); font-weight: 400; }
        .lrparse-table .ok { color: var(--good); }
        .lrparse-table .bad { color: var(--pain); background: var(--pain-bg); }
        .lrparse-goals { list-style: none !important; padding-left: 0 !important; }
        .lrparse-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
