"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CASES, GUESS, SEALED, TRIES, init, now, pct, step, type Cases, type Tries } from "./model";

const W = 340, H = 170, LO = 0.28, HI = 0.8, BASE = H - 24;
const X = (v: number) => 8 + ((Math.max(LO, Math.min(HI, v)) - LO) / (HI - LO)) * (W - 16);

export default function TuningHonestly() {
  const { state: s, dispatch } = useModel(step, init);
  const r = now(s), best = r.scores[r.winner];
  const bins = new Map<number, number>();
  const dots = r.scores.map((v, i) => { const b = Math.round(v * 100); const n = bins.get(b) ?? 0; bins.set(b, n + 1); return { b, n, i }; });
  const tall = Math.max(...bins.values()), gap = Math.min(7, (BASE - 26) / tall), size = Math.max(0.8, Math.min(5, gap - 0.6));
  const top = dots.find((d) => d.i === r.winner)!;
  const many = s.wins.filter((w) => w.tries >= 10), n = s.tries.toLocaleString("en-US");
  return (
    <PgFrame title="The best of many guessers" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="100 settings of a model try to say which customers will renew. In truth each one only tosses a coin. You keep the one with the best score, about 58%. What will it score on new customers?"
        options={[{ value: "58", label: "about 58%" }, { value: "54", label: "about 54%" }, { value: "50", label: "about 50%" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.revealed} answer="50"
        explain="The winner was a coin like all the others. It had the luckiest tosses on these customers, and that luck does not come along to the next ones." />

      <div className="pg-req">
        <span className="label">Settings you try</span>
        <PgChoice label="Settings you try" value={String(s.tries)} options={TRIES.map((v) => ({ value: String(v), label: v.toLocaleString("en-US") }))} onChange={(v) => dispatch({ type: "tries", value: +v as Tries })} />
        <span className="label">Customers each score is counted on</span>
        <PgChoice label="Customers each score is counted on" value={String(s.cases)} options={CASES.map((v) => ({ value: String(v), label: v === 50 ? "50" : v === 200 ? "200, one split" : "2,000, ten splits in turn" }))} onChange={(v) => dispatch({ type: "cases", value: +v as Cases })} />
        <label className="mlth-check"><input type="checkbox" checked={s.oneIsGood} onChange={() => dispatch({ type: "good" })} /> One setting is really good (60%)</label>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="mlth-plot" role="img" aria-label={`Scores of ${n} settings. The best has ${pct(best)}.${s.opened ? ` On the sealed set it has ${pct(r.sealed)}.` : ""}`}>
        <line x1={X(GUESS)} x2={X(GUESS)} y1={16} y2={BASE} className="half" /><text x={X(GUESS)} y={11} textAnchor="middle">a coin</text>
        <line x1={4} x2={W - 4} y1={BASE} y2={BASE} className="axis" />
        {[0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((v) => <text key={v} x={X(v)} y={H - 10} textAnchor={v === 0.8 ? "end" : "middle"}>{Math.round(v * 100)}%</text>)}
        {dots.map((d) => <rect key={d.i} x={X(d.b / 100) - size / 2} y={BASE - 2 - d.n * gap - size} width={size} height={size} className={d.i === r.real ? "real" : "dot"} />)}
        <circle cx={X(top.b / 100)} cy={BASE - 2 - top.n * gap - size / 2} r={6} className="win" />
        <text x={X(top.b / 100)} y={BASE - 14 - top.n * gap - size / 2} textAnchor="middle" className="winner">best</text>
        {s.opened && <g className="sealed"><path d={`M${X(r.sealed)} ${BASE + 1}l5 8h-10z`} /></g>}
      </svg>
      <p className="mlth-key"><span>one setting</span>{s.oneIsGood && <span className="real">the good one</span>}{s.opened && <span className="sealed">the winner on the sealed set</span>}</p>

      <dl className="mlth-two" aria-live="polite">
        <div><dt>Best of {n}</dt><dd>{pct(best)}</dd></div>
        <div className={s.opened && best - r.sealed > 0.03 ? "bad" : ""}><dt>Same setting, {SEALED.toLocaleString("en-US")} sealed customers</dt><dd>{s.opened ? pct(r.sealed) : "sealed"}</dd></div>
      </dl>
      <div className="pg-actions">
        <PgButton primary disabled={s.opened} onClick={() => dispatch({ type: "open" })}>Open the sealed set</PgButton>
        <PgButton onClick={() => dispatch({ type: "again" })}>Repeat with other customers</PgButton>
      </div>

      {s.opened && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your winner</span>
          <p>You tried {n} {s.tries === 1 ? "setting" : "settings"} on {s.cases.toLocaleString("en-US")} customers. The best had {pct(best)}, and on sealed customers it had {pct(r.sealed)}. {s.oneIsGood ? (r.winner === r.real ? "You found the good one." : "It is not the good one. A lucky coin beat it.") : best - r.sealed > 0.03 ? `${((best - r.sealed) * 100).toFixed(1)} points were luck.` : "The two are close, as luck had little room."}</p>
          {many.length > 1 && <p>So far, picking from ten or more: {many.map((w) => `${pct(w.best)} became ${pct(w.sealed)}`).join(", ")}.</p>}
          <p className="pg-takeaway">Use the best score to choose. Never report it. The number to report comes from data that had no say in the choice.</p>
        </div>
      )}
      <PgSources links={[{ title: "the scikit-learn guide to cross-validation", href: "https://scikit-learn.org/stable/modules/cross_validation.html" }, { title: "An Introduction to Statistical Learning", href: "https://www.statlearning.com/" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlth-check { display: flex; gap: 8px; align-items: center; font-size: .92rem; }
.mlth-plot { width: 100%; max-width: 560px; margin: 0 auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.mlth-plot text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.mlth-plot .axis { stroke: var(--line); }
.mlth-plot .half { stroke: var(--ink-2); stroke-dasharray: 3 3; }
.mlth-plot .dot { fill: var(--ink-2); }
.mlth-plot .real { fill: var(--good); }
.mlth-plot .win { fill: none; stroke: var(--accent); stroke-width: 2; }
.mlth-plot .winner { fill: var(--accent); font-weight: 700; }
.mlth-plot .sealed { fill: var(--pain); }
.mlth-key { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; }
.mlth-key span { border-left: 10px solid var(--ink-2); padding-left: 5px; }
.mlth-key .real { border-color: var(--good); }
.mlth-key .sealed { border-color: var(--pain); }
.mlth-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; margin: 0; }
.mlth-two div { border: 1px solid var(--line); padding: 6px 8px; background: var(--bg); }
.mlth-two dt { font-size: .8rem; color: var(--ink-2); }
.mlth-two dd { margin: 0; font-family: var(--f-code); font-size: 1.2rem; font-weight: 600; }
.mlth-two .bad dd { color: var(--pain); }
`;
