"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AGAINST, ANSWER, DESIGNS, DESIGN_NAMES, LETTERS, LINES, PROMISES, RUN_STEPS,
  halfway, init, revealed, step, type Design, type Guess, type State,
} from "./model";

const CSS = `
.cpc-top { border: 2px solid var(--accent); background: var(--surface); padding: 8px 10px; display: flex; flex-wrap: wrap; gap: 4px 20px; font-family: var(--f-code); font-size: .84rem; }
.cpc-top b { font-variant-numeric: tabular-nums; }
.cpc-top .stuck { color: var(--pain); font-weight: 700; }
.cpc-ths { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.cpc-th { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.cpc-th.off { background: var(--surface-2); border-style: dashed; }
.cpc-th.owner { border: 2px solid var(--accent); padding: 7px; }
.cpc-name { font-family: var(--f-code); font-size: .72rem; letter-spacing: .06em; text-transform: uppercase; font-weight: 700; }
.cpc-op { margin: 0; padding: 0; list-style: none; font-family: var(--f-code); font-size: .7rem; display: grid; gap: 1px; }
.cpc-op li { padding: 1px 5px; border-left: 3px solid transparent; color: var(--ink-2); overflow-wrap: anywhere; }
.cpc-op li.next { border-left-color: var(--accent); background: var(--hl); color: var(--ink); font-weight: 600; }
.cpc-row { display: flex; flex-wrap: wrap; gap: 6px; }
.cpc-done { font-size: .84rem; }
.cpc-note { margin: 0; font-size: .95rem; border-left: 3px solid var(--accent); padding: 4px 8px; background: var(--surface); }
.cpc-note.fail { border-left-color: var(--pain); background: var(--pain-bg); }
.cpc-note.done { border-left-color: var(--good); }
.cpc-tab { width: 100%; border-collapse: collapse; font-size: .84rem; }
.cpc-tab th, .cpc-tab td { border: 1px solid var(--line); padding: 4px 6px; text-align: left; }
.cpc-tab thead th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.cpc-tab tbody th { font-weight: 600; }
.cpc-tab small { display: block; color: var(--ink-2); font-weight: 400; }
.cpc-tab td.bad { color: var(--pain); font-weight: 700; }
.cpc-tab td.good { color: var(--good); font-weight: 700; }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "no", label: "No, without a lock it always gets through" }, { value: "yes", label: "Yes, it can lose every time" },
];

function ThreadCard({ st, i, act }: { st: State; i: number; act: (type: "step" | "stop") => void }) {
  const { w } = st, t = w.t[i], who = LETTERS[i];
  return (
    <div className={"cpc-th" + (t.stopped ? " off" : "") + (w.owner === i ? " owner" : "")}>
      <span className="cpc-name">Thread {who}{t.stopped ? " · stopped" : w.owner === i ? " · has the lock" : ""}</span>
      <ol className="cpc-op" aria-label={`One operation of thread ${who}`}>
        {LINES[w.design].map((l, k) => <li key={k} className={k === t.pc ? "next" : ""} aria-current={k === t.pc ? "step" : undefined}>{l}</li>)}
      </ol>
      <span className="cpc-done">finished: <b>{t.done}</b></span>
      <div className="cpc-row">
        <PgButton onClick={() => act("step")} disabled={t.stopped}>Step {who}</PgButton>
        <PgButton onClick={() => act("stop")}>{t.stopped ? `Resume ${who}` : `Stop ${who}`}</PgButton>
      </div>
    </div>
  );
}

function Findings({ st }: { st: State }) {
  if (Object.keys(st.rows).length === 0) return null;
  return (
    <table className="cpc-tab">
      <thead><tr><th scope="col">Design</th><th scope="col">One stopped halfway: finished in {RUN_STEPS} steps of the others</th><th scope="col">Everything against A: finished in {AGAINST} steps of A</th></tr></thead>
      <tbody>
        {DESIGNS.map((d) => {
          const r = st.rows[d];
          return (
            <tr key={d}>
              <th scope="row">{DESIGN_NAMES[d]}<small>{PROMISES[d]}</small></th>
              <td className={r?.others === undefined ? "" : r.others ? "good" : "bad"}>{r?.others ?? "not tried"}</td>
              <td className={r?.a === undefined ? "" : r.a ? "good" : "bad"}>{r?.a ?? "not tried"}{r?.a === 0 && <small>B finished {r.b}</small>}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Result({ st }: { st: State }) {
  const { lock, cas, add } = st.rows;
  if (lock?.others === undefined || cas?.a === undefined) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        With a lock and one thread stopped, the others finished {lock.others} operations in {RUN_STEPS} steps.
        {cas.others !== undefined && <> With compare-and-swap they finished {cas.others}.</>}
        {" "}Then the scheduler worked against A. With compare-and-swap, A finished {cas.a} operations and B {cas.b}.
        {add?.a !== undefined && <> With one atomic add, A finished {add.a} in {AGAINST} steps.</>}
      </p>
      <p className="pg-takeaway">
        With a lock, one paused thread can stop everybody. Lock-free promises that somebody always finishes. Wait-free promises it to each thread that keeps running. These are promises about pauses and bad luck, and say nothing about speed.
      </p>
    </div>
  );
}

export default function ProgressConditions() {
  const { state: st, dispatch } = useModel(step, init);
  const { w } = st, stuck = w.owner !== null && w.t[w.owner].stopped, last = st.last;
  return (
    <PgFrame title="Stop one thread" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Four threads add the time of their request to one total, again and again.{" "}
        <b>Step A twice, stop it, and let the others run. Then try the same without a lock.</b>
      </p>
      <PgPredict<Guess>
        question="There is no lock, only compare-and-swap in a loop, and thread A is never paused. Can it still be kept from finishing for ever?"
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="Each time A has read the total, B changes it before A's swap. Every failure of A is a success of B, so the group moves on and A does not. In practice such bad luck rarely lasts long, but nothing rules it out."
      />
      <PgChoice<Design> label="How a thread adds to the total" value={w.design} options={DESIGNS.map((d) => ({ value: d, label: DESIGN_NAMES[d] }))} onChange={(design) => dispatch({ type: "design", design })} />
      <div className="cpc-top">
        <span>operations in the total: <b>{w.total}</b></span>
        {w.design === "lock" && <span className={stuck ? "stuck" : ""}>lock: {w.owner === null ? "free" : `${LETTERS[w.owner]} has it${stuck ? ", and is stopped" : ""}`}</span>}
      </div>
      <div className="cpc-ths">
        {LETTERS.map((_, i) => <ThreadCard key={i} st={st} i={i} act={(type) => dispatch({ type, i })} />)}
      </div>
      <p className={"cpc-note" + (last ? ` ${last.kind}` : "")} role="status">{last ? `${last.text}.` : "Nothing has run yet."}</p>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run" })}>{halfway(w) >= 0 ? `Run the others, ${RUN_STEPS} steps` : `Run ${RUN_STEPS} steps`}</PgButton>
        <PgButton onClick={() => dispatch({ type: "against" })}>Work against A</PgButton>
        <PgButton onClick={() => dispatch({ type: "again" })}>Start again</PgButton>
      </div>
      <Findings st={st} />
      <Result st={st} />
      <p className="pg-note">
        A model. Each line is one step, and a waiting thread uses its step to look at the lock again. One step here is no measure of time. An atomic add on a busy cache line can take longer than several ordinary steps.
      </p>
      <PgSources links={[
        { title: "The Deadlock Empire (you play the scheduler)", href: "https://deadlockempire.github.io/" },
        { title: "Non-blocking algorithm on Wikipedia", href: "https://en.wikipedia.org/wiki/Non-blocking_algorithm" },
      ]} />
    </PgFrame>
  );
}
