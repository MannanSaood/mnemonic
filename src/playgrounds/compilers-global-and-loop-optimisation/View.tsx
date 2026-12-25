"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BATCHES, GOALS, LINES, WANT, init, step, verdict, type Place, type StepId } from "./model";

type Guess = "none" | "free" | "usual";
const num = (n: number) => n.toLocaleString("en-US");
const WORD = { right: "right", wrong: "wrong amounts", crash: "crash" };

export default function LoopOptimisationPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const ran = st.ran, v = ran?.map(verdict) ?? [];
  const inFront = LINES.filter((l) => l.id !== "pay" && st.moves[l.id] !== "loop");
  const why = !ran ? "Not run yet."
    : v[1] === "crash" ? "share divides by payers. The loop skips that when payers is 0. In front of the loop nothing skips it."
    : v[2] === "crash" ? `${ran[2].crash === "list[0] does not exist" ? "There is no first row to read" : "extra divides by the number of rows, which is 0"}. The loop would have ended at its first test. The step ran before that test.`
    : v[0] === "wrong" ? "amount is another value on every turn. Every row was paid the amount of the first one."
    : `All three batches are right. The first takes ${num(ran[0].work)} units of work instead of ${num(WANT[0].work)}.`;
  const bad = v.some((x) => x !== "right");

  return (
    <PgFrame title="What may leave the loop?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="The division for share gives the same result on every turn. A compiler works it out once, in front of the loop. Which batch does that break?"
        options={[{ value: "none", label: "None" }, { value: "usual", label: "4 payers" }, { value: "free", label: "Nobody pays" }]}
        value={guess} onChange={setGuess} revealed={st.goals.guard} answer="free"
        explain="With no payers the loop skips this division. In front of the loop it runs anyway, and divides by 0."
      />

      <div className="pg-card">
        <span className="label">In front of the loop, {st.afterTest ? "after its first test" : "before its first test"}</span>
        {inFront.length === 0 && <p className="cgl-none">Nothing yet</p>}
        {inFront.map((l) => <p key={l.id} className="cgl-front"><code>{l.id === "share" && st.moves.share === "if" ? "if payers > 0: " : ""}{l.text}</code></p>)}
        <span className="label">On every turn, for each row</span>
        <ul className="cgl-lines">
          {LINES.map((l) => {
            const id = l.id as StepId, at: Place = l.id === "pay" ? "loop" : st.moves[id];
            return (
              <li key={l.id} className={at !== "loop" ? "gone" : ""}>
                <code>{l.guard ? `${l.guard}: ` : ""}{l.text}</code>
                <span className="cgl-cost">work {l.cost}</span>
                {l.id !== "pay" && (
                  <PgChoice<Place> label={`Place of ${l.id}`} value={at} onChange={(to) => dispatch({ type: "move", id, to })}
                    options={[{ value: "loop", label: "in the loop" }, { value: "front", label: "in front" }, ...(l.guard ? [{ value: "if" as Place, label: "in front, with its if" }] : [])]} />
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run" })}>Run three batches</PgButton>
        <PgButton onClick={() => dispatch({ type: "test" })}>{st.afterTest ? "Put the front before the first test" : "Put the front after the first test"}</PgButton>
        <PgButton onClick={() => dispatch({ type: "compiler" })}>Let a careful compiler choose</PgButton>
      </div>

      <div className="cgl-batches">
        {BATCHES.map((b, k) => (
          <div key={b.id} className={"cgl-batch " + (v[k] ?? "")}>
            <span className="label">{b.name}</span>
            <b>{ran ? WORD[v[k]] : "not run"}</b>
            <span>{ran ? (ran[k].crash ?? `work ${num(ran[k].work)}`) : `work today ${num(WANT[k].work)}`}</span>
          </div>
        ))}
      </div>
      <p className={"cgl-why" + (bad ? " bad" : "")} aria-live="polite">{why}</p>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="cgl-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {(st.best !== null || st.crashes > 0) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            {st.crashes > 0 ? `${st.crashes} of your versions crashed a batch that used to work. ` : ""}
            {st.best !== null ? `Your best correct version does ${num(st.best)} units of work instead of ${num(WANT[0].work)}. ` : ""}
            A step may leave the loop if its value stays the same and if running it there can do no harm. Both have to hold.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Wikipedia, Loop-invariant code motion", href: "https://en.wikipedia.org/wiki/Loop-invariant_code_motion" },
        { title: "WPI CS 544, Loop-invariant computations and code motion", href: "https://web.cs.wpi.edu/~cs544/PLT10.2.1.html" },
      ]} />

      <style>{`
        .cgl-none { margin: 0; color: var(--ink-2); font-size: .9rem; }
        .cgl-front { margin: 0; padding: 3px 8px; border-left: 3px solid var(--accent); background: var(--surface-2); }
        .cgl-front code, .cgl-lines code { background: none; padding: 0; font-size: .82rem; overflow-wrap: anywhere; }
        .cgl-lines { list-style: none !important; margin: 0; padding: 0 !important; display: grid; gap: 6px; }
        .cgl-lines li { margin: 0; padding: 4px 8px; border-left: 3px solid var(--line); display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
        .cgl-lines li .pg-choice { flex-basis: 100%; }
        .cgl-lines li.gone > code { color: var(--ink-2); text-decoration: line-through; }
        .cgl-cost { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); margin-left: auto; }
        .cgl-batches { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); gap: 8px; }
        .cgl-batch { border: 1px solid var(--line); border-top: 3px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 2px; align-content: start; font-size: .88rem; }
        .cgl-batch.right { border-top-color: var(--good); }
        .cgl-batch.wrong, .cgl-batch.crash { border-top-color: var(--pain); background: var(--pain-bg); }
        .cgl-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
        .cgl-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .cgl-goals { list-style: none !important; padding-left: 0 !important; }
        .cgl-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
