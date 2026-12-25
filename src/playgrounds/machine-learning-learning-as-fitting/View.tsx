"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BASE, LOSSES, ODD, PER_KM, best, error, init, normalMiss, points, predict, step, type Loss } from "./model";

const W = 340, H = 220, L = 30, B = 24, KM = 9, MIN = 150;
const X = (km: number) => L + (km / KM) * (W - L - 8), Y = (min: number) => H - B - (Math.max(0, Math.min(MIN, min)) / MIN) * (H - B - 8);

export default function Fitting() {
  const { state: s, dispatch } = useModel(step, init);
  const pts = points(s.odd), now = error(s.line, pts, s.loss), low = error(best(pts, s.loss), pts, s.loss);
  const at = predict(s.line, 8), done = now <= low + 1e-9;
  return (
    <PgFrame title="Two knobs and an error" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Ten deliveries lie close to a line. One more took 140 minutes because of a flat tyre. You fit the line again with squared error. What does it promise for a normal trip of 8 km, which takes about 50 minutes?"
        options={[{ value: "52", label: "about 52" }, { value: "60", label: "about 60" }, { value: "75", label: "about 75" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.fitted.includes("squared+odd")} answer="75"
        explain="One miss of 80 minutes counts 6,400. That is more than ten misses of 20. The line gives up on the normal trips to come closer to the odd one." />

      <svg viewBox={`0 0 ${W} ${H}`} className="mlfit-plot" role="img" aria-label={`Deliveries by distance and minutes. The line starts at ${s.line.base} minutes and adds ${s.line.perKm} per km.`}>
        {[0, 50, 100, 150].map((m) => <g key={m}><line x1={L} x2={W - 8} y1={Y(m)} y2={Y(m)} className="grid" /><text x={L - 4} y={Y(m) + 3} textAnchor="end">{m}</text></g>)}
        {[0, 2, 4, 6, 8].map((k) => <text key={k} x={X(k)} y={H - 10} textAnchor="middle">{k}{k === 8 ? " km" : ""}</text>)}
        {pts.map((p) => <line key={`m${p.km}`} x1={X(p.km)} x2={X(p.km)} y1={Y(p.min)} y2={Y(predict(s.line, p.km))} className="miss" />)}
        <line x1={X(0)} y1={Y(predict(s.line, 0))} x2={X(KM)} y2={Y(predict(s.line, KM))} className="fit" />
        {pts.map((p) => <circle key={p.km} cx={X(p.km)} cy={Y(p.min)} r={4} className={p === ODD ? "odd" : "dot"} />)}
      </svg>

      <div className="pg-grid">
        <div className="pg-card">
          <label className="mlfit-knob"><span>Minutes before the trip starts <b>{s.line.base}</b></span>
            <input type="range" {...BASE} value={s.line.base} onChange={(e) => dispatch({ type: "base", value: +e.target.value })} /></label>
          <label className="mlfit-knob"><span>Minutes for each km <b>{s.line.perKm}</b></span>
            <input type="range" {...PER_KM} value={s.line.perKm} onChange={(e) => dispatch({ type: "perKm", value: +e.target.value })} /></label>
          <div className="pg-actions">
            <button className="pg-btn primary" onClick={() => dispatch({ type: "fit" })}>Find the best setting</button>
            <button className="pg-btn" aria-pressed={s.odd} onClick={() => dispatch({ type: "odd" })}>{s.odd ? "Take the flat tyre out" : "Add the flat tyre"}</button>
          </div>
        </div>
        <div className="pg-card">
          <span className="label">How is a miss counted?</span>
          <PgChoice<Loss> label="Loss" value={s.loss} options={(Object.keys(LOSSES) as Loss[]).map((value) => ({ value, label: LOSSES[value].label }))} onChange={(value) => dispatch({ type: "loss", value })} />
          <p className="pg-note">{LOSSES[s.loss].note}</p>
          <p className={"mlfit-err" + (done ? " ok" : "")} aria-live="polite">Average error <b>{now.toFixed(1)}</b><small>{done ? "the lowest you can get" : `lowest possible: ${low.toFixed(1)}`}</small></p>
        </div>
      </div>

      {(s.fitted.length > 0 || s.moves > 3) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your forecast</span>
          <p>Your line says {s.line.base} + {s.line.perKm} per km, so 8 km takes {at} minutes. On the ten normal deliveries it is {normalMiss(s.line).toFixed(1)} minutes off on average.{s.odd && s.fitted.includes("squared+odd") && s.fitted.includes("absolute+odd") && " With the flat tyre in the data, squared error is 10.1 minutes off and absolute error 3.4."}</p>
          <p className="pg-takeaway">Learning means turning the knobs until the error is small. You decide what counts as error, and that decides which line wins.</p>
        </div>
      )}
      <PgSources links={[{ title: "Machine Learning Crash Course", href: "https://developers.google.com/machine-learning/crash-course" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlfit-plot { width: 100%; max-width: 560px; margin: 0 auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.mlfit-plot text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.mlfit-plot .grid { stroke: var(--grid); }
.mlfit-plot .miss { stroke: var(--pain); stroke-width: 1.5; stroke-dasharray: 3 2; }
.mlfit-plot .fit { stroke: var(--accent); stroke-width: 2.5; }
.mlfit-plot .dot { fill: var(--ink); }
.mlfit-plot .odd { fill: var(--pain); }
.mlfit-knob { display: grid; gap: 4px; font-size: .9rem; }
.mlfit-knob span { display: flex; justify-content: space-between; gap: 8px; }
.mlfit-knob b { font-family: var(--f-code); }
.mlfit-knob input { width: 100%; accent-color: var(--accent); }
.mlfit-err { margin: 0; display: grid; gap: 2px; padding: 6px 10px; border-left: 3px solid var(--pain); }
.mlfit-err.ok { border-left-color: var(--good); }
.mlfit-err b { font-family: var(--f-code); font-size: 1.2rem; }
.mlfit-err small { color: var(--ink-2); }
`;
