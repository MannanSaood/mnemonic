"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { FRESH, MAX_DEGREE, SIZES, TRAIN, at, best, fit, init, step, sweep, type Penalty } from "./model";

const W = 340, H = 200, L = 28, B = 22, MAX = 260, H2 = 120, CAP = 45;
const X = (x: number) => L + x * (W - L - 6), Y = (y: number) => H - B - (Math.max(-40, Math.min(MAX + 40, y)) / MAX) * (H - B - 6);
const DX = (d: number) => L + 8 + (d / MAX_DEGREE) * (W - L - 20), EY = (e: number) => H2 - 18 - (Math.min(CAP, e) / CAP) * (H2 - 26);
const ms = (v: number) => `${v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString("en-US")} ms`;

export default function Overfitting() {
  const { state: s, dispatch } = useModel(step, init);
  const train = TRAIN[s.size], rows = sweep(s.size, s.penalty), now = rows[s.degree], low = best(rows), c = fit(train, s.degree, s.penalty);
  const curve = Array.from({ length: 201 }, (_, i) => `${X(i / 200).toFixed(1)} ${Y(at(c, i / 200)).toFixed(1)}`).join("L");
  const seen = rows.filter((r) => s.visited.includes(r.degree));
  const line = (k: "train" | "fresh") => seen.map((r) => `${DX(r.degree)},${EY(r[k])}`).join(" ");
  const base = sweep(12, 0)[s.degree];
  return (
    <PgFrame title="How free should the curve be?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A curve of degree 11 has 12 numbers to adjust, and there are 12 measurements. It can go through every point. How will it do on new measurements?"
        options={[{ value: "best", label: "Best of all" }, { value: "ok", label: "Like a simple curve" }, { value: "bad", label: "Far worse" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.visited.includes(MAX_DEGREE)} answer="bad"
        explain="It hits all 12 points, including the noise in each. To get from one to the next it has to swing far up and down, and new points lie where it swings." />

      <svg viewBox={`0 0 ${W} ${H}`} className="mlof-plot" role="img" aria-label={`Response time by load, with a curve of degree ${s.degree}. Typical miss ${ms(now.train)} on known points and ${ms(now.fresh)} on new ones.`}>
        {[0, 100, 200].map((v) => <g key={v}><line x1={L} x2={W - 6} y1={Y(v)} y2={Y(v)} className="grid" /><text x={L - 4} y={Y(v) + 3} textAnchor="end">{v}</text></g>)}
        <text x={L} y={H - 8}>0</text><text x={W - 6} y={H - 8} textAnchor="end">1,000 requests per second</text><text x={L + 4} y={12}>ms</text>
        {FRESH.map((p) => <circle key={p.x} cx={X(p.x)} cy={Y(p.y)} r={1.8} className="fresh" />)}
        <path d={`M${curve}`} className="curve" />
        {train.map((p) => <circle key={p.x} cx={X(p.x)} cy={Y(p.y)} r={s.size === 12 ? 4 : 2.6} className="known" />)}
      </svg>
      <p className="mlof-key"><span className="known">measured, used for the fit</span><span className="fresh">measured later</span></p>

      <label className="mlof-slide"><span>Freedom of the curve: degree <b>{s.degree}</b></span>
        <input type="range" min={0} max={MAX_DEGREE} value={s.degree} onChange={(e) => dispatch({ type: "degree", value: +e.target.value })} /></label>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Known measurements</span>
          <PgChoice label="Known measurements" value={String(s.size)} options={SIZES.map((v) => ({ value: String(v), label: String(v) }))} onChange={(v) => dispatch({ type: "size", value: +v as 12 | 60 })} />
          <span className="label">Penalty for large weights</span>
          <PgChoice label="Penalty" value={String(s.penalty)} options={[{ value: "0", label: "none" }, { value: "0.03", label: "small" }, { value: "3", label: "large" }]} onChange={(v) => dispatch({ type: "penalty", value: +v as Penalty })} />
        </div>
        <div className="pg-card">
          <dl className="mlof-miss" aria-live="polite">
            <div><dt>Miss on known points</dt><dd>{ms(now.train)}</dd></div>
            <div className={now.fresh > 2 * now.train + 5 ? "bad" : ""}><dt>Miss on new points</dt><dd>{ms(now.fresh)}</dd></div>
          </dl>
          <svg viewBox={`0 0 ${W} ${H2}`} className="mlof-plot" role="img" aria-label="Both misses for each degree you have tried">
            <polyline points={line("train")} className="t" /><polyline points={line("fresh")} className="f" />
            {seen.map((r) => <g key={r.degree}><circle cx={DX(r.degree)} cy={EY(r.train)} r={3} className="known" /><circle cx={DX(r.degree)} cy={EY(r.fresh)} r={3} className="fresh2" /></g>)}
            {Array.from({ length: MAX_DEGREE + 1 }, (_, d) => <text key={d} x={DX(d)} y={H2 - 4} textAnchor="middle" className={d === s.degree ? "on" : ""}>{d}</text>)}
          </svg>
          <small>Miss for each degree you tried. Orange: new points. Values over {CAP} ms sit at the top.</small>
        </div>
      </div>

      {s.visited.length > 3 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your curves</span>
          <p>Degree {s.degree} misses known points by {ms(now.train)} and new ones by {ms(now.fresh)}. {s.visited.includes(low) ? `The best you found for new points is degree ${low}, with ${ms(rows[low].fresh)}.` : "Somewhere among the degrees you skipped is a better one."}{(s.size !== 12 || s.penalty !== 0) && ` With 12 points and no penalty, the same degree missed new points by ${ms(base.fresh)}.`}</p>
          <p className="pg-takeaway">The error on known points always falls with more freedom, so it cannot tell you when to stop. The gap to new points can.</p>
        </div>
      )}
      <PgSources links={[{ title: "Crash Course on overfitting", href: "https://developers.google.com/machine-learning/crash-course/overfitting/overfitting" }, { title: "An Introduction to Statistical Learning", href: "https://www.statlearning.com/" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlof-plot { width: 100%; max-width: 560px; margin: 0 auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.mlof-plot text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.mlof-plot text.on { fill: var(--accent); font-weight: 700; }
.mlof-plot .grid { stroke: var(--grid); }
.mlof-plot .curve { fill: none; stroke: var(--accent); stroke-width: 2.2; }
.mlof-plot .known { fill: var(--ink); }
.mlof-plot .fresh { fill: var(--pain); opacity: .55; }
.mlof-plot .fresh2 { fill: var(--pain); }
.mlof-plot polyline { fill: none; stroke-width: 1.5; }
.mlof-plot .t { stroke: var(--ink); }
.mlof-plot .f { stroke: var(--pain); }
.mlof-key { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; }
.mlof-key span { border-left: 10px solid var(--ink); padding-left: 5px; }
.mlof-key .fresh { border-color: var(--pain); }
.mlof-slide { display: grid; gap: 2px; font-size: .92rem; }
.mlof-slide input { width: 100%; margin: 0; accent-color: var(--accent); }
.mlof-miss { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; margin: 0; }
.mlof-miss dt { font-size: .8rem; color: var(--ink-2); }
.mlof-miss dd { margin: 0; font-family: var(--f-code); font-size: 1.15rem; font-weight: 600; }
.mlof-miss .bad dd { color: var(--pain); }
`;
