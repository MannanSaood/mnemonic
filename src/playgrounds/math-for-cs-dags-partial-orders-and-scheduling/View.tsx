"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, MAX_PARTS, MAX_RUNNERS, TASKS, atLeast, chain, init, partsOf, schedule, splits, step, work, type State,
} from "./model";

const min = (n: number) => `${Number(n.toFixed(1))}`;
const label = (id: string) => TASKS.find((t) => t.id === id)!.label;
const W = 560, ROW = 22;

/** Runners down, minutes across. Tasks on the longest chain are filled. */
function Gantt({ st }: { st: State }) {
  const { bars, minutes } = schedule(st.parts, st.runners), c = chain(st.parts), low = atLeast(st.parts, st.runners);
  const used = new Set(bars.map((b) => b.runner)).size, idle = st.runners - used, rows = used + (idle ? 1 : 0);
  const scale = (W - 2) / Math.max(minutes, 26), x = (n: number) => 1 + n * scale;
  return (
    <svg className="mds-gantt" viewBox={`0 0 ${W} ${rows * ROW + 16}`} role="img"
      aria-label={`Schedule on ${st.runners} runners: ${min(minutes)} minutes. Longest chain: ${c.ids.map(label).join(", ")}, ${min(c.minutes)} minutes.`}>
      {Array.from({ length: used }, (_, r) => <rect key={r} x="1" y={r * ROW + 1} width={x(minutes) - 1} height={ROW - 3} className="lane" />)}
      {bars.map((b) => {
        const w = (b.end - b.start) * scale - 1.5, text = label(b.id).replace("Unit: ", ""), fits = text.length * 6.1 + 6 < w;
        return (
          <g key={`${b.id}-${b.part}`} className={c.ids.includes(b.id) ? "bar hot" : "bar"}>
            <title>{`${label(b.id)}: minute ${min(b.start)} to ${min(b.end)}`}</title>
            <rect x={x(b.start)} y={b.runner * ROW + 1} width={w} height={ROW - 3} />
            {fits && <text x={x(b.start) + 4} y={b.runner * ROW + 14}>{text}</text>}
          </g>
        );
      })}
      {idle > 0 && <text x="4" y={used * ROW + 14} className="idle">{idle} {idle === 1 ? "runner never gets" : "runners never get"} a task</text>}
      <line x1={x(low)} x2={x(low)} y1="0" y2={rows * ROW + 4} className="low" />
      <text x={x(low) - 4} y={rows * ROW + 14} textAnchor="end" className="idle">no schedule ends before {min(low)}</text>
    </svg>
  );
}

export default function SchedulingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const now = schedule(st.parts, st.runners).minutes, c = chain(st.parts), share = work() / st.runners, n = splits(st);
  const chainWins = c.minutes >= share, gain = st.before === null ? 0 : st.before - now;
  return (
    <PgFrame title="Make the build faster" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="This build holds 59 minutes of tasks and takes 25 minutes on 4 runners. You rent 16 runners. How long does it take now?"
        options={[{ value: "quarter", label: "About 6 minutes" }, { value: "half", label: "About 12 minutes" }, { value: "same", label: "Still 25 minutes" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="same"
        explain={<>{chain({}).ids.map(label).join(", then ")}. Each of these waits for the one before, and together they take 25 minutes. The new runners have nothing they are allowed to start.</>}
      />

      <div className="pg-card">
        <label className="mds-range"><span className="label">Runners · {st.runners}</span>
          <input type="range" min={1} max={MAX_RUNNERS} step={1} value={st.runners} onChange={(e) => dispatch({ type: "runners", value: Number(e.target.value) })} /></label>
        {st.runners < MAX_RUNNERS && !st.revealed && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "runners", value: MAX_RUNNERS })}>Rent 16 runners</PgButton></div>}
        <Gantt st={st} />
        <dl className="pg-stats">
          <div><dt>Build takes</dt><dd>{min(now)} min</dd></div>
          <div className={chainWins ? "bad" : ""}><dt>Longest chain</dt><dd>{min(c.minutes)} min</dd></div>
          <div className={chainWins ? "" : "bad"}><dt>Work ÷ runners</dt><dd>{min(share)} min</dd></div>
          <div><dt>Splits used</dt><dd>{n}</dd></div>
        </dl>
        <p className="muted" aria-live="polite">{st.last === null ? "Filled tasks form the longest chain." : <>{st.last}: {gain > 0.05 ? `${min(gain)} minutes faster.` : gain < -0.05 ? `${min(-gain)} minutes slower.` : "no change."}</>}</p>
      </div>

      <div className="pg-card">
        <span className="label">Split a task into parts that run side by side</span>
        <div className="mds-tasks">
          {TASKS.map((t) => {
            const p = partsOf(st.parts, t.id), hot = c.ids.includes(t.id);
            return (
              <button key={t.id} className={"mds-task" + (hot ? " hot" : "")} disabled={t.fixed || p >= MAX_PARTS} onClick={() => dispatch({ type: "split", id: t.id })}
                aria-label={`${t.label}, ${min(t.minutes / p)} minutes${p > 1 ? ` in each of ${p} parts` : ""}${hot ? ", on the longest chain" : ""}. ${t.fixed ? "Cannot be split" : "Split"}`}>
                <span>{t.label}</span><b>{p > 1 ? `${p} × ` : ""}{min(t.minutes / p)}</b>
                <small>{t.needs.length === 0 ? "needs nothing" : t.needs.length > 2 ? "needs all of them" : `needs ${t.needs.map((x) => label(x).toLowerCase()).join(", ")}`}</small>
              </button>
            );
          })}
        </div>
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "join" })} disabled={n === 0}>Undo all splits</PgButton></div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What limits your build</span>
        <p className="pg-takeaway">{min(work())} minutes of work on {st.runners} {st.runners === 1 ? "runner" : "runners"} cannot end before {min(share)}. Your longest chain, {c.ids.map((x) => label(x).toLowerCase()).join(" → ")}, cannot end before {min(c.minutes)}. The build takes {min(now)}. {chainWins
          ? `The chain is the limit, so more runners can save at most ${min(Math.max(0, now - c.minutes))} minutes. Shorten a task on the chain.`
          : "The work is the limit, so another runner helps here."}</p>
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((x) => st.done[x.id]).length} of {CHALLENGES.length}</span>
        <ul className="mds-list">
          {CHALLENGES.map((x) => <li key={x.id} className={st.done[x.id] ? "got" : ""}><span aria-hidden="true">{st.done[x.id] ? "■" : "□"}</span> {x.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "Cargo, Reporting build timings", href: "https://doc.rust-lang.org/cargo/reference/timings.html" },
        { title: "CMU 15-210, scheduling notes (PDF)", href: "https://www.cs.cmu.edu/~15210-s26/notes/scheduling.pdf" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mds-range { display: grid; gap: 2px; }
.mds-range input { width: 100%; accent-color: var(--accent); }
.mds-gantt { width: 100%; height: auto; display: block; }
.mds-gantt .lane { fill: var(--grid); }
.mds-gantt .bar rect { fill: var(--surface); stroke: var(--line); }
.mds-gantt .bar text { font-family: var(--f-code); font-size: 10px; fill: var(--ink-2); }
.mds-gantt .hot rect { fill: var(--accent); stroke: var(--accent); }
.mds-gantt .hot text { fill: var(--accent-ink); }
.mds-gantt .idle { font-family: var(--f-code); font-size: 10.5px; fill: var(--ink-2); }
.mds-gantt .low { stroke: var(--pain); stroke-width: 2; stroke-dasharray: 5 3; }
.mds-tasks { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 6px; }
.mds-task { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1px 6px; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; font-size: .82rem; }
.mds-task b { font-family: var(--f-code); font-size: .76rem; }
.mds-task small { grid-column: 1 / -1; font-size: .7rem; color: var(--ink-2); }
.mds-task.hot { border-color: var(--accent); border-left-width: 4px; }
.mds-task:disabled { opacity: .7; cursor: default; }
.mds-list { list-style: none; padding-left: 0 !important; }
.mds-list li.got { color: var(--good); }
`;
