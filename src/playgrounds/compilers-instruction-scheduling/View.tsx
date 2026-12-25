"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BLOCK, CYCLES, GOALS, RIGHT, init, step, type Cpu } from "./model";

type Guess = "fast" | "wrong" | "same";

export default function InstructionSchedulingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const ran = st.ran, span = Math.max(22, ran?.timing.total ?? 0);
  const held = st.held === null ? null : BLOCK[st.held - 1];

  return (
    <PgFrame title="Fill the gaps" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="Loads are slow. Suppose the compiler moves all three loads to the top, so that they start as early as possible. What happens?"
        options={[{ value: "fast", label: "Faster, same results" }, { value: "wrong", label: "Faster, one wrong result" }, { value: "same", label: "No change" }]}
        value={guess} onChange={setGuess} revealed={st.goals.wrong} answer="wrong"
        explain="One of the loads reads [total], and a store in the same block writes it. Above the store, the load gets the total of the customer before."
      />

      <div className="pg-card">
        <span className="label">{held ? `Now press the line that "${held.text}" should go in front of` : "Press an instruction to pick it up"}</span>
        <ol className="isched-list">
          {st.order.map((id) => {
            const i = BLOCK[id - 1], at = ran?.timing.start[id];
            return (
              <li key={id}>
                <button className={`isched-ins ${i.group}${st.held === id ? " held" : ""}`} aria-pressed={st.held === id} onClick={() => dispatch({ type: "press", id })}>
                  <code>{i.text}</code><small>{CYCLES[i.op]} {CYCLES[i.op] === 1 ? "cycle" : "cycles"}</small>
                </button>
                <span className="isched-lane" aria-label={at === undefined ? undefined : `starts in cycle ${at}`}>
                  {at !== undefined && <i className={i.group} style={{ left: `${(100 * at) / span}%`, width: `${(100 * CYCLES[i.op]) / span}%` }}>{at}</i>}
                </span>
              </li>
            );
          })}
        </ol>
        {held && <button className="isched-end" onClick={() => dispatch({ type: "end" })}>Put it at the end</button>}
        <p className="isched-key"><i className="main" /> total and fee <i className="points" /> points. The bar shows from which cycle the result is on its way.</p>
      </div>

      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the block</PgButton>
        <PgButton onClick={() => dispatch({ type: "preset", which: "source" })}>Source order</PgButton>
        <PgButton onClick={() => dispatch({ type: "preset", which: "loads" })}>Loads first</PgButton>
        <PgButton onClick={() => dispatch({ type: "preset", which: "compiler" })}>Compiler&apos;s order</PgButton>
      </div>
      <PgChoice<Cpu> label="CPU" value={st.cpu} onChange={(cpu) => dispatch({ type: "cpu", cpu })} options={[{ value: "in", label: "CPU runs in order" }, { value: "out", label: "CPU runs out of order" }]} />

      {ran && (
        <dl className="pg-stats">
          <div><dt>Cycles</dt><dd>{ran.timing.total}</dd></div>
          <div className={ran.got.total === RIGHT.total ? "" : "bad"}><dt>Total</dt><dd>{ran.got.total}{ran.got.total === RIGHT.total ? "" : `, not ${RIGHT.total}`}</dd></div>
          <div className={ran.got.fee === RIGHT.fee ? "" : "bad"}><dt>Fee</dt><dd>{ran.got.fee}{ran.got.fee === RIGHT.fee ? "" : `, not ${RIGHT.fee}`}</dd></div>
          <div className={ran.got.points === RIGHT.points ? "" : "bad"}><dt>Points</dt><dd>{ran.got.points}{ran.got.points === RIGHT.points ? "" : `, not ${RIGHT.points}`}</dd></div>
        </dl>
      )}
      <p className={"isched-why" + (ran && !ran.ok ? " bad" : "")} aria-live="polite">
        {!ran ? "Not run yet."
          : !ran.ok ? "An instruction ran before the one whose result it needs. The time does not matter any more."
            : ran.cpu === "out" ? `This CPU looks ahead and starts whatever is ready. It needs ${ran.timing.total} cycles for the order you gave it.`
              : ran.timing.total === 16 ? "All right in 16 cycles. Total and fee form one chain of 16, so no order can be faster."
                : `All right. The CPU stood still in ${ran.timing.waits} cycles, waiting for a result.`}
      </p>

      <div className="pg-req">
        <span className="label">Try these</span>
        <ul className="isched-goals">{GOALS.map((g) => <li key={g.id} className={st.goals[g.id] ? "done" : ""}>{st.goals[g.id] ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      {st.best !== null && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p className="pg-takeaway">
            Your best correct order takes {st.best} cycles on the simple CPU. The order as written takes 22, and the longest chain takes 16.
            {st.goals.wrong ? " One of your orders was wrong, because an instruction passed one that it depends on." : ""} An instruction can fill a gap if it needs nothing from what the CPU is waiting for.
          </p>
        </div>
      )}

      <PgSources links={[{ title: "LLVM Machine Code Analyzer, timeline view", href: "https://llvm.org/docs/CommandGuide/llvm-mca.html#timeline-view" }]} />

      <style>{`
        .isched-list { list-style: none !important; margin: 0; padding: 0 !important; display: grid; gap: 4px; }
        .isched-list li { margin: 0; display: grid; grid-template-columns: minmax(0, 15em) minmax(0, 1fr); gap: 8px; align-items: center; }
        .isched-ins { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 8px; width: 100%; min-height: 32px; padding: 3px 8px; border: 1px solid var(--line); border-left: 4px solid var(--accent); background: var(--surface); color: var(--ink); cursor: pointer; text-align: left; }
        .isched-ins.points { border-left-color: var(--good); }
        .isched-ins:hover, .isched-ins.held { border-color: var(--accent); }
        .isched-ins.held { background: var(--surface-2); outline: 2px solid var(--accent); }
        .isched-ins code { background: none; padding: 0; font-size: .8rem; }
        .isched-ins small { font-size: .7rem; color: var(--ink-2); }
        .isched-lane { position: relative; display: block; height: 20px; background: var(--bg); border-bottom: 1px solid var(--line); }
        .isched-lane i { position: absolute; top: 2px; bottom: 2px; font-style: normal; font-family: var(--f-code); font-size: .66rem; line-height: 16px; padding-left: 3px; border-left: 3px solid var(--accent); background: var(--surface-2); color: var(--ink); overflow: visible; }
        .isched-lane i.points { border-left-color: var(--good); background: var(--good-bg); }
        .isched-end { margin-top: 6px; min-height: 32px; width: 160px; border: 1px dashed var(--accent); background: var(--bg); color: var(--ink); font-family: var(--f-code); font-size: .78rem; cursor: pointer; }
        .isched-key { margin: 8px 0 0; font-size: .82rem; color: var(--ink-2); }
        .isched-key i { display: inline-block; width: 10px; height: 10px; background: var(--accent); margin: 0 3px 0 6px; }
        .isched-key i.points { background: var(--good); }
        .isched-why { margin: 0; font-size: .94rem; border-left: 3px solid var(--accent); padding: 4px 10px; }
        .isched-why.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .isched-goals { list-style: none !important; padding-left: 0 !important; }
        .isched-goals li.done { color: var(--good); }
        @media (max-width: 520px) { .isched-list li { grid-template-columns: 1fr; gap: 0; } .isched-lane { height: 16px; } .isched-lane i { line-height: 12px; } }
      `}</style>
    </PgFrame>
  );
}
