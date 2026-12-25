"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ALARM_COSTS, BAD, BINS, HIST, MISS_COSTS, PAYMENTS, cheapest, costAt, count, euro, formula, init, step } from "./model";

const W = 340, H1 = 110, H2 = 90, L = 6, R = 6;
const X = (pct: number) => L + (pct / 100) * (W - L - R);
const top = Math.sqrt(Math.max(...HIST.map((h) => h.good + h.bad)));
const bar = (n: number) => (Math.sqrt(n) / top) * (H1 - 24);

export default function Threshold() {
  const { state: s, dispatch } = useModel(step, init);
  const c = count(s.line), total = costAt(s.line, s.miss, s.alarm), low = cheapest(s.miss, s.alarm), lowest = costAt(low, s.miss, s.alarm);
  const costs = Array.from({ length: 101 }, (_, t) => costAt(t, s.miss, s.alarm)), max = Math.max(...costs);
  const Y2 = (v: number) => H2 - 14 - (v / max) * (H2 - 22);
  const say = formula(s.miss, s.alarm);
  return (
    <PgFrame title="Where do you draw the line?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The model gives each payment a chance of being false. A missed false payment costs €100. Asking a good customer to confirm costs €1. From which chance on should you ask?"
        options={[{ value: "1", label: "about 1%" }, { value: "20", label: "about 20%" }, { value: "50", label: "50%" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.shown} answer="1"
        explain="At 1%, a hundred such payments hold one false one. Asking all hundred costs €100, and so does the one you would miss. Above 1% asking is cheaper." />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">A missed false payment costs</span>
          <PgChoice label="Cost of a miss" value={String(s.miss)} options={MISS_COSTS.map((v) => ({ value: String(v), label: `€${v}` }))} onChange={(v) => dispatch({ type: "miss", value: +v })} />
        </div>
        <div className="pg-card">
          <span className="label">Asking a good customer costs</span>
          <PgChoice label="Cost of a false alarm" value={String(s.alarm)} options={ALARM_COSTS.map((v) => ({ value: String(v), label: `€${v}` }))} onChange={(v) => dispatch({ type: "alarm", value: +v })} />
        </div>
      </div>

      <div className="mlyn-plots">
        <svg viewBox={`0 0 ${W} ${H1}`} role="img" aria-label={`${PAYMENTS.length} payments by score. ${BAD} are false.`}>
          <rect x={X(s.line)} y={0} width={Math.max(0, W - R - X(s.line))} height={H1 - 14} className="act" />
          {HIST.map((h, i) => { const x = X((i * 100) / BINS), w = X(100 / BINS) - L - 2, all = bar(h.good + h.bad), bad = (all * h.bad) / (h.good + h.bad); return (
            <g key={i}><rect x={x + 1} width={w} y={H1 - 14 - all} height={all - bad} className="good" /><rect x={x + 1} width={w} y={H1 - 14 - bad} height={bad} className="bad" /></g>
          ); })}
          <line x1={X(s.line)} x2={X(s.line)} y1={0} y2={H1 - 14} className="line" />
          {[0, 25, 50, 75, 100].map((t) => <text key={t} x={X(t)} y={H1 - 3} textAnchor={t === 0 ? "start" : t === 100 ? "end" : "middle"}>{t}%</text>)}
        </svg>
        <label className="mlyn-slide"><span>Ask from <b>{s.line}%</b> on</span>
          <input type="range" min={0} max={100} step={1} value={s.line} onChange={(e) => dispatch({ type: "line", value: +e.target.value })} /></label>
        <svg viewBox={`0 0 ${W} ${H2}`} role="img" aria-label={`Total cost for every position of the line. ${s.shown ? `Lowest at ${low}%.` : ""}`}>
          <path d={`M${costs.map((v, t) => `${X(t)} ${Y2(v)}`).join("L")}`} className="cost" />
          <circle cx={X(s.line)} cy={Y2(total)} r={4.5} className="you" />
          {s.shown && <path d={`M${X(low)} ${Y2(lowest) - 4}v-12`} className="low" />}
          <text x={W - R} y={H2 - 3} textAnchor="end">total cost for each position of the line</text>
        </svg>
        <p className="mlyn-key"><span className="good">good</span><span className="bad">false</span><span className="act">you ask</span><small>bar heights are square roots, so that small bars stay visible</small></p>
      </div>

      <dl className="pg-stats">
        <div><dt>False, caught</dt><dd>{c.caught}</dd></div>
        <div className={c.missed ? "bad" : ""}><dt>False, missed</dt><dd>{c.missed}</dd></div>
        <div><dt>Good, asked</dt><dd>{c.alarms.toLocaleString("en-US")}</dd></div>
        <div><dt>Total cost</dt><dd>{euro(total)}</dd></div>
      </dl>
      <div className="pg-actions"><button className="pg-btn primary" onClick={() => dispatch({ type: "show" })}>Show the cheapest line</button></div>

      {s.shown && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your costs</span>
          <p>A miss for €{s.miss} and a question for €{s.alarm}: the cheapest line on these payments is {low}%, at {euro(lowest)}. At 50% you would pay {euro(costAt(50, s.miss, s.alarm))}. The costs alone say {s.alarm} / ({s.alarm} + {s.miss}) = {say.toFixed(1)}%.</p>
          <p className="pg-takeaway">The model gives a chance. You choose the line, and the line follows from what the two mistakes cost.</p>
        </div>
      )}
      <PgSources links={[{ title: "Crash Course on classification", href: "https://developers.google.com/machine-learning/crash-course/classification/thresholding" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlyn-plots { display: grid; gap: 6px; width: 100%; max-width: 560px; margin: 0 auto; }
.mlyn-plots svg { width: 100%; display: block; border: 1px solid var(--line); background: var(--surface); }
.mlyn-plots text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.mlyn-plots rect.act { fill: var(--hl); }
.mlyn-plots rect.good { fill: var(--ink-2); opacity: .55; }
.mlyn-plots rect.bad { fill: var(--pain); }
.mlyn-plots .line { stroke: var(--accent); stroke-width: 2; }
.mlyn-plots .cost { fill: none; stroke: var(--ink); stroke-width: 1.8; }
.mlyn-plots .you { fill: var(--accent); }
.mlyn-plots .low { stroke: var(--good); stroke-width: 3; }
.mlyn-slide { display: grid; gap: 2px; font-size: .92rem; }
.mlyn-slide input { width: 100%; margin: 0; accent-color: var(--accent); }
.mlyn-key { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; }
.mlyn-key span { border-left: 10px solid var(--ink-2); padding-left: 5px; }
.mlyn-key .bad { border-color: var(--pain); }
.mlyn-key .act { border-color: var(--hl); }
.mlyn-key small { color: var(--ink-2); }
`;
