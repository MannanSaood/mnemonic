"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, WIDTH, init, quotient, remainder, step, windows, type Rounding, type Truth } from "./model";

const minus = (n: number) => String(n).replace("-", "−");
const when = (s: number) => (s === 0 ? "at the deploy" : `${Math.abs(s)} s ${s < 0 ? "before" : "after"} it`);

export default function View() {
  const { state: st, dispatch } = useModel(step, init);
  const ws = windows(st), zero = ws.find((w) => w.k === 0)!, top = Math.max(200, ...ws.map((w) => w.shown));
  const q = quotient(st.at, st.rounding), r = remainder(st.at, st.rounding);
  const cut = st.rounding === "cut", wrong = st.before && cut;
  const line = 100 * (st.at + 900) / 1800;
  const lens = [-3, -2, -1, 0, 1, 2].map((k) => {
    const from = cut ? (k > 0 ? k * WIDTH : k === 0 ? -WIDTH : (k - 1) * WIDTH) : k * WIDTH;
    const to = cut && k < 0 ? k * WIDTH : (k + 1) * WIDTH;
    return { k, left: Math.max(from, -900), right: Math.min(to, 900) };
  }).filter((b) => b.right > b.left);
  return (
    <PgFrame title="A jump at the deploy" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="A service has a steady 100 errors every 5 minutes, before and after a deploy. The chart puts each error into window (time − deploy) / 300, and the integer division cuts the fraction off. Someone extends the chart to the 30 minutes before the deploy. What does it show?"
        options={[{ value: "flat", label: "A flat line at 100" }, { value: "double", label: "About 200 at the deploy" }, { value: "dip", label: "A gap at the deploy" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="double"
        explain={<>−120 / 300 is −0.4, and cutting the fraction off gives 0. The five minutes before the deploy therefore land in window 0, together with the five minutes after it.</>}
      />

      <div className="pg-card">
        <span className="label">Errors in each 5-minute window</span>
        <ol className="mfc-chart" aria-label="Errors in each window">
          {ws.map((w) => (
            <li key={w.k} className={w.shown !== w.real ? "bad" : ""}>
              <span className="mfc-n">{w.shown}</span>
              <span className="mfc-track" aria-hidden="true"><i style={{ height: `${(w.shown / top) * 100}%` }} /><b style={{ bottom: `${(w.real / top) * 100}%` }} /></span>
              <span className="mfc-k">{minus(w.k)}</span>
            </li>
          ))}
        </ol>
        <p className="muted">The deploy is where window 0 should start. The thin line is the real number of errors in 5 minutes.</p>
        <div className="mfc-controls">
          <button className={"pg-btn mfc-toggle" + (st.before ? " on" : "")} aria-pressed={st.before} onClick={() => dispatch({ type: "before" })}>{st.before ? "−" : "+"} 30 minutes before the deploy</button>
          <div><span className="label">Division</span>
            <PgChoice<Rounding> label="Division" value={st.rounding} onChange={(value) => dispatch({ type: "rounding", value })} options={[{ value: "cut", label: "Cut the fraction off" }, { value: "down", label: "Round down" }]} /></div>
          <div><span className="label">What the deploy really did</span>
            <PgChoice<Truth> label="What the deploy really did" value={st.truth} onChange={(value) => dispatch({ type: "truth", value })} options={[{ value: "same", label: "Nothing" }, { value: "worse", label: "50% more errors" }, { value: "better", label: "Half the errors" }]} /></div>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">One error under the lens: {when(st.at)}</span>
        <div className="mfc-line" aria-hidden="true">
          {lens.map((b) => <span key={b.k} className={"mfc-box" + (b.k === q ? " on" : "")} style={{ left: `${(b.left + 900) / 18}%`, width: `${(b.right - b.left) / 18}%` }}>{minus(b.k)}</span>)}
          <i style={{ left: `${line}%` }} />
        </div>
        <input className="mfc-range" type="range" min={-900} max={899} step={1} value={st.at} aria-label="Seconds from the deploy" aria-valuetext={`${when(st.at)}, window ${q}`} onChange={(e) => dispatch({ type: "at", value: Number(e.target.value) })} />
        <p className="mfc-eq">{minus(st.at)} = {minus(q)} × {WIDTH} {r < 0 ? "−" : "+"} {Math.abs(r)}</p>
        <p className="muted">{r < 0 ? "The remainder is negative. This is what / and % give in Go, TypeScript (with Math.trunc) and Rust." : st.at < 0 && !cut ? "The remainder says how far into the window the error is. This is what // and % give in Python, and div_euclid and rem_euclid in Rust." : "Both roundings agree here: the number is not below zero, or it is a multiple of 300."}</p>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What this chart says</span>
        <p>{!st.before ? <>Only times after the deploy are counted, so nothing is below zero and both divisions agree.</>
          : wrong ? <><b>Window 0 shows {zero.shown} errors, and the real number is {zero.real}.</b> It covers the seconds {minus(zero.from)} to {zero.to}, which is {zero.to - zero.from + 1} seconds. Every other full window covers 300. {st.truth === "better" ? "The deploy halved the errors, and the chart suggests that it caused some." : st.truth === "worse" ? "The deploy did harm, and the chart exaggerates it." : "Nothing happened, and the chart asks for a rollback."}</>
            : <>Every window covers 300 seconds, so window 0 shows {zero.shown}, the real number. {st.truth === "same" ? "The chart is flat, as it should be." : "The step at the deploy is real."}</>}</p>
        <p className="pg-takeaway">Cutting the fraction off rounds toward zero from both sides, so the window at zero is twice as wide. Round down when numbers can be negative.</p>
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="mfc-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "Why Python's integer division floors (Guido van Rossum)", href: "http://python-history.blogspot.com/2010/08/why-pythons-integer-division-floors.html" },
        { title: "the modular arithmetic visualizer", href: "https://github.com/jasonandmonte/modular-arithmetic-visualizer" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mfc-chart { list-style: none; margin: 0; padding: 0 !important; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 3px; font-family: var(--f-code); font-size: .64rem; font-variant-numeric: tabular-nums; }
.mfc-chart li { margin: 0; display: grid; gap: 3px; justify-items: center; min-width: 0; }
.mfc-track { position: relative; width: 100%; height: 130px; background: var(--grid); }
.mfc-track i { position: absolute; left: 0; right: 0; bottom: 0; background: var(--accent); transition: height .3s var(--ease); }
.mfc-track b { position: absolute; left: 0; right: 0; height: 2px; background: var(--ink); }
.mfc-chart li.bad .mfc-track i { background: var(--pain); }
.mfc-chart li.bad .mfc-n { color: var(--pain); font-weight: 600; }
.mfc-k { color: var(--ink-2); }
.mfc-controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 8px 14px; align-items: end; }
.mfc-controls > div { display: grid; gap: 4px; }
.mfc-toggle.on { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.mfc-line { position: relative; width: 100%; height: 34px; }
.mfc-box { position: absolute; top: 4px; bottom: 4px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); font-family: var(--f-code); font-size: .7rem; display: grid; place-items: center; }
.mfc-box.on { background: var(--hl); border-color: var(--accent); color: var(--ink); }
.mfc-line i { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--pain); }
.mfc-range { width: 100%; margin: 0; accent-color: var(--accent); }
.mfc-eq { margin: 0; font-family: var(--f-code); font-size: .86rem; }
.mfc-list { list-style: none; padding-left: 0 !important; }
.mfc-list li.got { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .mfc-track i { transition: none; } }
`;
