"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHORES, HOURS, KINDS, MONTHS, NEVER, init, isDone, share, step, toilNow, total, type State, type Work } from "./model";

const num = (n: number) => Math.round(n).toLocaleString("en");

/** One column per month: toil at the bottom by kind, free hours on top. */
function Year({ s }: { s: State }) {
  const W = 600, H = 210, L = 40, T = 12, B = 178, max = 760, bw = (W - L - 6) / MONTHS;
  const y = (h: number) => B - (Math.min(h, max) / max) * (B - T);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="toil-chart" role="img" aria-label={`Hours of toil in each month so far: ${s.history.map((m) => `${share(m.total)}%`).join(", ")} of the team's time.`}>
      {s.history.map((m, i) => {
        let from = 0;
        return <g key={m.n}>
          <rect x={L + i * bw + 3} y={y(HOURS)} width={bw - 6} height={B - y(HOURS)} className={m.work === "features" ? "toil-free" : "toil-proj"} />
          {KINDS.map((c, k) => { const a = from, b = from + m.toil[c]; from = b; return <rect key={c} x={L + i * bw + 3} y={y(b)} width={bw - 6} height={Math.max(0, y(a) - y(b))} className={`toil-k${k}`} />; })}
          {m.finished.length > 0 && <text x={L + (i + 0.5) * bw} y={y(HOURS) + 14} textAnchor="middle" className="toil-tick">✓</text>}
        </g>;
      })}
      <line x1={L} x2={W - 6} y1={y(HOURS)} y2={y(HOURS)} className="toil-all" /><text x={L - 4} y={y(HOURS) + 4} textAnchor="end">all</text>
      <line x1={L} x2={W - 6} y1={y(HOURS / 2)} y2={y(HOURS / 2)} className="toil-half" /><text x={L - 4} y={y(HOURS / 2) + 4} textAnchor="end">half</text>
      {Array.from({ length: MONTHS }, (_, i) => <text key={i} x={L + (i + 0.5) * bw} y={H - 12} textAnchor="middle" className={i < s.month ? "" : "toil-dim"}>{i + 1}</text>)}
    </svg>
  );
}

export default function ToilPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const over = s.month >= MONTHS, now = toilNow(s), sum = total(now), free = Math.max(0, HOURS - sum);
  const removed = KINDS.filter((c) => isDone(s, c));
  const first = s.history.find((m) => m.work !== "features")?.n;
  const works: Work[] = ["features", ...KINDS];
  return (
    <PgFrame title="A year in a team of four" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Chores take 47% of the team's time today. The service grows 8% a month, and the team spends every free hour on features. How much time do the chores take in month 12?"
        options={[{ value: "half", label: "Still about half" }, { value: "most", label: "About 70%" }, { value: "all", label: "More than all of it" }]}
        value={s.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={s.started} answer="all"
        explain="109%. The chores grow with the service and the team does not. Each month leaves fewer free hours, and in the end there are none." />
      <div className="pg-card">
        <span className="label">{over ? "The year is over" : `Month ${s.month + 1}: ${num(sum)} hours of chores, ${num(free)} hours free`}</span>
        <p className="pg-note">{over ? "Look at the result below, or play the year again." : "Where do the free hours go?"}</p>
        <div className="toil-work" role="radiogroup" aria-label="Where the free hours go">
          {works.map((w) => {
            const done = w !== "features" && isDone(s, w), k = w === "features" ? -1 : KINDS.indexOf(w);
            return (
              <button key={w} role="radio" aria-checked={s.work === w} disabled={done || over} onClick={() => dispatch({ type: "work", work: w })}>
                <b>{w === "features" ? "Features" : CHORES[w].project}</b>
                <span>{w === "features" ? "ship what users asked for" : <><i className={`toil-k${k}`} />{CHORES[w].name}: {num(now[w])} h a month. {done ? "Done." : `Project: ${num(s.done[w])} of ${CHORES[w].cost} h`}</>}</span>
              </button>
            );
          })}
        </div>
        <div className="pg-actions">
          {over ? <PgButton primary onClick={() => dispatch({ type: "again" })}>Play the year again</PgButton> : <>
            <PgButton primary onClick={() => dispatch({ type: "next", months: 1 })}>Next month</PgButton>
            <PgButton onClick={() => dispatch({ type: "next", months: 3 })}>Next 3 months</PgButton>
          </>}
        </div>
      </div>
      <div className="pg-card">
        <span className="label">Hours of the team, month by month</span>
        <Year s={s} />
        <span className="toil-legend">{KINDS.map((c, k) => <span key={c}><i className={`toil-k${k}`} />{CHORES[c].name}</span>)}<span><i className="toil-proj" />project</span><span><i className="toil-free" />features</span></span>
        <dl className="pg-stats">
          <div className={share(sum) > 50 ? "bad" : ""}><dt>Chores now</dt><dd>{share(sum)}%</dd></div>
          <div><dt>Services</dt><dd>{Math.round(40 * 1.08 ** s.month)}</dd></div>
          <div><dt>Feature hours</dt><dd>{num(s.features)}</dd></div>
          <div><dt>Features only</dt><dd>{num(NEVER.history.slice(0, s.month).reduce((n, m) => n + m.features, 0))}</dd></div>
        </dl>
      </div>
      {over && <div className="pg-result" aria-live="polite">
        <span className="label">Your year</span>
        <p>You had {num(s.features)} hours for features. A year of features only gives {num(NEVER.features)}. {removed.length ? `You removed ${removed.length} of 4 chores.` : "You removed no chore."}</p>
        <p className="pg-takeaway">{s.features > NEVER.features * 1.5
          ? "Removing chores first gave you more time for features, and not less. The hours came back every month, and more of them each time the service grew."
          : first && !removed.length ? `You began in month ${first}, and it was too late. The free hours ran out before the project was done. This is why teams keep time for it while they still have some.`
          : first ? `You began in month ${first}. The later you start, the fewer months are left to earn the hours back. Try it from month 1.`
          : "Every hour went to features, and the chores still won. Try the certificate job in the first month."}</p>
      </div>}
      <PgSources links={[{ title: "the SRE book on eliminating toil", href: "https://sre.google/sre-book/eliminating-toil/" }, { title: "the xkcd chart Is It Worth the Time?", href: "https://xkcd.com/1205/" }]} />
    </PgFrame>
  );
}

const CSS = `
.toil-work { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); gap: 6px; }
.toil-work button { text-align: left; display: grid; gap: 2px; padding: 7px 10px; border: 1px solid var(--line); background: var(--surface); font-size: .9rem; }
.toil-work button span { font-size: .82rem; color: var(--ink-2); }
.toil-work button[aria-checked="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.toil-work button:disabled { opacity: .55; cursor: default; }
.toil-work i, .toil-legend i { display: inline-block; width: 10px; height: 10px; margin-right: 5px; border: 1px solid var(--line); }
.toil-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.toil-chart text { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); } .toil-chart .toil-dim { opacity: .45; }
.toil-chart text.toil-tick { fill: var(--ink); font-size: 14px; }
.toil-k0 { fill: var(--pain); background: var(--pain); } .toil-k1 { fill: var(--pain); background: var(--pain); opacity: .72; }
.toil-k2 { fill: var(--pain); background: var(--pain); opacity: .48; } .toil-k3 { fill: var(--pain); background: var(--pain); opacity: .28; }
.toil-free { fill: var(--good-bg); background: var(--good-bg); } .toil-proj { fill: var(--accent); background: var(--accent); }
.toil-all { stroke: var(--ink); } .toil-half { stroke: var(--ink); stroke-dasharray: 4 4; }
.toil-legend { display: flex; flex-wrap: wrap; gap: 2px 12px; font-size: .82rem; color: var(--ink-2); }
@media (max-width: 560px) { .toil-chart text { font-size: 16px; } }
`;
