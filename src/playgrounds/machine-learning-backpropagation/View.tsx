"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { KEYS, LOAD, NUDGE, START, STEPS, WANT, backward, forward, init, nudge, num, shown, step, type Key } from "./model";

const W = 360, H = 150;
const RANGE: Record<Key, [number, number]> = { w1: [-1, 3], b1: [-4, 2], w2: [-1, 3], b2: [-1, 4] };

export default function Backpropagation() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const p = forward(s.w), g = backward(s.w), lines = shown(s.w, s.back);
  const top = [
    { x: 4, w: 48, name: "load", value: LOAD, slope: null, at: 9 },
    { x: 78, w: 58, name: "sum", value: p.sum, slope: g.sum, at: 3 },
    { x: 162, w: 52, name: "bend", value: p.bend, slope: g.bend, at: 2 },
    { x: 240, w: 58, name: "forecast", value: p.y, slope: g.y, at: 1 },
    { x: 322, w: 36, name: "loss", value: p.loss, slope: null, at: 9 },
  ];
  const low = [{ k: "w1" as Key, x: 66, at: 4 }, { k: "b1" as Key, x: 112, at: 4 }, { k: "w2" as Key, x: 228, at: 2 }, { k: "b2" as Key, x: 274, at: 2 }];
  const worst = KEYS.reduce((a, b) => (Math.abs(g[b]) > Math.abs(g[a]) ? b : a));
  const high = Math.max(9, ...s.losses), end = s.losses[s.losses.length - 1];
  return (
    <PgFrame title="Whose fault was it?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`At load ${LOAD} the network says ${num(forward(START).y)}, and ${WANT} was measured. Which of its four weights would reduce the error most for a tiny change?`}
        options={[{ value: "w1", label: "w1" }, { value: "b1", label: "b1" }, { value: "w2", label: "w2" }, { value: "b2", label: "b2" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.revealed} answer="w2"
        explain="At the start w2 has the steepest slope, −12. The forecast depends on it directly, and it is multiplied by the 2 that came out of the bend." />

      <svg viewBox={`0 0 ${W} ${H}`} className={"mlbp-graph" + (reduced ? "" : " move")} role="img" aria-label={`Forward: sum ${num(p.sum)}, bend ${num(p.bend)}, forecast ${num(p.y)}, loss ${num(p.loss)}.`}>
        {top.slice(1).map((n, i) => <line key={n.name} x1={top[i].x + top[i].w} x2={n.x} y1={34} y2={34} className={s.back >= Math.min(...[n.at, top[i].at]) && i > 0 ? "lit" : ""} />)}
        {low.map((n) => <line key={n.k} x1={n.x + 20} x2={n.x + 20} y1={88} y2={56} className={s.back >= n.at ? "lit" : ""} />)}
        {top.map((n) => <g key={n.name}><rect x={n.x} y={12} width={n.w} height={44} className={n.name === "bend" && p.sum <= 0 ? "shut" : ""} /><text x={n.x + n.w / 2} y={25} textAnchor="middle">{n.name}</text><text x={n.x + n.w / 2} y={39} textAnchor="middle" className="v">{num(n.value)}</text>
          {n.slope !== null && s.back >= n.at && <text x={n.x + n.w / 2} y={52} textAnchor="middle" className="s">{num(n.slope)}</text>}</g>)}
        {low.map((n) => <g key={n.k}><rect x={n.x} y={88} width={40} height={44} /><text x={n.x + 20} y={101} textAnchor="middle">{n.k}</text><text x={n.x + 20} y={115} textAnchor="middle" className="v">{num(s.w[n.k])}</text>
          {s.back >= n.at && <text x={n.x + 20} y={128} textAnchor="middle" className="s">{num(g[n.k])}</text>}</g>)}
        <text x={4} y={146}>black: value going forward</text><text x={W - 4} y={146} textAnchor="end" className="s">orange: slope coming back</text>
      </svg>

      <div className="pg-actions">
        <PgButton primary disabled={s.back === STEPS} onClick={() => dispatch({ type: "back" })}>{s.back === STEPS ? "All slopes found" : `Walk back, step ${s.back + 1} of ${STEPS}`}</PgButton>
        <PgButton onClick={() => dispatch({ type: "learn", times: 1 })}>Learn one step</PgButton>
        <PgButton onClick={() => dispatch({ type: "learn", times: 20 })}>Learn 20 steps</PgButton>
        <PgButton onClick={() => dispatch({ type: "restart" })}>Old weights</PgButton>
      </div>
      {lines.length > 0 && <ol className="mlbp-lines" aria-live="polite">{lines.map((l, i) => <li key={i}>{l.text}</li>)}</ol>}

      <div className="mlbp-weights">
        {KEYS.map((k) => (
          <div key={k}>
            <label><span>{k} <b>{num(s.w[k])}</b></span>
              <input type="range" min={RANGE[k][0]} max={RANGE[k][1]} step={0.05} value={s.w[k]} onChange={(e) => dispatch({ type: "set", key: k, value: +e.target.value })} /></label>
            {s.checked.includes(k) ? <small aria-live="polite">nudged by {NUDGE}: slope <b>{num(nudge(s.w, k))}</b></small> : <button className="pg-btn" onClick={() => dispatch({ type: "check", key: k })}>Check by a nudge</button>}
          </div>
        ))}
      </div>

      <label className="mlbp-check"><input type="checkbox" checked={s.clear} onChange={() => dispatch({ type: "clear" })} /> Clear the old slopes before each step</label>
      {s.losses.length > 1 && (
        <svg viewBox={`0 0 ${W} 80`} className="mlbp-graph" role="img" aria-label={`Loss after each step, now ${num(end)}`}>
          <text x={4} y={10}>loss after each step</text>
          <polyline points={s.losses.slice(-41).map((v, i, all) => `${8 + (i / Math.max(20, all.length - 1)) * (W - 16)},${72 - (v / high) * 56}`).join(" ")} className={s.clear ? "good" : "bad"} />
        </svg>
      )}

      {s.revealed && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your walk back</span>
          <p>{p.sum <= 0 ? "The bend is shut, so w1 and b1 get a slope of 0. For this measurement they cannot learn." : `The most to blame is ${worst}, with a slope of ${num(g[worst])}.`} {s.losses.length > 1 && `After ${s.losses.length - 1} ${s.losses.length === 2 ? "step" : "steps"} the loss went from ${num(s.losses[0])} to ${num(end)}. ${s.clear ? "" : "The old slopes were added on top each time, so the network keeps running past the goal."}`}</p>
          <p>One walk back gave all 4 slopes. Nudging needs a full pass for each weight: 4 here, and a million for a million weights.</p>
          <p className="pg-takeaway">Start at the error and walk back. At every step, multiply what arrives by the local slope and pass it on.</p>
        </div>
      )}
      <PgSources links={[{ title: "the CS231n notes on backpropagation", href: "https://cs231n.github.io/optimization-2/" }, { title: "micrograd", href: "https://github.com/karpathy/micrograd" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlbp-graph { width: 100%; max-width: 620px; margin: 0 auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.mlbp-graph rect { fill: var(--bg); stroke: var(--line); }
.mlbp-graph rect.shut { stroke: var(--pain); stroke-dasharray: 3 3; }
.mlbp-graph line { stroke: var(--line); stroke-width: 1.5; }
.mlbp-graph line.lit { stroke: var(--pain); stroke-width: 2.5; }
.mlbp-graph.move line { transition: stroke .3s; }
.mlbp-graph text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.mlbp-graph text.v { font-size: 12px; font-weight: 600; fill: var(--ink); }
.mlbp-graph text.s { fill: var(--pain); font-weight: 700; }
.mlbp-graph polyline { fill: none; stroke-width: 2; }
.mlbp-graph .good { stroke: var(--good); }
.mlbp-graph .bad { stroke: var(--pain); }
.mlbp-lines { margin: 0; padding-left: 1.4em; display: grid; gap: 4px; font-size: .95rem; }
.mlbp-weights { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.mlbp-weights > div { border: 1px solid var(--line); background: var(--bg); padding: 6px 8px; display: grid; gap: 4px; align-content: start; }
.mlbp-weights label { display: grid; font-family: var(--f-code); font-size: .85rem; }
.mlbp-weights input { width: 100%; margin: 0; accent-color: var(--accent); }
.mlbp-weights .pg-btn { font-size: .78rem; padding: 3px 6px; }
.mlbp-check { display: flex; gap: 8px; align-items: center; font-size: .95rem; }
@media (max-width: 560px) { .mlbp-weights { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
`;
