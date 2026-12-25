"use client";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { GROUPS, RULES, STEPS, chance, fair, init, outcome, people, step, type Group, type Rule } from "./model";

const W = 340, H = 104, BASE = H - 16, BW = (W - 12) / STEPS;
const NAMES: Record<Group, string> = { north: "North", south: "South" };
const RULE: Record<Rule, { name: string; what: string }> = {
  line: { name: "Same line", what: "the same score leads to the same answer" },
  approved: { name: "Same share of loans", what: "of all who apply" },
  good: { name: "Same chance for good payers", what: "of those who would repay" },
};
const pc = (v: number) => `${Math.round(v * 100)}%`;
const euro = (v: number) => `${v < 0 ? "−" : ""}€${Math.abs(Math.round(v / 1000)).toLocaleString("en-US")},000`;

export default function FairForWhom() {
  const { state: s, dispatch } = useModel(step, init);
  const res = { north: outcome("north", s.lines.north, s.same), south: outcome("south", s.lines.south, s.same) }, f = fair(s.lines, s.same);
  const holds = RULES.filter((r) => f[r]), tall = Math.max(...people("north", s.same), ...people("south", s.same));
  const value: Record<Rule, [string, string]> = {
    line: [`${s.lines.north * 5}%`, `${s.lines.south * 5}%`], approved: [pc(res.north.approved), pc(res.south.approved)], good: [pc(res.north.good), pc(res.south.good)],
  };
  return (
    <PgFrame title="Two groups, one score" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The score is honest: of the people with 70%, 70% repay, in both groups. Everyone from 70% up gets a loan. In North, 81% of the good payers get one. And in South, where fewer people repay?"
        options={[{ value: "81", label: "81%, the rule is the same" }, { value: "65", label: "about 65%" }, { value: "50", label: "about 50%" }]}
        value={s.guess} onChange={(v) => dispatch({ type: "guess", value: v })} revealed={s.moved} answer="50"
        explain="50%. More people in South have a low score, and that includes many who would have repaid. The same line turns more of them away." />

      <div className="pg-sides">
        {GROUPS.map((g) => {
          const n = people(g, s.same), line = s.lines[g], r = res[g];
          return (
            <div className="pg-side" key={g}>
              <header><h4>{NAMES[g]}</h4><small>{pc(r.base)} of 1,000 repay</small></header>
              <svg viewBox={`0 0 ${W} ${H}`} className="mlff-plot" role="img" aria-label={`${NAMES[g]}: line at ${line * 5}%, ${pc(r.approved)} get a loan.`}>
                {n.map((v, i) => { const h = (v / tall) * (BASE - 8), ok = h * chance(i); return <g key={i} className={i >= line ? "yes" : "no"}><rect x={6 + i * BW + 1} width={BW - 2} y={BASE - ok} height={ok} className="repay" /><rect x={6 + i * BW + 1} width={BW - 2} y={BASE - h} height={h - ok} className="fail" /></g>; })}
                <line x1={6 + line * BW} x2={6 + line * BW} y1={2} y2={BASE} className="line" />
                <text x={6} y={H - 3}>score 0%</text><text x={W - 6} y={H - 3} textAnchor="end">100%</text>
              </svg>
              <label className="mlff-slide"><span>Line at <b>{line * 5}%</b></span>
                <input type="range" min={0} max={STEPS - 1} value={line} aria-valuetext={`${line * 5}%`} onChange={(e) => dispatch({ type: "line", group: g, value: +e.target.value })} /></label>
            </div>
          );
        })}
      </div>
      <p className="mlff-key"><span className="repay">would repay</span><span className="fail">would not</span><span className="pale">gets no loan</span></p>
      <div className="pg-actions"><button className="pg-btn" onClick={() => dispatch({ type: "both", value: s.lines.north })}>Set South to the line of North</button></div>

      <table className="mlff-rules" aria-live="polite">
        <thead><tr><th scope="col">fair, if this is equal</th><th scope="col">North</th><th scope="col">South</th><td /></tr></thead>
        <tbody>
          {RULES.map((r) => <tr key={r} className={f[r] ? "ok" : "bad"}><th scope="row">{RULE[r].name}<small>{RULE[r].what}</small></th><td>{value[r][0]}</td><td>{value[r][1]}</td><td>{f[r] ? "holds" : "broken"}</td></tr>)}
          <tr className={f.money > 0 ? "ok" : "bad"}><th scope="row">Lender earns<small>€300 for a repaid loan, −€1,000 for a lost one</small></th><td>{euro(res.north.money)}</td><td>{euro(res.south.money)}</td><td>{f.money > 0 ? "holds" : "broken"}</td></tr>
        </tbody>
      </table>
      <p><b>Your task:</b> make all four hold. Shares count as equal when they are at most 3 points apart.</p>
      <label className="mlff-check"><input type="checkbox" checked={s.same} onChange={() => dispatch({ type: "same" })} /> Imagine that people in South repay as often as in North</label>

      {s.moved && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your decision</span>
          <p>Lines at {s.lines.north * 5}% and {s.lines.south * 5}%. {holds.length === 0 ? "None of the three kinds of fairness holds." : `Holds: ${holds.map((r) => RULE[r].name.toLowerCase()).join(", ")}.`} Of the good payers, {value.good[0]} in North and {value.good[1]} in South get a loan. {f.money > 0 ? "" : "The lender loses money, so it will not last."}</p>
          <p>{s.same ? "With the same share of good payers in both groups, one line can satisfy everybody." : `So far you have met ${s.met.length} of the three, at different times. ${s.met.length === 3 ? "They never held together, and no pair of lines makes them." : ""}`}</p>
          <p className="pg-takeaway">When groups differ, fair-sounding rules pull in different directions. No model settles that. People must choose, say why, and show the numbers.</p>
        </div>
      )}
      <p className="pg-note">Both groups and all numbers are invented.</p>
      <PgSources links={[{ title: "Inherent Trade-Offs in the Fair Determination of Risk Scores", href: "https://arxiv.org/abs/1609.05807" }, { title: "Equality of Opportunity in Supervised Learning", href: "https://arxiv.org/abs/1610.02413" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlff-plot { width: 100%; display: block; border: 1px solid var(--line); background: var(--surface); }
.mlff-plot text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.mlff-plot .repay { fill: var(--good); }
.mlff-plot .fail { fill: var(--pain); }
.mlff-plot .no { opacity: .28; }
.mlff-plot .line { stroke: var(--ink); stroke-width: 2; }
.mlff-key { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; }
.mlff-key span { border-left: 10px solid var(--good); padding-left: 5px; }
.mlff-key .fail { border-color: var(--pain); }
.mlff-key .pale { border-color: var(--surface-2); }
.mlff-slide { display: grid; gap: 2px; font-size: .92rem; }
.mlff-slide input { width: 100%; margin: 0; accent-color: var(--accent); }
.mlff-rules { width: 100%; border-collapse: collapse; margin: 0; font-size: .9rem; }
.mlff-rules th, .mlff-rules td { text-align: left; padding: 5px 6px; border-bottom: 1px solid var(--line); font-weight: 400; }
.mlff-rules thead th { color: var(--ink-2); font-size: .78rem; }
.mlff-rules tbody th { font-weight: 600; }
.mlff-rules small { display: block; color: var(--ink-2); font-weight: 400; font-size: .76rem; }
.mlff-rules td { font-family: var(--f-code); font-size: .82rem; }
.mlff-rules .ok td:last-child { color: var(--good); }
.mlff-rules .bad td:last-child { color: var(--pain); }
.mlff-check { display: flex; gap: 8px; align-items: center; font-size: .95rem; }
@media (max-width: 560px) { .pg-sides:has(.mlff-plot) { grid-template-columns: minmax(0, 1fr); } .mlff-rules th, .mlff-rules td { padding: 5px 3px; } }
`;
