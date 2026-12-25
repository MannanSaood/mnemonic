"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  JOBS, MONEY, WINDOW, bestPick, cells, centsOf, columns, init, minutesOf, money, num, stairs, step, summary, tablePick, why,
  type Axis, type Clock, type Money, type Prediction, type State,
} from "./model";

const TOP = 240000, W = 320, H = 170; // chart units
const STAIRS = stairs();
const px = (min: number) => (W * min) / WINDOW.max, py = (cents: number) => H - (H * cents) / TOP;

function Chart({ st }: { st: State }) {
  let d = `M ${px(0)} ${py(0)}`;
  for (const s of STAIRS.slice(1)) d += ` H ${px(s.minutes)} V ${py(s.cents)}`;
  d += ` H ${W}`;
  const n = columns(st), dense = n > 200, t = minutesOf(st.picked), v = centsOf(st.picked), ok = t <= st.window;
  const lines = dense ? [] : Array.from({ length: n }, (_, k) => k);
  const limit = st.axis === "time" ? { x: 0, y: 0, width: px(st.window), height: H } : { x: 0, y: 0, width: W, height: H };
  return (
    <figure className="akpp-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Chart of value against time. ${st.shown ? `The best value for each window rises in ${STAIRS.length - 1} steps. The table cuts it into ${num(n)} columns.` : "The best values are hidden."} Your jobs take ${t} minutes and are worth ${money(v)}.`}>
        {st.shown && dense && <rect {...limit} className="akpp-solid" />}
        {st.shown && lines.map((k) => (st.axis === "time"
          ? <line key={k} x1={px(k)} x2={px(k)} y1={0} y2={H} className="akpp-cut" />
          : <line key={k} x1={0} x2={W} y1={py(k * MONEY[st.money])} y2={py(k * MONEY[st.money])} className="akpp-cut" />))}
        {st.shown && <path d={d} className="akpp-stairs" />}
        <line x1={px(st.window)} x2={px(st.window)} y1={0} y2={H} className="akpp-limit" />
        {st.picked.length > 0 && <circle cx={Math.min(W - 6, px(t))} cy={Math.max(6, py(v))} r={6} className={ok ? "akpp-me" : "akpp-me bad"} />}
      </svg>
      <figcaption>
        <span>0</span><span>minutes →</span><span>{WINDOW.max}</span>
      </figcaption>
      <p className="akpp-key"><i className="me" /> your jobs <i className="limit" /> end of the window {st.shown && <><i className="stairs" /> best value for each window <i className="cut" /> {st.axis === "time" ? "one column of the table" : "one column of the table, by value"}</>}</p>
    </figure>
  );
}

export default function PackTheWindowPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const t = minutesOf(st.picked), over = t > st.window, text = summary(st), best = bestPick(st.window), found = tablePick(st);
  return (
    <PgFrame title="Pack the window" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A table finds the best jobs for a 70-minute window, with one column per minute. A new release stores the same 70 minutes as 4,200,000 milliseconds. What happens to the table?"
        options={[{ value: "same", label: "Same size, the problem is the same" }, { value: "digits", label: "A little larger, for 5 more digits" }, { value: "times", label: "60,000 times larger" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="times"
        explain="There is one column for each value the window can take, not for each digit. Writing the number takes 5 more digits, and the table grows with the number itself."
      />

      <div className="pg-card">
        <span className="label">Pick jobs for the maintenance window</span>
        <div className="akpp-jobs">
          {JOBS.map((j, i) => (
            <button key={j.name} aria-pressed={st.picked.includes(i)} onClick={() => dispatch({ type: "job", i })}>
              <b>{j.name}</b><span>{j.minutes} min</span><span>{money(j.cents)}</span>
            </button>
          ))}
        </div>
        <label className="akpp-range">Window: <b>{st.window} minutes</b>
          <input type="range" min={WINDOW.min} max={WINDOW.max} step={WINDOW.step} value={st.window} onChange={(e) => dispatch({ type: "window", minutes: Number(e.target.value) })} />
        </label>
        <p className="akpp-line" aria-live="polite">Your jobs: <b className={over ? "bad" : ""}>{t} min{over ? `, ${t - st.window} too many` : ""}</b>, worth <b>{money(centsOf(st.picked))}</b></p>
      </div>

      <div className="pg-card">
        <span className="label">Value against time</span>
        <Chart st={st} />
        <div className="pg-actions"><PgButton primary={!st.shown} disabled={st.shown} onClick={() => dispatch({ type: "show" })}>Let the table find the best</PgButton></div>
        {st.shown && <>
          <p className="pg-note">Best for {st.window} minutes: {best.map((i) => JOBS[i].name).join(", ")}, worth {money(centsOf(best))}.{centsOf(found) !== centsOf(best) ? ` The rounded table picks ${found.map((i) => JOBS[i].name).join(", ")}, worth ${money(centsOf(found))}.` : ""}</p>
          <div className="akpp-ctl"><span className="label">Clock counts</span>
            <PgChoice<Clock> label="Time unit" value={st.clock} options={[{ value: "min", label: "minutes" }, { value: "s", label: "seconds" }, { value: "ms", label: "milliseconds" }]} onChange={(clock) => dispatch({ type: "clock", clock })} /></div>
          <div className="akpp-ctl"><span className="label">One column per</span>
            <PgChoice<Axis> label="Table columns" value={st.axis} options={[{ value: "time", label: "unit of time" }, { value: "value", label: "unit of value" }]} onChange={(axis) => dispatch({ type: "axis", axis })} /></div>
          {st.axis === "value" && <div className="akpp-ctl"><span className="label">Value counts</span>
            <PgChoice<Money> label="Value unit" value={st.money} options={[{ value: "hundred", label: "hundreds of dollars" }, { value: "cent", label: "cents" }]} onChange={(m) => dispatch({ type: "money", money: m })} /></div>}
          <dl className="pg-stats akpp-stats">
            <div><dt>Jobs</dt><dd>{JOBS.length}</dd></div>
            <div className={columns(st) > 10000 ? "bad" : ""}><dt>Columns</dt><dd>{num(columns(st))}</dd></div>
            <div className={cells(st) > 100000 ? "bad" : ""}><dt>Cells to fill</dt><dd>{num(cells(st))}</dd></div>
          </dl>
          <p className="akpp-line akpp-why" aria-live="polite">{why(st)}</p>
        </>}
      </div>

      {text && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your table</span>
          <p className="pg-takeaway">{text}</p>
        </div>
      )}

      <PgSources links={[
        { title: "the knapsack DP visualizer by ravensmove", href: "https://ravensmove.com/tools/knapsack-dp-visualizer" },
        { title: "OpenDSA's knapsack chapter", href: "https://opendsax.cs.vt.edu/ODSA/RST/en/Development/Knapsack.rst" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.akpp-jobs { display: grid; gap: 4px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr)); }
.akpp-jobs button { display: grid; grid-template-columns: minmax(0, 1fr) auto 5.2em; gap: 8px; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 9px; font-size: .86rem; }
.akpp-jobs button b { font-weight: 600; } .akpp-jobs button span { font-family: var(--f-code); font-size: .76rem; text-align: right; }
.akpp-jobs button[aria-pressed="true"] { background: var(--good-bg); border-color: var(--good); box-shadow: inset 3px 0 0 var(--good); }
.akpp-range { display: grid; gap: 4px; font-size: .95rem; } .akpp-range input { width: 100%; accent-color: var(--accent); }
.akpp-line { margin: 0; font-size: .95rem; } .akpp-line .bad { color: var(--pain); } .akpp-why { min-height: 2.9em; }
.akpp-chart { margin: 0 auto; width: 100%; max-width: 560px; }
.akpp-chart svg { display: block; width: 100%; height: auto; border: 1px solid var(--line); background: var(--surface); }
.akpp-chart figcaption { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.akpp-cut { stroke: var(--accent); stroke-width: .5; opacity: .5; } .akpp-solid { fill: var(--accent); opacity: .3; }
.akpp-stairs { fill: none; stroke: var(--ink); stroke-width: 2; } .akpp-limit { stroke: var(--pain); stroke-width: 1.5; stroke-dasharray: 5 3; }
.akpp-me { fill: var(--good); stroke: var(--bg); stroke-width: 1.5; } .akpp-me.bad { fill: var(--pain); }
.akpp-key { margin: 6px 0 0; font-size: .82rem; color: var(--ink-2); }
.akpp-key i { display: inline-block; width: 11px; height: 11px; margin: 0 2px 0 6px; vertical-align: -1px; } .akpp-key i:first-child { margin-left: 0; }
.akpp-key .me { border-radius: 50%; background: var(--good); } .akpp-key .limit { width: 3px; background: var(--pain); } .akpp-key .stairs { height: 3px; vertical-align: 3px; background: var(--ink); } .akpp-key .cut { background: var(--accent); opacity: .5; }
.akpp-ctl { display: grid; gap: 4px; justify-items: start; }
.akpp-stats { grid-template-columns: .5fr 1fr 1fr; }
`;
