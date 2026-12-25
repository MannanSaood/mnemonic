"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AMOUNT, LOANS, LOST, NONE, bins, budget, euro, init, step, topHits, type Fault } from "./model";

const W = 300, H = 270, L = 34, B = 30, T = 8;
const X = (p: number) => L + p * (W - L - 10), Y = (p: number) => H - B - p * (H - B - T);
const pc = (v: number) => `${Math.round(v * 100)}%`;

export default function TrustTheChance() {
  const { state: s, dispatch } = useModel(step, init);
  const rows = bins(s.fault, s.fix), plan = budget(s.fault, s.fix), before = budget(s.fault, NONE), most = Math.max(before, LOST, plan);
  const full = rows.filter((b) => b.n >= 20), worst = full.reduce((a, b) => (Math.abs(b.said - b.came) > Math.abs(a.said - a.came) ? b : a));
  const ok = Math.abs(plan / LOST - 1) < 0.05;
  return (
    <PgFrame title="Does 80% mean 80%?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="1 loan in 12 fails. The model was trained on a mix with half failed loans, so that it learns them well. For 164 loans it now says 84%. How many of those will fail?"
        options={[{ value: "138", label: "about 138" }, { value: "82", label: "about 82" }, { value: "53", label: "about 53" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.moved} answer="53"
        explain="53 failed, which is 32%. The model learned in a world where every second loan fails, and its forecasts still describe that world." />

      <div className="pg-req">
        <span className="label">What is wrong with the model?</span>
        <PgChoice label="Fault" value={s.fault} options={[{ value: "balanced", label: "trained on half and half" }, { value: "sure", label: "too sure of itself" }]} onChange={(v) => dispatch({ type: "fault", value: v as Fault })} />
      </div>

      <div className="pg-grid">
        <svg viewBox={`0 0 ${W} ${H}`} className="mlcp-plot" role="img" aria-label={`Forecast against outcome in groups. ${full.map((b) => `Said ${pc(b.said)}, came true ${pc(b.came)}`).join(". ")}.`}>
          {[0, 0.5, 1].map((v) => <g key={v}><line x1={L} x2={W - 10} y1={Y(v)} y2={Y(v)} className="grid" /><line y1={T} y2={H - B} x1={X(v)} x2={X(v)} className="grid" /><text x={L - 4} y={Y(v) + 3} textAnchor="end">{pc(v)}</text><text x={X(v)} y={H - B + 12} textAnchor="middle">{pc(v)}</text></g>)}
          <line x1={X(0)} y1={Y(0)} x2={X(1)} y2={Y(1)} className="honest" />
          <text x={X(0.6)} y={Y(0.7)} textAnchor="end">as promised</text>
          <text x={X(0.5)} y={H - 4} textAnchor="middle">the model said</text>
          <text x={10} y={Y(0.5)} textAnchor="middle" transform={`rotate(-90 10 ${Y(0.5)})`}>came true</text>
          {rows.map((b, i) => b.n > 0 && <g key={i} className={b.n < 20 ? "few" : ""}><line x1={X(b.said)} x2={X(b.said)} y1={Y(b.said)} y2={Y(b.came)} className="gap" /><circle cx={X(b.said)} cy={Y(b.came)} r={2.5 + Math.sqrt(b.n) / 7} className="dot" /></g>)}
        </svg>
        <div className="pg-card">
          <label className="mlcp-slide"><span>Shift all forecasts <b>{s.fix.shift.toFixed(1)}</b></span>
            <input type="range" min={-4} max={2} step={0.1} value={s.fix.shift} onChange={(e) => dispatch({ type: "shift", value: +e.target.value })} /></label>
          <label className="mlcp-slide"><span>Pull to the middle <b>× {s.fix.stretch.toFixed(2)}</b></span>
            <input type="range" min={0.2} max={1.5} step={0.05} value={s.fix.stretch} onChange={(e) => dispatch({ type: "stretch", value: +e.target.value })} /></label>
          <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "learn" })}>Learn it from last year</PgButton><PgButton onClick={() => dispatch({ type: "clear" })}>No correction</PgButton></div>
          <small>Bring the dots onto the line. A big dot stands for many loans, a pale one for fewer than 20.</small>
        </div>
      </div>

      <div className="mlcp-money" aria-live="polite">
        <div><span>Set aside for losses</span><i style={{ width: `${(plan / most) * 100}%` }} className={ok ? "good" : "bad"} /><b>{euro(plan)}</b></div>
        <div><span>Really lost</span><i style={{ width: `${(LOST / most) * 100}%` }} /><b>{euro(LOST)}</b></div>
      </div>

      {s.moved && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your correction</span>
          <p>{LOANS.toLocaleString("en-US")} loans of €{AMOUNT.toLocaleString("en-US")}. Without a correction you would set aside {euro(before)}. Now it is {euro(plan)}, and {euro(LOST)} was lost. {ok ? "The budget fits." : `In your worst group the model says ${pc(worst.said)} and ${pc(worst.came)} fail.`}</p>
          <p>Of the 400 loans with the highest forecast, {topHits(s.fault, NONE)} failed before your correction and {topHits(s.fault, s.fix)} after it. The order stayed the same.</p>
          <p className="pg-takeaway">A good order is enough to pick whom to call. As soon as you multiply the chance by money, check that 80% means 80%.</p>
        </div>
      )}
      <PgSources links={[{ title: "the scikit-learn guide to calibration", href: "https://scikit-learn.org/stable/modules/calibration.html" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlcp-plot { width: 100%; max-width: 420px; margin: 0 auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.mlcp-plot text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.mlcp-plot .grid { stroke: var(--grid); }
.mlcp-plot .honest { stroke: var(--ink-2); stroke-dasharray: 4 3; }
.mlcp-plot .gap { stroke: var(--pain); }
.mlcp-plot .dot { fill: var(--accent); }
.mlcp-plot .few { opacity: .35; }
.mlcp-slide { display: grid; gap: 2px; font-size: .92rem; }
.mlcp-slide input { width: 100%; margin: 0; accent-color: var(--accent); }
.mlcp-money { display: grid; gap: 6px; font-size: .9rem; }
.mlcp-money div { display: grid; grid-template-columns: 9.5em minmax(0, 1fr) 5.5em; gap: 8px; align-items: center; }
.mlcp-money i { height: 14px; background: var(--ink-2); }
.mlcp-money i.bad { background: var(--pain); }
.mlcp-money i.good { background: var(--good); }
.mlcp-money b { font-family: var(--f-code); text-align: right; }
`;
