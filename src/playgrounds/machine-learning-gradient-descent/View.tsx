"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MAX_STEPS, RATES, UNITS, get, init, loss, step, type Run, type Unit, type Weights } from "./model";

const W = 340, H = 220;
/** Half the width of the picture, in units of the weights. Both axes use the same scale. */
const HALF: Record<Unit, number> = { km: 6, metres: 6, scaled: 30 };
const END: Record<Run["end"], string> = { arrived: "arrived", walking: "still walking", "flew off": "flew off" };

function rings(unit: Unit) {
  const p = get(unit), tr = p.a + p.c, d = Math.sqrt(((p.a - p.c) / 2) ** 2 + p.b * p.b), l1 = tr / 2 + d, l2 = Math.max(tr / 2 - d, 1e-6);
  const angle = (Math.atan2(l1 - p.a, p.b) * 180) / Math.PI, k = W / 2 / HALF[unit];
  return { angle: -angle, k, list: [0.12, 0.3, 0.55, 0.85, 1.2].map((f) => { const long = f * HALF[unit] * k; return { long, short: long * Math.sqrt(l2 / l1) }; }) };
}

export default function Descent() {
  const { state: s, dispatch } = useModel(step, init);
  const p = get(s.unit), r = rings(s.unit), now = s.path[s.path.length - 1], n = s.path.length - 1, e = loss(p, now);
  const at = ([a, b]: Weights) => [W / 2 + Math.max(-1e4, Math.min(1e4, (a - p.w1) * r.k)), H / 2 - Math.max(-1e4, Math.min(1e4, (b - p.w2) * r.k))] as const;
  const [cx, cy] = at(now), off = cx < 0 || cx > W || cy < 0 || cy > H;
  const fastest = s.runs.filter((x) => x.end === "arrived").sort((a, b) => a.steps - b.steps)[0];
  const lost = s.runs.find((x) => x.end === "flew off");
  return (
    <PgFrame title="Find the lowest point" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Training works with distances in km. The map service switches to metres, so the same distances are 1,000 times larger. Nothing else changes. What will training do?"
        options={[{ value: "same", label: "The same" }, { value: "slow", label: "Take longer" }, { value: "off", label: "Fly off" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.runs.some((x) => x.unit === "metres")} answer="off"
        explain="The slope for the distance gets 1,000 times larger, and the weight it should reach gets 1,000 times smaller. A step that was fine now lands far on the other side, and each next step lands further away." />

      <div className="pg-req">
        <span className="label">The inputs</span>
        <PgChoice<Unit> label="Inputs" value={s.unit} options={(Object.keys(UNITS) as Unit[]).map((value) => ({ value, label: UNITS[value].label }))} onChange={(value) => dispatch({ type: "unit", value })} />
        <p className="pg-note">{UNITS[s.unit].note}</p>
        <span className="label">The step size</span>
        <PgChoice label="Step size" value={String(s.rate)} options={RATES.map((x) => ({ value: String(x), label: String(x) }))} onChange={(value) => dispatch({ type: "rate", value: +value })} />
        <div className="pg-actions">
          <button className="pg-btn" onClick={() => dispatch({ type: "one" })} disabled={!!s.end}>One step</button>
          <button className="pg-btn primary" onClick={() => dispatch({ type: "run" })}>Walk, up to {MAX_STEPS} steps</button>
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="mlgd-map" role="img" aria-label={`Map of the error. ${n} steps taken, average squared error ${e < 1e6 ? e.toFixed(1) : "over a million"}.`}>
        <g transform={`translate(${W / 2} ${H / 2}) rotate(${r.angle})`}>
          {r.list.map((q, i) => <ellipse key={i} rx={Math.max(q.short, 0.4)} ry={q.long} className="ring" />)}
        </g>
        <polyline points={s.path.map((w) => at(w).join(",")).join(" ")} className="path" />
        {s.path.slice(0, 60).map((w, i) => { const [x, y] = at(w); return <circle key={i} cx={x} cy={y} r={2} className="step" />; })}
        <path d={`M${W / 2 - 5} ${H / 2}h10M${W / 2} ${H / 2 - 5}v10`} className="goal" />
        {!off && <circle cx={cx} cy={cy} r={5} className="you" />}
        <text x={6} y={12}>minutes per item ↑</text><text x={W - 6} y={H - 6} textAnchor="end">minutes per distance →</text>
      </svg>
      <p className={"mlgd-now" + (s.end === "arrived" ? " ok" : s.end ? " bad" : "")} aria-live="polite">
        <b>{s.end ? END[s.end] : n === 0 ? "at the start" : "on the way"}</b>
        <span>step {n}</span>
        <span>average squared error {e < 1e6 ? e.toFixed(1) : e.toExponential(1)}, lowest possible {p.low.toFixed(1)}</span>
        {off && <span>outside the map</span>}
      </p>

      {s.runs.length > 0 && (
        <div className="pg-req">
          <span className="label">Your walks</span>
          <ul className="mlgd-runs">
            {s.runs.map((x) => <li key={`${x.unit}${x.rate}`} className={x.end === "arrived" ? "ok" : x.end === "flew off" ? "bad" : ""}><span>{UNITS[x.unit].label}</span><code>{x.rate}</code><b>{END[x.end]}</b><span>{x.steps} {x.steps === 1 ? "step" : "steps"}</span></li>)}
          </ul>
        </div>
      )}
      {s.runs.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What you found</span>
          <p>{fastest ? `Your fastest walk took ${fastest.steps} steps: ${UNITS[fastest.unit].label}, step size ${fastest.rate}.` : "No walk has arrived yet."}{lost && ` With ${UNITS[lost.unit].label} and ${lost.rate} you flew off.`}{fastest?.unit === "scaled" ? " The deliveries and the model were the same each time." : " Try the scaled inputs with a larger step."}</p>
          <p className="pg-takeaway">If training crawls or explodes, look at the step size and at the size of your inputs before you change the model.</p>
        </div>
      )}
      <PgSources links={[{ title: "Machine Learning Crash Course", href: "https://developers.google.com/machine-learning/crash-course" }, { title: "Dive into Deep Learning", href: "https://d2l.ai/" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlgd-map { width: 100%; max-width: 560px; margin: 0 auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.mlgd-map text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.mlgd-map .ring { fill: none; stroke: var(--line); stroke-width: 1.2; }
.mlgd-map .path { fill: none; stroke: var(--accent); stroke-width: 1.5; }
.mlgd-map .step { fill: var(--accent); }
.mlgd-map .goal { stroke: var(--good); stroke-width: 2.5; }
.mlgd-map .you { fill: var(--pain); }
.mlgd-now { margin: 0; display: flex; flex-wrap: wrap; gap: 2px 14px; padding: 6px 10px; border-left: 3px solid var(--line); font-size: .9rem; }
.mlgd-now.ok { border-left-color: var(--good); background: var(--good-bg); }
.mlgd-now.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.mlgd-runs { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 4px; }
.mlgd-runs li { display: flex; flex-wrap: wrap; gap: 2px 12px; padding: 2px 8px; border-left: 3px solid var(--line); font-size: .85rem; }
.mlgd-runs li.ok { border-left-color: var(--good); }
.mlgd-runs li.bad { border-left-color: var(--pain); }
`;
