"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LAST, LAYERS, POINTS, STOPS, UNITS, init, revealed, right, score, step, trained, weights, type Layers, type Units } from "./model";

const S = 300, CELLS = 30, R = 1.15;
const X = (v: number) => ((v + R) / (2 * R)) * S, Y = (v: number) => S - X(v);

/** Where a first-layer unit crosses zero: the line along which it bends. */
function fold([a, b, c]: number[]): string | null {
  const pts: string[] = [];
  for (const v of [-R, R]) {
    if (Math.abs(b) > 1e-6) { const y = -(a * v + c) / b; if (Math.abs(y) <= R) pts.push(`${X(v)},${Y(y)}`); }
    if (Math.abs(a) > 1e-6) { const x = -(b * v + c) / a; if (Math.abs(x) <= R) pts.push(`${X(x)},${Y(v)}`); }
  }
  return pts.length >= 2 ? `M${pts[0]}L${pts[1]}` : null;
}

export default function NeuralNetworks() {
  const { state: s, dispatch } = useModel(step, init);
  const kept = trained(s.units, s.layers, s.bend), net = kept[s.stop], good = right(net, s.bend), n = POINTS.length;
  const cells: string[] = [], c = S / CELLS;
  for (let i = 0; i < CELLS; i++) for (let j = 0; j < CELLS; j++) {
    const x = ((i + 0.5) / CELLS) * 2 * R - R, y = ((j + 0.5) / CELLS) * 2 * R - R;
    if (score(net, x, y, s.bend) > 0) cells.push(`M${i * c} ${S - (j + 1) * c}h${c}v${c}h${-c}z`);
  }
  const done = s.stop === LAST;
  return (
    <PgFrame title="Draw a ring with straight lines" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Normal traffic sits in the middle, odd traffic in a ring around it. You stack 4 layers of 6 units and leave out the bend between them. What can this network draw?"
        options={[{ value: "ring", label: "The ring" }, { value: "rough", label: "A rough ring" }, { value: "line", label: "One straight line" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={revealed(s)} answer="line"
        explain="A weighted sum of weighted sums is one weighted sum. All 151 weights together do the work of three, and draw the same line as a single layer." />

      <div className="pg-grid">
        <svg viewBox={`0 0 ${S} ${S}`} className="mlnn-plot" role="img" aria-label={`${good} of ${n} minutes are on the right side.`}>
          <path d={cells.join("")} className="odd-area" />
          {s.bend && net[0].map((w, i) => { const d = fold(w); return d && <path key={i} d={d} className="fold" />; })}
          {POINTS.map((p, i) => p.odd ? <rect key={i} x={X(p.x) - 3} y={Y(p.y) - 3} width={6} height={6} className="odd" /> : <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={3.2} className="normal" />)}
          <text x={S - 4} y={S - 5} textAnchor="end">requests per second →</text><text x={5} y={12}>↑ response size</text>
        </svg>
        <div className="pg-card">
          <span className="label">Units in each layer</span>
          <PgChoice label="Units in each layer" value={String(s.units)} options={UNITS.map((v) => ({ value: String(v), label: String(v) }))} onChange={(v) => dispatch({ type: "units", value: +v as Units })} />
          <span className="label">Hidden layers</span>
          <PgChoice label="Hidden layers" value={String(s.layers)} options={LAYERS.map((v) => ({ value: String(v), label: String(v) }))} onChange={(v) => dispatch({ type: "layers", value: +v as Layers })} />
          <label className="mlnn-check"><input type="checkbox" checked={s.bend} onChange={() => dispatch({ type: "bend" })} /> Bend between the layers</label>
          <label className="mlnn-slide"><span>Training steps <b>{STOPS[s.stop]}</b></span>
            <input type="range" min={0} max={LAST} value={s.stop} aria-valuetext={`${STOPS[s.stop]} steps`} onChange={(e) => dispatch({ type: "stop", value: +e.target.value })} /></label>
          <p className="mlnn-score" aria-live="polite"><b className={good === n ? "good" : ""}>{good}</b> of {n} right, with {weights(net)} weights</p>
          <small>Dots are normal minutes, squares are odd ones. The coloured area is what the network calls odd. {s.bend && "Dashed: where a unit of the first layer bends."}</small>
        </div>
      </div>

      {s.tried.length > 1 && done && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your network</span>
          <p>{s.layers} {s.layers === 1 ? "layer" : "layers"} of {s.units} with{s.bend ? "" : "out"} a bend: {good} of {n} right. {s.bend ? `The same size without the bend gets ${right(trained(s.units, s.layers, false)[LAST], false)}.` : `One plain weighted sum with three weights gets ${right(trained(1, 1, false)[LAST], false)} too.`}</p>
          <p className="pg-takeaway">The strength comes from the bend. Each unit adds one fold, and a few folds enclose a shape that no sum can draw.</p>
        </div>
      )}
      <PgSources links={[{ title: "Dive into Deep Learning", href: "https://d2l.ai/chapter_multilayer-perceptrons/mlp.html" }, { title: "TensorFlow Playground", href: "https://playground.tensorflow.org/" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlnn-plot { width: 100%; max-width: 420px; margin: 0 auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.mlnn-plot text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.mlnn-plot .odd-area { fill: var(--pain-bg); }
.mlnn-plot .odd { fill: var(--pain); }
.mlnn-plot .normal { fill: var(--ink); }
.mlnn-plot .fold { stroke: var(--accent); stroke-width: 1.5; stroke-dasharray: 5 4; }
.mlnn-check { display: flex; gap: 8px; align-items: center; font-size: .95rem; }
.mlnn-slide { display: grid; gap: 2px; font-size: .92rem; }
.mlnn-slide input { width: 100%; margin: 0; accent-color: var(--accent); }
.mlnn-score { margin: 0; }
.mlnn-score b { font-family: var(--f-code); font-size: 1.4rem; color: var(--pain); }
.mlnn-score b.good { color: var(--good); }
`;
