"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ADD_ORDS, ANSWER, CHALLENGES, JOBS, LOAD_ORDS, STORE_ORDS, byTheRules, init, instructions, knobs, onX86, program, step,
  type Guess, type Job, type Ord, type Pick, type Verdict,
} from "./model";

const CSS = `
.rmo-ths { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 8px; }
.rmo-th { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.rmo-code { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-family: var(--f-code); font-size: .72rem; }
.rmo-code li { border: 1px solid var(--line); padding: 4px 6px; overflow-wrap: anywhere; }
.rmo-code li b { color: var(--accent); }
.rmo-knobs { display: grid; gap: 4px; }
.rmo-out { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .88rem; }
.rmo-out li { border: 1px solid var(--line); border-left: 3px solid var(--good); padding: 5px 8px; background: var(--surface); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; }
.rmo-out li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.rmo-out small { font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.rmo-trace { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-family: var(--f-code); font-size: .72rem; }
.rmo-trace li { border: 1px solid var(--line); padding: 4px 6px; width: 86%; box-sizing: border-box; background: var(--surface); overflow-wrap: anywhere; }
.rmo-trace li.t1 { justify-self: end; border-style: dashed; }
.rmo-trace li.stale { border: 2px solid var(--pain); background: var(--pain-bg); }
.rmo-fresh li { animation: pg-hop .3s var(--ease) both; }
.rmo-note { margin: 0; border-left: 3px solid var(--good); padding: 4px 8px; font-size: .92rem; }
.rmo-note.wrong { border-left-color: var(--pain); background: var(--pain-bg); }
.rmo-note.more { border-left-color: var(--accent); }
.rmo-scroll { overflow-x: auto; }
.rmo-tab { width: 100%; border-collapse: collapse; font-size: .8rem; }
.rmo-tab th, .rmo-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; }
.rmo-tab th { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.rmo-tab td.bad { color: var(--pain); font-weight: 700; }
.rmo-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rmo-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rmo-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rmo-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .rmo-fresh li { animation: none; } }
`;

const JOB_NAME: Record<Job, string> = { hand: "hand over a payout", count: "count payouts", both: "only one may pay" };
const TASK: Record<Job, string> = {
  hand: "One slot is used again and again. It still holds 100 cents from the last payout. The producer writes 250 and then says ready. The worker must never pay 100.",
  count: "Two workers each paid somebody and add 1. Someone reads the total when both have finished. It must be 2.",
  both: "Two workers found the same payout. Each says that it is busy, and then looks at the other. They must never both pay.",
};
const KNOB: Record<keyof Pick, { name: string; ords: Ord[] }> = { store: { name: "The store", ords: STORE_ORDS }, load: { name: "The load", ords: LOAD_ORDS }, add: { name: "The fetch_add", ords: ADD_ORDS } };
const VERDICT: Record<Verdict, string> = {
  wrong: "Not enough. The rules allow a wrong result.",
  right: "Right, and nothing weaker would do.",
  more: "Right, and more than this job needs.",
};
const REASON: Record<Job, Record<Verdict, string>> = {
  hand: {
    wrong: "The flag itself is correct. But nothing ties the 250 to it, so the worker may still read the older amount.",
    right: "Release packs up what was written before the flag, and Acquire unpacks it.",
    more: "Release and Acquire already tie the amount to the flag.",
  },
  count: { wrong: "", right: "fetch_add always works on the latest value, whatever the ordering. No other data hangs on this counter.", more: "No other data hangs on this counter, so there is nothing to order." },
  both: {
    wrong: "Release covers what came before a store, and Acquire what comes after a load. Here a store comes first and a load of something else follows. Neither keeps those two apart.",
    right: "All SeqCst operations have one order that everybody agrees on. One of the two stores is first in it, and the other worker sees that one.",
    more: "",
  },
};
const text = (job: Job, p: Pick): string[][] => program(job, p).threads.map((ops) => ops.flatMap((o) =>
  o.k === "store" ? [`${o.loc}.store(${o.loc === "cents" ? o.val : "true"}, ${o.ord});`]
    : o.k === "add" ? [`${o.loc}.fetch_add(1, ${o.ord});`]
      : o.k === "need" ? [] : o.loc === "cents" ? [`pay(${o.loc}.load(${o.ord}));`] : job === "hand" ? [`if !${o.loc}.load(${o.ord}) { return; }`] : [`if !${o.loc}.load(${o.ord}) { pay(); }`]));

export default function MemoryOrdering() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const { job } = st;
  const pick = st.picks[job];
  const rules = useMemo(() => byTheRules(job, pick), [job, pick]);
  const x86 = useMemo(() => new Set(onX86(job, pick).map((o) => o.key)), [job, pick]);
  const bad = rules.find((o) => o.bad);
  const row = st.rows.find((r) => r.job === job && knobs(job).every((k) => r.pick[k] === pick[k]));
  const names = program(job, pick).names;
  const ins = instructions(job, pick);
  const wrong = st.rows.filter((r) => r.verdict === "wrong");
  const hidden = wrong.filter((r) => !r.x86Bad);
  const right = st.rows.filter((r) => r.verdict === "right");
  return (
    <PgFrame title="Which Ordering does this line need?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A payout service has three jobs for atomics. Set the orderings, and let the model try every way the two threads can run.{" "}
        <b>Find the weakest setting for each job that is never wrong.</b>
      </p>

      <PgPredict<Guess>
        question="The producer writes the amount and then runs ready.store(true, Release). The worker checks ready.load(Relaxed), sees true, and reads the amount. Can it read the old amount?"
        options={[{ value: "no", label: "No, Release takes care of it" }, { value: "yes", label: "Yes" }, { value: "both", label: "Only if the store is Relaxed too" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="The flag is correct, and the amount may be old. Release only packs the amount in with the flag. A Relaxed load takes the flag and leaves the package closed."
      />

      <PgChoice<Job> label="Job" value={job} options={JOBS.map((j) => ({ value: j, label: JOB_NAME[j] }))} onChange={(j) => dispatch({ type: "job", job: j })} />
      <p className="rmo-note more">{TASK[job]}</p>

      <div className="rmo-ths">
        {text(job, pick).map((lines, t) => (
          <div key={t} className="rmo-th">
            <span className="label">{names[t]}</span>
            <ol className="rmo-code">{lines.map((l, i) => <li key={i}>{l}</li>)}</ol>
          </div>
        ))}
      </div>
      <div className="rmo-ths">
        {knobs(job).map((k) => (
          <div key={k} className="rmo-knobs">
            <span className="label">{KNOB[k].name}{job === "hand" ? " of ready" : ", in both workers"}</span>
            <PgChoice<Ord> label={KNOB[k].name} value={pick[k]} options={KNOB[k].ords.map((o) => ({ value: o, label: o }))} onChange={(ord) => dispatch({ type: "set", knob: k, ord })} />
          </div>
        ))}
      </div>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Try every execution</PgButton></div>

      {st.ran && row && (
        <div className="pg-card" aria-live="polite">
          <span className="label">What can happen</span>
          <ul className="rmo-out">
            {rules.map((o) => <li key={o.key} className={o.bad ? "bad" : ""}><span>{o.text}</span><small>{x86.has(o.key) ? "on x86 too" : "never on x86"}</small></li>)}
          </ul>
          <p className={`rmo-note ${row.verdict}`} role="status"><b>{VERDICT[row.verdict]}</b> {REASON[job][row.verdict]}</p>
          {bad && (
            <>
              <span className="label">One way it goes wrong</span>
              <ol key={st.runs} className={"rmo-trace" + (reduced ? "" : " rmo-fresh")}>
                {bad.trace.map((l, i) => <li key={i} className={`t${l.t}${l.stale ? " stale" : ""}`} style={{ animationDelay: `${i * 160}ms` }}>{names[l.t]}: {l.text}</li>)}
              </ol>
            </>
          )}
          <p className="pg-note">rustc turned these operations into <code>{ins.arm}</code> on 64-bit Arm and <code>{ins.x86}</code> on x86-64.</p>
        </div>
      )}

      {st.rows.length > 0 && (
        <div className="rmo-scroll">
          <table className="rmo-tab">
            <thead><tr><th scope="col">Job</th><th scope="col">Orderings</th><th scope="col">By the rules</th><th scope="col">On x86</th></tr></thead>
            <tbody>
              {st.rows.map((r) => (
                <tr key={r.id}>
                  <td>{JOB_NAME[r.job]}</td><td>{knobs(r.job).map((k) => r.pick[k]).join(", ")}</td>
                  <td className={r.verdict === "wrong" ? "bad" : ""}>{r.verdict === "wrong" ? "can go wrong" : r.verdict === "right" ? "right" : "right, more than needed"}</td>
                  <td className={r.x86Bad ? "bad" : ""}>{r.x86Bad ? "can go wrong" : "looks right"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rmo-goals">{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      {st.rows.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>
            You tried {st.rows.length} settings, and {wrong.length} can go wrong. {hidden.length > 0 && <>{hidden.length} of those would never show it on x86. </>}
            {right.map((r) => <span key={r.id}>For "{JOB_NAME[r.job]}" you need {knobs(r.job).map((k) => r.pick[k]).join(" and ")}. </span>)}
          </p>
          <p className="pg-takeaway">Every atomic is correct by itself, with any ordering. The ordering says what else you may rely on once you have seen its value.</p>
        </div>
      )}

      <p className="pg-note">The x86 column assumes that the compiler keeps your lines in order. With Relaxed it need not. The model leaves out some rare executions that Relaxed also allows.</p>
      <PgSources links={[
        { title: "Rust Atomics and Locks, chapter 3", href: "https://mara.nl/atomics/memory-ordering.html" },
        { title: "Preshing on acquire and release", href: "https://preshing.com/20120913/acquire-and-release-semantics/" },
        { title: "weakly-ordered", href: "https://github.com/masklinn/weakly-ordered" },
      ]} />
    </PgFrame>
  );
}
