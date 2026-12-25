"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ALARMS, DELAY, MONTHS, NOTHING, first, init, run, step, total, type Alarm, type Change } from "./model";

const W = 360, H = 140, L = 26;
const X = (m: number) => L + 8 + ((m - 1) / (MONTHS - 1)) * (W - L - 18), Y = (p: number) => H - 16 - (p / 0.6) * (H - 26);
const NAMES: Record<Alarm, string> = { inputs: "Inputs: invoice amounts", outputs: "Outputs: share of warnings", answers: `Answers: late or not, ${DELAY} months on` };
const euro = (v: number) => `€${v.toLocaleString("en-US")}`;

export default function Drift() {
  const { state: s, dispatch } = useModel(step, init);
  const all = run(s.change, s.watch), seen = all.slice(0, s.shown), done = s.shown === MONTHS, now = seen[seen.length - 1];
  const known = seen.filter((d) => done || d.m <= s.shown - DELAY), on = ALARMS.filter((a) => s.watch[a]);
  const pts = (v: { m: number; p: number }[]) => v.map((d) => `${X(d.m)},${Y(d.p)}`).join(" ");
  const again = seen.filter((d) => d.retrained), nothing = total(run(s.change, NOTHING));
  return (
    <PgFrame title="Which alarm sees it?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A model guesses which invoices will be paid late. In month 6 customers get short of money. The invoices look the same as before, but more are paid late. Which alarm can ring first?"
        options={[{ value: "inputs", label: "Inputs, at once" }, { value: "outputs", label: "Outputs, at once" }, { value: "answers", label: "Answers, 2 months later" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.revealed} answer="answers"
        explain="The same invoices go in, so the same guesses come out. Only the truth has moved, and it takes 2 months to arrive." />

      <div className="pg-req">
        <span className="label">What happens in the world</span>
        <PgChoice label="What happens" value={s.change} options={[{ value: "habits", label: "customers pay later" }, { value: "prices", label: "prices rise" }]} onChange={(v) => dispatch({ type: "change", value: v as Change })} />
        <span className="label">Train again as soon as this alarm rings</span>
        <div className="mldr-watch">{ALARMS.map((a) => <label key={a}><input type="checkbox" checked={s.watch[a]} onChange={() => dispatch({ type: "watch", value: a })} /> {NAMES[a]}</label>)}</div>
        <div className="pg-actions">
          <PgButton primary disabled={done} onClick={() => dispatch({ type: "next", by: 1 })}>Next month</PgButton>
          <PgButton disabled={done} onClick={() => dispatch({ type: "next", by: MONTHS })}>Run to month {MONTHS}</PgButton>
          <PgButton onClick={() => dispatch({ type: "restart" })}>Back to month 5</PgButton>
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H + 58}`} className="mldr-plot" role="img" aria-label={`Month ${s.shown}. The model expects ${Math.round(now.said * 100)}% late invoices.`}>
        {[0, 0.2, 0.4, 0.6].map((p) => <g key={p}><line x1={L} x2={W - 6} y1={Y(p)} y2={Y(p)} className="grid" /><text x={L - 3} y={Y(p) + 3} textAnchor="end">{Math.round(p * 100)}%</text></g>)}
        {again.map((d) => <line key={d.m} x1={X(d.m)} x2={X(d.m)} y1={Y(0.6)} y2={Y(0)} className="again" />)}
        <polyline points={pts(known.map((d) => ({ m: d.m, p: d.late })))} className="late" />
        <polyline points={pts(seen.map((d) => ({ m: d.m, p: d.said })))} className="said" />
        {!done && <rect x={X(s.shown - DELAY) + 4} y={Y(0.6)} width={X(s.shown) - X(s.shown - DELAY)} height={Y(0) - Y(0.6)} className="unknown" />}
        {Array.from({ length: MONTHS }, (_, i) => <text key={i} x={X(i + 1)} y={H - 4} textAnchor="middle">{i + 1}</text>)}
        {ALARMS.map((a, r) => <g key={a}>
          <text x={2} y={H + 15 + r * 16}>{a === "inputs" ? "in" : a === "outputs" ? "out" : "ans"}</text>
          {all.map((d) => <rect key={d.m} x={X(d.m) - 6} y={H + 6 + r * 16} width={12} height={11} className={d.m > s.shown ? "off" : d.rang.includes(a) ? "ring" : "calm"} />)}
        </g>)}
      </svg>
      <p className="mldr-key"><span className="said">the model expects</span><span className="late">really paid late, once known</span><span className="again">trained again</span><span className="ring">alarm rings</span></p>

      {done && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your 18 months</span>
          <p>{on.length === 0 ? `No alarm led to a new training. Wrong calls and missed ones cost ${euro(nothing)}.` : `You trained again ${again.length === 0 ? "never, because your alarm did not ring" : `${again.length} times, first in month ${again[0].m}`}. Wrong calls and missed ones cost ${euro(total(all))}. With no alarm it would be ${euro(nothing)}.`}</p>
          <p>{s.change === "habits" ? `Here inputs and outputs stay silent for good. The answers ring in month ${first("habits", "answers")}.` : `Here the inputs ring in month ${first("prices", "inputs")} and the answers in month ${first("prices", "answers")}.`} Try the other change as well.</p>
          <p className="pg-takeaway">Watch all three. Inputs and outputs warn early and miss some changes. The answers miss nothing and come late.</p>
        </div>
      )}
      <p className="pg-note">A small simulation: {MONTHS} months with 600 invented invoices each. The model is trained in your browser. A phone call costs €5, a late invoice without a call €20.</p>
      <PgSources links={[{ title: "Hidden Technical Debt in Machine Learning Systems", href: "https://papers.nips.cc/paper_files/paper/2015/hash/86df7dcfd896fcaf2674f757a2463eba-Abstract.html" }, { title: "Rules of Machine Learning", href: "https://developers.google.com/machine-learning/guides/rules-of-ml" }]} />
    </PgFrame>
  );
}

const CSS = `
.mldr-watch { display: grid; gap: 4px; font-size: .92rem; }
.mldr-watch label { display: flex; gap: 8px; align-items: center; }
.mldr-plot { width: 100%; max-width: 620px; margin: 0 auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.mldr-plot text { font-family: var(--f-code); font-size: 8.5px; fill: var(--ink-2); }
.mldr-plot .grid { stroke: var(--grid); }
.mldr-plot polyline { fill: none; stroke-width: 2.2; }
.mldr-plot .said { stroke: var(--accent); }
.mldr-plot .late { stroke: var(--ink); }
.mldr-plot .again { stroke: var(--good); stroke-dasharray: 3 3; }
.mldr-plot .unknown { fill: var(--surface-2); opacity: .6; }
.mldr-plot .off { fill: none; stroke: var(--grid); }
.mldr-plot .calm { fill: var(--surface-2); stroke: var(--line); }
.mldr-plot .ring { fill: var(--pain); }
.mldr-key { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; }
.mldr-key span { border-left: 10px solid var(--ink); padding-left: 5px; }
.mldr-key .said { border-color: var(--accent); }
.mldr-key .again { border-color: var(--good); }
.mldr-key .ring { border-color: var(--pain); }
`;
