"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, JOBS, LIMIT, T_NAME, VAR, WAYS, WAY_NAME, broken, init, lines, over, step, verdict,
  type Guess, type Job, type State, type Tid, type Way,
} from "./model";

const CSS = `
.rat-ths { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.rat-th { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.rat-th header { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-family: var(--f-code); font-size: .72rem; text-transform: uppercase; letter-spacing: .06em; font-weight: 700; }
.rat-code { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-family: var(--f-code); font-size: .7rem; }
.rat-code li { border: 1px solid var(--line); padding: 4px 6px; color: var(--ink-2); white-space: pre-wrap; overflow-wrap: anywhere; }
.rat-code li.next { border-color: var(--accent); background: var(--hl); color: var(--ink); font-weight: 600; }
.rat-reg { font-family: var(--f-code); font-size: .72rem; color: var(--ink-2); }
.rat-reg.stale { color: var(--pain); font-weight: 700; }
.rat-mem { border: 2px solid var(--accent); background: var(--surface); padding: 8px 10px; display: flex; flex-wrap: wrap; gap: 4px 18px; align-items: baseline; font-family: var(--f-code); font-size: .92rem; font-variant-numeric: tabular-nums; }
.rat-row { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; }
.rat-row > div { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.rat-trace { display: flex; flex-wrap: wrap; gap: 4px; margin: 0; padding: 0; list-style: none; min-height: 1.8em; }
.rat-trace li { font-family: var(--f-code); font-size: .68rem; border: 1px solid var(--line); padding: 2px 6px; background: var(--surface); }
.rat-trace li.t1 { border-style: dashed; }
.rat-fresh { animation: pg-hop .3s var(--ease) both; }
.rat-note { margin: 0; border-left: 3px solid var(--accent); padding: 4px 8px; background: var(--surface); font-size: .94rem; }
.rat-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.rat-note.good { border-left-color: var(--good); }
.rat-tab { width: 100%; border-collapse: collapse; font-size: .82rem; }
.rat-tab th, .rat-tab td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.rat-tab th:nth-child(-n+2), .rat-tab td:nth-child(-n+2) { text-align: left; }
.rat-tab th { font-family: var(--f-code); font-size: .6rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.rat-tab td.bad { color: var(--pain); font-weight: 700; }
.rat-tab td.good { color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .rat-fresh { animation: none; } }
`;

const JOB_NAME: Record<Job, string> = { count: "count a call", flush: "bill and reset", limit: "keep the limit", max: "slowest call" };
const TASK: Record<Job, string> = {
  count: "Two threads each serve one call. The meter stands at 41 and must end at 43.",
  flush: "A serves two calls while B sends the bill and starts again from zero. Every call must be billed now or left for the next bill.",
  limit: `A customer may make ${LIMIT} calls and has made 99. Two more arrive together. One may pass.`,
  max: "The report shows the slowest call, so far 120 ms. A took 480 ms and B took 310 ms.",
};
const GUESSES: { value: Guess; label: string }[] = [
  { value: "no", label: "No, atomic means it cannot" },
  { value: "yes", label: "Yes" },
  { value: "order", label: "Only with a weak Ordering" },
];

function ThreadCard({ st, t, onStep }: { st: State; t: Tid; onStep: () => void }) {
  const th = st.w.th[t];
  const stale = !th.done && th.n !== null && th.n !== st.w.v;
  return (
    <div className="rat-th">
      <header>
        <span>Thread {T_NAME[t]}</span>
        <PgButton primary={!th.done} disabled={th.done} onClick={onStep} title={`Run thread ${T_NAME[t]}'s next operation`}>{th.done ? "done" : `Step ${T_NAME[t]}`}</PgButton>
      </header>
      <ol className="rat-code" aria-label={`Thread ${T_NAME[t]}'s operations`}>
        {lines(st.job, st.way, t).map((l, i) => <li key={i} className={!th.done && i === th.pc ? "next" : ""} aria-current={!th.done && i === th.pc ? "step" : undefined}>{l}</li>)}
      </ol>
      <span className={"rat-reg" + (stale ? " stale" : "")}>
        {th.done ? th.out : th.n === null ? "nothing loaded" : `holds ${th.n}${stale ? `, but ${VAR[st.job]} is ${st.w.v} now` : ""}`}
      </span>
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!st.seenLoss) return null;
  const bad = st.rows.filter((r) => r.bad > 0).at(-1);
  const good = st.rows.filter((r) => r.bad === 0).at(-1);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {st.runs > 0 && <>You finished {st.runs} run{st.runs === 1 ? "" : "s"} by hand, and {st.badRuns} went wrong. </>}
        {bad && <>To {JOB_NAME[bad.job]} with {WAY_NAME[bad.way]}, {bad.bad} of {bad.total} orders fail. </>}
        {good && <>To {JOB_NAME[good.job]} with {WAY_NAME[good.way]}, none of {good.total} do.</>}
        {!good && <>Now find operations for this job that no order can break.</>}
      </p>
      <p className="pg-takeaway">One atomic operation has no middle for another thread to get into. Two in a row do. Say the whole change in one operation, or let the last one check that nothing has moved.</p>
    </div>
  );
}

export default function Atomics() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const end = over(st.w);
  const bad = end && broken(st.job, st.w);
  const row = st.rows.find((r) => r.job === st.job && r.way === st.way);
  return (
    <PgFrame title="Between two atomics" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Two threads share one usage meter. Every box is one atomic operation, and nothing can happen inside a box.{" "}
        <b>Step the threads in any order and make the meter wrong. Then pick operations you cannot break.</b>
      </p>

      <PgPredict<Guess>
        question="Both threads run calls.load() and then calls.store(n + 1). Each of these is atomic. Can a call go uncounted?"
        options={GUESSES}
        value={st.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.seenLoss}
        answer={ANSWER}
        explain="Each operation is whole, and the other thread can run between the two. The store then writes a number worked out from an old value. A stronger Ordering does not close that gap."
      />

      <div className="rat-row">
        <div><span className="label">Job</span><PgChoice<Job> label="Job" value={st.job} options={JOBS.map((j) => ({ value: j, label: JOB_NAME[j] }))} onChange={(job) => dispatch({ type: "job", job })} /></div>
        <div><span className="label">Operations</span><PgChoice<Way> label="Operations" value={st.way} options={WAYS[st.job].map((w) => ({ value: w, label: WAY_NAME[w] }))} onChange={(way) => dispatch({ type: "way", way })} /></div>
      </div>
      <p className="rat-note">{TASK[st.job]}</p>

      <div className="rat-mem" aria-live="polite">
        <span className="label">Shared</span>
        <span>{VAR[st.job]} = <b>{st.w.v}</b></span>
        {st.job === "flush" && <span>billed = <b>{st.w.billed}</b></span>}
      </div>
      <div className="rat-ths">
        {([0, 1] as Tid[]).map((t) => <ThreadCard key={t} st={st} t={t} onStep={() => dispatch({ type: "step", t })} />)}
      </div>

      <ol className="rat-trace" aria-label="Operations so far">
        {st.trace.length === 0 && <li>no steps yet</li>}
        {st.trace.map((x, i) => <li key={x.id} className={`t${x.t}` + (i === st.trace.length - 1 && !reduced ? " rat-fresh" : "")}>{x.text}</li>)}
      </ol>
      {end && <p className={"rat-note " + (bad ? "bad" : "good")} role="status">{verdict(st.job, st.w)}</p>}

      <div className="pg-actions">
        {st.trace.length > 0 && <PgButton primary={end} onClick={() => dispatch({ type: "again" })}>Start again</PgButton>}
        <PgButton disabled={!!row} onClick={() => dispatch({ type: "every" })}>Try every order</PgButton>
        {row && row.bad > 0 && <PgButton onClick={() => dispatch({ type: "example" })}>Play one that fails</PgButton>}
      </div>

      {st.rows.length > 0 && (
        <table className="rat-tab">
          <thead><tr><th scope="col">Job</th><th scope="col">Operations</th><th scope="col">Orders</th><th scope="col">Wrong</th></tr></thead>
          <tbody>
            {st.rows.map((r) => (
              <tr key={r.job + r.way}><td>{JOB_NAME[r.job]}</td><td>{WAY_NAME[r.way]}</td><td>{r.total}</td><td className={r.bad ? "bad" : "good"}>{r.bad}</td></tr>
            ))}
          </tbody>
        </table>
      )}

      <Result st={st} />
      <p className="pg-note">A model of one shared variable. The Ordering argument is left out here, because it says something about other variables.</p>
      <PgSources links={[
        { title: "Rust Atomics and Locks by Mara Bos", href: "https://mara.nl/atomics/" },
        { title: "The Deadlock Empire (you play the scheduler)", href: "https://deadlockempire.github.io/" },
      ]} />
    </PgFrame>
  );
}
