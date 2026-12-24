"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  JOBS, MAX, SET, init, keyOf, room, runOf, seconds, step,
  type Guess, type Memory, type Pattern, type Run,
} from "./model";

const CSS = `
.ostw-ctl { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.ostw-ctl > div { display: grid; gap: 4px; }
.ostw-step { display: flex; align-items: center; gap: 8px; }
.ostw-step b { font-family: var(--f-code); font-size: 1.2rem; min-width: 1.6em; text-align: center; }
.ostw-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
.ostw-facts > div { border: 1px solid var(--line); padding: 6px 10px; display: grid; }
.ostw-facts b { font-family: var(--f-code); font-size: 1.1rem; }
.ostw-facts .bad b { color: var(--pain); }
.ostw-jobs { display: grid; gap: 3px; }
.ostw-job { display: grid; grid-template-columns: 4.2em 1fr 5.2em; gap: 8px; align-items: center; font-family: var(--f-code); font-size: .76rem; }
.ostw-job i { display: block; height: 12px; border: 1px solid var(--line); background: linear-gradient(to right, var(--accent) var(--has), transparent var(--has)); }
.ostw-chart { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 4px; align-items: end; height: 150px; border-bottom: 1px solid var(--line); }
.ostw-chart > span { display: grid; align-content: end; gap: 2px; height: 100%; text-align: center; font-family: var(--f-code); font-size: .68rem; }
.ostw-chart i { display: block; background: var(--accent); min-height: 2px; }
.ostw-chart .over i { background: var(--pain); }
.ostw-x { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 4px; text-align: center; font-family: var(--f-code); font-size: .74rem; }
.ostw-x .on { outline: 1px solid var(--ink); }
`;
const time = (r: Run) => { const s = Math.round(seconds(r)); return s < 120 ? `${s} s` : `${Math.round(s / 60)} min`; };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "faster", label: "Sooner, the CPU has room" }, { value: "little", label: "Up to twice as long" }, { value: "far", label: "More than ten times as long" },
];

export default function ThrashingPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const { setup } = s, fits = room(setup.memory);
  const run = s.last ? s.runs[s.last] : undefined;
  const at = (limit: number) => runOf(s, { limit });
  const first = s.runs[keyOf({ limit: 6, memory: "240", pattern: "rounds", gate: false })];
  const seven = s.runs[keyOf({ limit: 7, memory: "240", pattern: "rounds", gate: false })];
  const tried = Array.from({ length: MAX }, (_, i) => at(i + 1));
  const top = Math.max(1, ...tried.map((r) => (r ? (JOBS * 60) / seconds(r) : 0)));
  return (
    <PgFrame title="One job too many" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        {JOBS} report jobs wait to run. Each keeps using 1.25 GB, and all of them share the memory, four cores and one disk. You decide how many run at once. <b>Run the batch with 6, then with 7.</b>
      </p>
      <PgPredict<Guess>
        question="With 6 jobs at once the batch takes 100 s, and the CPU is 72% busy. How long does it take with 7 at once?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={seven !== undefined} answer="far"
        explain={seven ? `${time(seven)}. Seven sets of 1.25 GB need 8.75 GB, and there is 7.5 GB. Every job now evicts pages that another one is about to use.` : ""}
      />
      <div className="ostw-ctl">
        <div><span className="label">Jobs at once</span>
          <div className="ostw-step">
            <PgButton onClick={() => dispatch({ type: "set", setup: { limit: setup.limit - 1 } })} disabled={setup.limit === 1} title="One fewer">-</PgButton>
            <b aria-live="polite">{setup.limit}</b>
            <PgButton onClick={() => dispatch({ type: "set", setup: { limit: setup.limit + 1 } })} disabled={setup.limit === MAX} title="One more">+</PgButton>
          </div></div>
        <div><span className="label">Memory</span>
          <PgChoice<Memory> label="Memory" value={setup.memory} onChange={(memory) => dispatch({ type: "set", setup: { memory } })} options={[{ value: "240", label: "7.5 GB" }, { value: "320", label: "10 GB" }]} /></div>
        <div><span className="label">How a job uses its pages</span>
          <PgChoice<Pattern> label="How a job uses its pages" value={setup.pattern} onChange={(pattern) => dispatch({ type: "set", setup: { pattern } })} options={[{ value: "rounds", label: "In rounds" }, { value: "jumps", label: "At random" }]} /></div>
        <div><span className="label">Start rule</span>
          <PgChoice<"free" | "gate"> label="Start rule" value={setup.gate ? "gate" : "free"} onChange={(v) => dispatch({ type: "set", setup: { gate: v === "gate" } })} options={[{ value: "free", label: "Always" }, { value: "gate", label: "Only if its set fits" }]} /></div>
      </div>
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the batch</PgButton>
        <PgButton onClick={() => dispatch({ type: "sweep" })} disabled={!seven}>Run it with 1 to {MAX}</PgButton>
      </div>

      {run && (
        <div className="pg-card" aria-live="polite">
          <span className="label">{setup.limit} allowed at once, {run.atOnce} ran together</span>
          <div className="ostw-facts">
            <div className={run.faults ? "bad" : ""}><span>Batch done in</span><b>{time(run)}</b></div>
            <div><span>CPU busy</span><b>{Math.round(run.busy * 100)}%</b></div>
            <div className={run.faults ? "bad" : ""}><span>Pages read back</span><b>{run.faults.toLocaleString("en-US")}</b></div>
          </div>
          <span className="label">Six seconds in, pages in memory</span>
          <div className="ostw-jobs">{run.sample.map((j) => (
            <div key={j.id} className="ostw-job"><span>Job {j.id}</span><i style={{ "--has": `${(j.has / SET) * 100}%` } as React.CSSProperties} /><span>{j.has} of {SET}</span></div>
          ))}</div>
        </div>
      )}

      {tried.some(Boolean) && (
        <div className="pg-card">
          <span className="label">Reports finished per minute, by jobs at once</span>
          <div className="ostw-chart" role="img" aria-label={tried.map((r, i) => (r ? `${i + 1} at once: ${((JOBS * 60) / seconds(r)).toFixed(1)} per minute` : "")).filter(Boolean).join(". ")}>
            {tried.map((r, i) => {
              const v = r ? (JOBS * 60) / seconds(r) : 0;
              return <span key={i} className={r && r.faults ? "over" : ""}>{r && <>{v.toFixed(1)}<i style={{ height: `${(v / top) * 120}px` }} /></>}</span>;
            })}
          </div>
          <div className="ostw-x" aria-hidden="true">{tried.map((_, i) => <span key={i} className={i + 1 === setup.limit ? "on" : ""}>{i + 1}</span>)}</div>
          <p className="pg-note">{fits} sets fit in this memory. A red bar means that pages were read back from disk.</p>
        </div>
      )}

      {seven && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>
            {first ? <>One more job took the batch from <b>{time(first)}</b> to <b>{time(seven)}</b></> : <>With 7 at once the batch took <b>{time(seven)}</b></>}, and the CPU was only {Math.round(seven.busy * 100)}% busy.
          </p>
          <p className="pg-takeaway">
            Count memory before you count cores. Below the limit, one more job helps. Above it, running fewer finishes sooner. An idle CPU with a busy disk is a reason to run fewer jobs.
            {setup.gate ? "" : " Now set the start rule to Only if its set fits, and allow 10."}
          </p>
        </div>
      )}
      <PgSources links={[
        { title: "Peter Denning, Thrashing: its causes and prevention (1968)", href: "https://doi.org/10.1145/1476589.1476705" },
        { title: "OSTEP, Beyond physical memory: policies", href: "https://pages.cs.wisc.edu/~remzi/OSTEP/vm-beyondphys-policy.pdf" },
      ]} />
    </PgFrame>
  );
}
