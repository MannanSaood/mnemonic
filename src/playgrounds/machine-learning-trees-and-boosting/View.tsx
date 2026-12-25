"use client";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AVERAGE, FRESH, MAX, TRAIN, bestCount, clock, forecast, init, leftOver, step } from "./model";

const W = 340, H = 180, H2 = 84, H3 = 110, L = 26, R = 6;
const X = (h: number) => L + (h / 24) * (W - L - R), Y = (v: number) => H - 18 - (Math.max(0, Math.min(85, v)) / 85) * (H - 26);
const Z = (v: number) => H2 / 2 - (Math.max(-50, Math.min(50, v)) / 50) * (H2 / 2 - 4);
const NX = (n: number) => L + (Math.log(n) / Math.log(MAX)) * (W - L - R), NY = (v: number) => H3 - 18 - (Math.min(20, v) / 20) * (H3 - 26);
const TICKS = [1, 3, 10, 30, 100, 400];

export default function Trees() {
  const { state: s, dispatch } = useModel(step, init);
  const n = s.trees.length, now = s.scores[n - 1], best = bestCount(s.scores), t = s.trees[0], left = leftOver(s.trees);
  // The forecast is a staircase: one value between two neighbouring cuts.
  const cuts = [0, ...[...new Set(s.trees.map((x) => x.cut))].sort((a, b) => a - b), 24];
  const stairs = cuts.slice(1).map((c, i) => { const y = Y(forecast(s.trees, (cuts[i] + c) / 2)).toFixed(1); return `${X(cuts[i]).toFixed(1)} ${y}L${X(c).toFixed(1)} ${y}`; }).join("L");
  const line = (k: "train" | "fresh") => s.scores.map((v, i) => `${NX(i + 1).toFixed(1)},${NY(v[k]).toFixed(1)}`).join(" ");
  return (
    <PgFrame title="A forecast made of questions" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Every tree is one question with two answers. You add tree after tree, and each repairs a part of what is still wrong. What happens to the error on new days?"
        options={[{ value: "down", label: "It keeps falling" }, { value: "flat", label: "It falls, then stays" }, { value: "up", label: "It falls, then rises" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={n >= 100} answer="up"
        explain="At first the leftovers show the lunch and evening peaks, and these come back every day. Later only noise is left, and the trees learn that too." />

      <div className="pg-req">
        <span className="label">1 · The first question</span>
        <label className="mltb-slide"><span>Is it before <b>{clock(s.cut)}</b>?</span>
          <input type="range" min={0.5} max={23.5} step={0.25} value={s.cut} aria-valuetext={clock(s.cut)} onChange={(e) => dispatch({ type: "cut", value: +e.target.value })} /></label>
        <p className="mltb-ask"><span>yes: <b>{Math.round(AVERAGE + t.low)}</b> orders a minute</span><span>no: <b>{Math.round(AVERAGE + t.high)}</b> orders a minute</span></p>
        <div className="pg-actions"><button className="pg-btn" onClick={() => dispatch({ type: "best" })}>Find the best question</button></div>
        <span className="label">2 · Small trees that repair the rest</span>
        <div className="pg-actions">
          {[1, 10, 100].map((k) => <button key={k} className={"pg-btn" + (k === 1 ? " primary" : "")} disabled={n >= MAX} onClick={() => dispatch({ type: "add", n: k })}>+ {k} {k === 1 ? "tree" : "trees"}</button>)}
          <span className="mltb-n">{n} {n === 1 ? "tree" : "trees"}</span>
        </div>
      </div>

      <div className="mltb-plots">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Orders per minute over a day and the forecast of ${n} trees.`}>
          {[0, 40, 80].map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className="grid" /><text x={L - 4} y={Y(v) + 3} textAnchor="end">{v}</text></g>)}
          {[0, 6, 12, 18, 24].map((h) => <text key={h} x={X(h)} y={H - 5} textAnchor={h === 24 ? "end" : "middle"}>{h}:00</text>)}
          {FRESH.map((p) => <circle key={p.x} cx={X(p.x)} cy={Y(p.y)} r={1.8} className="fresh" />)}
          <path d={`M${stairs}`} className="fit" />
          {TRAIN.map((p) => <circle key={p.x} cx={X(p.x)} cy={Y(p.y)} r={2.8} className="known" />)}
        </svg>
        <span className="label">What is still wrong, and the next tree learns</span>
        <svg viewBox={`0 0 ${W} ${H2}`} role="img" aria-label="Errors that are left on the known day">
          <line x1={L} x2={W - R} y1={H2 / 2} y2={H2 / 2} className="zero" />
          {TRAIN.map((p, i) => <line key={p.x} x1={X(p.x)} x2={X(p.x)} y1={H2 / 2} y2={Z(left[i])} className="left" />)}
        </svg>
        <span className="label">Miss by number of trees</span>
        <svg viewBox={`0 0 ${W} ${H3}`} role="img" aria-label={`Miss ${now.train.toFixed(1)} on the known day and ${now.fresh.toFixed(1)} on new days after ${n} trees.`}>
          {[0, 10, 20].map((v) => <text key={v} x={L - 4} y={NY(v) + 3} textAnchor="end">{v}</text>)}
          {TICKS.map((k) => <text key={k} x={NX(k)} y={H3 - 4} textAnchor={k === MAX ? "end" : "middle"}>{k}</text>)}
          <polyline points={line("train")} className="t" /><polyline points={line("fresh")} className="f" />
          <circle cx={NX(n)} cy={NY(now.train)} r={3} className="known" /><circle cx={NX(n)} cy={NY(now.fresh)} r={3} className="new" />
        </svg>
        <p className="mltb-key" aria-live="polite"><span>known day <b>{now.train.toFixed(1)}</b></span><span className="f">new days <b>{now.fresh.toFixed(1)}</b></span></p>
      </div>

      {n >= 3 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your forecast</span>
          <p>Your first question was “before {clock(s.cut)}?” and missed new days by {s.scores[0].fresh.toFixed(1)} orders. With {n} trees it is {now.fresh.toFixed(1)}.{best < n ? ` It was best with ${best} ${best === 1 ? "tree" : "trees"}, at ${s.scores[best - 1].fresh.toFixed(1)}. The trees after that made the known day better and new days worse.` : " It is still falling. Add more."}</p>
          <p className="pg-takeaway">Each tree is weak and learns what the others got wrong. Stop when the error on new data stops falling.</p>
        </div>
      )}
      <PgSources links={[{ title: "scikit-learn on ensembles", href: "https://scikit-learn.org/stable/modules/ensemble.html" }]} />
    </PgFrame>
  );
}

const CSS = `
.mltb-slide { display: grid; gap: 2px; }
.mltb-slide b, .mltb-ask b, .mltb-n { font-family: var(--f-code); }
.mltb-slide input { width: 100%; margin: 0; accent-color: var(--accent); }
.mltb-ask { display: flex; flex-wrap: wrap; gap: 4px 18px; font-size: .92rem; }
.mltb-n { align-self: center; font-size: .9rem; }
.mltb-plots { display: grid; gap: 6px; width: 100%; max-width: 560px; margin: 0 auto; }
.mltb-plots svg { width: 100%; display: block; border: 1px solid var(--line); background: var(--surface); }
.mltb-plots text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.mltb-plots .grid { stroke: var(--grid); }
.mltb-plots .zero { stroke: var(--line); }
.mltb-plots .fit { fill: none; stroke: var(--accent); stroke-width: 2.2; }
.mltb-plots .known { fill: var(--ink); }
.mltb-plots .fresh { fill: var(--pain); opacity: .5; }
.mltb-plots .new { fill: var(--pain); }
.mltb-plots .left { stroke: var(--ink-2); stroke-width: 3; }
.mltb-plots polyline { fill: none; stroke-width: 1.8; }
.mltb-plots .t { stroke: var(--ink); }
.mltb-plots .f { stroke: var(--pain); }
.mltb-key { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: .88rem; }
.mltb-key span { border-left: 10px solid var(--ink); padding-left: 6px; }
.mltb-key .f { border-color: var(--pain); }
.mltb-key b { font-family: var(--f-code); }
`;
