"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AXES, BUDGET, CHALLENGES, JOB_MINUTES, MAX_FLAGS, MIN_FLAGS, RUNNERS, choose, envJobs, flagRuns, init, jobs, minutes, pairRuns, settings, step,
  type FlagPlan, type Join, type State,
} from "./model";

const num = (n: number) => n.toLocaleString("en");
const letter = (i: number) => String.fromCharCode(65 + i);
const DRAW_MAX = 2000;
function time(min: number): string {
  if (min < 120) return `${num(min)} minutes`;
  if (min < 48 * 60) return `${Number((min / 60).toFixed(1))} hours`;
  const days = min / 1440;
  return days < 730 ? `${num(Number(days.toFixed(1)))} days` : `${num(Math.round(days / 365))} years`;
}

/** One square per job, while there are few enough to draw. */
function Jobs({ st }: { st: State }) {
  const n = jobs(st), env = envJobs(st);
  if (n > DRAW_MAX) return <p className="mcr-big">{num(n)} squares will not fit here. At {num(DRAW_MAX)} squares a screen you would scroll through {num(Math.ceil(n / DRAW_MAX))} screens.</p>;
  const cols = Math.max(24, Math.ceil(Math.sqrt(n * 3))), cell = 480 / cols, side = cell * 0.82;
  const path = (from: number, to: number) => {
    let d = "";
    for (let i = from; i < to; i++) d += `M${((i % cols) * cell).toFixed(2)} ${(Math.floor(i / cols) * cell).toFixed(2)}h${side.toFixed(2)}v${side.toFixed(2)}h-${side.toFixed(2)}z`;
    return d;
  };
  const split = st.plan !== "off" && st.join === "plus" ? env : n;
  return (
    <svg className="mcr-jobs" viewBox={`0 0 480 ${(Math.ceil(n / cols) * cell).toFixed(1)}`} role="img" aria-label={`${num(n)} jobs, one square each.`}>
      <path d={path(0, split)} className="e" /><path d={path(split, n)} className="f" />
    </svg>
  );
}

function Pairs({ st, onPick }: { st: State; onPick: (i: number) => void }) {
  const runs = pairRuns(st.flags), k = st.picks.length, found = k ? settings(runs, st.picks) : [], missing = found.filter((x) => x.run < 0).length;
  return (
    <div className="pg-card">
      <span className="label">The {runs.length} flag runs. Pick two flags, then a third</span>
      <div className="mcr-runs" style={{ gridTemplateColumns: `repeat(${st.flags}, minmax(0, 24px))` }}>
        {Array.from({ length: st.flags }, (_, i) => (
          <button key={i} className="mcr-flag" aria-pressed={st.picks.includes(i)} aria-label={`Flag ${letter(i)}`} onClick={() => onPick(i)}>{letter(i)}</button>
        ))}
        {runs.map((r, y) => r.map((on, x) => <span key={`${y}-${x}`} aria-hidden="true" className={"mcr-cell" + (on ? " on" : "") + (st.picks.includes(x) ? " hot" : "")} />))}
      </div>
      {k < 2 ? <p className="muted">Pick at least two flags.</p> : <>
        <p className="muted">Picking {k} of {st.flags} flags in order: {Array.from({ length: k }, (_, i) => st.flags - i).join(" × ")} ways. Each group of {k} was counted {k === 2 ? "twice" : "6 times"}, once per order. So divide: <b>{num(choose(st.flags, k))} groups</b>.</p>
        <ul className="mcr-set" aria-live="polite">
          {found.map((x) => (
            <li key={x.on.join()} className={x.run < 0 ? "no" : ""}>{st.picks.map((p, i) => `${letter(p)} ${x.on[i] ? "on" : "off"}`).join(", ")} <b>{x.run < 0 ? "never run" : `run ${x.run + 1}`}</b></li>
          ))}
        </ul>
        <p className="muted">{missing ? `${missing} of ${found.length} settings are never run. A bug that needs exactly one of those gets through.` : `All ${found.length} settings appear, and the same is true for each of the ${choose(st.flags, 2)} pairs.`}</p>
      </>}
    </div>
  );
}

export default function CountingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const n = jobs(st), min = minutes(n), env = envJobs(st), runs = flagRuns(st), fits = min <= BUDGET;
  // log scale from 1 minute to 100 years, so both a coffee break and a career fit on the bar
  const at = (m: number) => `${Math.min(100, (Math.log10(Math.max(1, m)) / Math.log10(5.3e7)) * 100)}%`;
  return (
    <PgFrame title="Count the test matrix" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="CI tests a service on 3 runtimes × 4 databases × 2 CPU types: 24 jobs. The team wants every combination of 10 on/off feature flags tested too. How many jobs is that?"
        options={[{ value: "44", label: "44" }, { value: "240", label: "240" }, { value: "24576", label: "24,576" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="24576"
        explain={<>Each flag doubles the count, because every job so far now runs once with it on and once with it off. Ten doublings are 1,024, and 24 × 1,024 = 24,576.</>}
      />

      <div className="pg-card">
        <span className="label">1 · Environments</span>
        <div className="mcr-axes">
          {AXES.map((a, i) => (
            <div key={a.id} className="mcr-axis"><span>{a.label}</span>
              <span className="mcr-step">
                <button className="pg-btn" aria-label={`Fewer: ${a.label}`} disabled={st.axes[i] <= 1} onClick={() => dispatch({ type: "axis", index: i, by: -1 })}>−</button>
                <b>{st.axes[i]}</b>
                <button className="pg-btn" aria-label={`More: ${a.label}`} disabled={st.axes[i] >= 6} onClick={() => dispatch({ type: "axis", index: i, by: 1 })}>+</button>
              </span></div>
          ))}
        </div>
        <span className="label">2 · The {st.flags} feature flags</span>
        <PgChoice<FlagPlan> label="How to test the flags" value={st.plan} onChange={(value) => dispatch({ type: "plan", value })}
          options={[{ value: "off", label: "Leave at defaults" }, { value: "every", label: "Every combination" }, { value: "pairs", label: "Every pair" }]} />
        <label className="mcr-range"><span className="label">Number of flags · {st.flags}</span>
          <input type="range" min={MIN_FLAGS} max={MAX_FLAGS} step={1} value={st.flags} onChange={(e) => dispatch({ type: "flags", value: Number(e.target.value) })} /></label>
        {st.plan !== "off" && <>
          <span className="label">3 · How the two lists combine</span>
          <PgChoice<Join> label="How the lists combine" value={st.join} onChange={(value) => dispatch({ type: "join", value })}
            options={[{ value: "times", label: "× in every environment" }, { value: "plus", label: "+ as a separate group" }]} />
        </>}
      </div>

      <div className="pg-card">
        <span className="label">One square per job</span>
        <p className="mcr-sum">{st.axes.join(" × ")}{st.plan !== "off" && <> {st.join === "times" ? "×" : "+"} {st.plan === "every" ? <>2<sup>{st.flags}</sup></> : runs}</>} = <b>{num(n)} jobs</b></p>
        <Jobs st={st} />
        <div className={"mcr-bar" + (fits ? "" : " over")}><i style={{ width: at(min) }} /><span style={{ left: at(BUDGET) }} /></div>
        <p className="muted" aria-live="polite">{time(min)} on {RUNNERS} runners at {JOB_MINUTES} minutes a job. The mark is the {BUDGET}-minute budget: {fits ? "it fits." : "it does not fit."}</p>
      </div>

      {st.plan === "pairs" && <Pairs st={st} onPick={(flag) => dispatch({ type: "pick", flag })} />}

      <div className="pg-result" aria-live="polite">
        <span className="label">What your plan costs</span>
        {st.plan === "off" ? <p>{num(n)} jobs, and no flag is ever switched on. Choose Every combination.</p>
          : <p className="pg-takeaway">{st.plan === "every"
            ? <>{st.flags} flags {st.join === "times" ? `multiply your ${num(env)} environments` : "make their own list"} by doubling {st.flags} times: {num(n)} jobs, {time(min)}. One more flag would {st.join === "times" ? `make it ${num(n * 2)}` : `add another ${num(runs)}`}. Count before you build the loop.</>
            : <>{num(choose(st.flags, 2))} pairs of flags fit in {runs} runs, because each run tests {num(choose(st.flags, 2))} pairs at once. {st.join === "times" ? `In every environment that is ${num(env)} × ${runs}` : `As a separate group that is ${num(env)} + ${runs}`} = {num(n)} jobs, {time(min)}, against {num(env * 2 ** st.flags)} for every combination. {st.join === "plus" ? "What you gave up is a bug that needs a flag and one particular environment." : "What you gave up is a bug that needs three flags or more."}</>}</p>}
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="mcr-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
        {st.plan === "off" && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "plan", value: "every" })}>Test every combination</PgButton></div>}
      </div>

      <PgSources links={[
        { title: "NIST, Automated Combinatorial Testing for Software", href: "https://csrc.nist.gov/projects/automated-combinatorial-testing-for-software" },
        { title: "Visualizing permutations and combinations (8gwifi)", href: "https://8gwifi.org/exams/visual-math/permutations-combinations.jsp" },
        { title: "Microsoft PICT", href: "https://github.com/microsoft/pict" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mcr-axes { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px 14px; }
.mcr-axis { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: .86rem; }
.mcr-step { display: flex; align-items: center; gap: 6px; font-family: var(--f-code); }
.mcr-step .pg-btn { padding: 2px 9px; }
.mcr-range { display: grid; gap: 2px; }
.mcr-range input { width: 100%; accent-color: var(--accent); }
.mcr-sum { margin: 0; font-family: var(--f-code); font-size: .88rem; }
.mcr-sum sup { font-size: .7em; line-height: 0; }
.mcr-big { margin: 0; padding: 14px 12px; border: 1px dashed var(--pain); color: var(--pain); font-size: .88rem; }
.mcr-jobs { width: 100%; height: auto; max-height: 260px; display: block; }
.mcr-jobs .e { fill: var(--accent); } .mcr-jobs .f { fill: var(--good); }
.mcr-bar { position: relative; height: 10px; background: var(--grid); }
.mcr-bar i { display: block; height: 100%; background: var(--good); transition: width .3s var(--ease); }
.mcr-bar.over i { background: var(--pain); }
.mcr-bar span { position: absolute; top: -4px; bottom: -4px; width: 2px; background: var(--ink); }
.mcr-runs { display: grid; gap: 2px; }
.mcr-flag { border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-family: var(--f-code); font-size: .68rem; padding: 4px 0; min-width: 0; }
.mcr-flag[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.mcr-cell { height: 12px; border: 1px solid var(--line); }
.mcr-cell.on { background: var(--line); }
.mcr-cell.hot { border-color: var(--accent); } .mcr-cell.hot.on { background: var(--accent); }
.mcr-set { list-style: none; margin: 0; padding: 0 !important; display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 2px 14px; font-family: var(--f-code); font-size: .72rem; }
.mcr-set b { color: var(--good); } .mcr-set .no b { color: var(--pain); }
.mcr-list { list-style: none; padding-left: 0 !important; }
.mcr-list li.got { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .mcr-bar i { transition: none; } }
`;
