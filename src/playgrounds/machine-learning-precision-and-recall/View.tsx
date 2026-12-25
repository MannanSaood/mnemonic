"use client";
import { useMemo } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LINES, N, NEVER, RATES, accuracy, boxes, init, pct, places, precision, recall, step } from "./model";

const SIDE = 100;
const squares = (list: number[], size: number) => list.map((i) => `M${i % SIDE - (size - 1) / 2} ${Math.floor(i / SIDE) - (size - 1) / 2}h${size}v${size}h-${size}z`).join("");

export default function RareAlarms() {
  const { state: s, dispatch } = useModel(step, init);
  const b = boxes(s.rate, s.line), never = s.line >= NEVER, dead = boxes(s.rate, NEVER);
  const big = s.rate >= 100 ? 2.4 : 1;
  const drawn = useMemo(() => { const p = places(boxes(s.rate, s.line)); return { caught: squares(p.caught, big), missed: squares(p.missed, big), alarms: squares(p.alarms, s.rate >= 100 ? 1.4 : 1) }; }, [s.rate, s.line, big]);
  const alarms = b.caught + b.alarms, touched = s.seen.length > 1;
  return (
    <PgFrame title="10,000 disks and an alarm" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A test is right for 99% of the failing disks and for 99% of the healthy ones. 1 disk in 1,000 is failing. An alarm goes off. How likely is it true?"
        options={[{ value: "99", label: "about 99%" }, { value: "50", label: "about 50%" }, { value: "9", label: "about 9%" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.seen.includes("1000")} answer="9"
        explain="Ten disks are failing and are caught. 1% of the 9,990 healthy ones raise an alarm too, and that is 100. So 10 of 110 alarms are true." />

      <div className="pg-req">
        <span className="label">How many disks are failing?</span>
        <PgChoice label="Failing disks" value={String(s.rate)} options={RATES.map((r) => ({ value: String(r), label: `1 in ${r.toLocaleString("en-US")}` }))} onChange={(v) => dispatch({ type: "rate", value: +v as (typeof RATES)[number] })} />
        <label className="mlpr-slide"><span><b>{never ? "Never warn" : "How sure before you warn?"}</b></span>
          <input type="range" min={0} max={LINES} value={Math.min(LINES, s.line)} aria-valuetext={never ? "never" : `${s.line} of 100`} onChange={(e) => dispatch({ type: "line", value: +e.target.value })} />
          <span className="mlpr-ends"><small>warn early</small><small>warn late</small></span></label>
        <div className="pg-actions"><button className="pg-btn" aria-pressed={never} onClick={() => dispatch(never ? { type: "line", value: 50 } : { type: "never" })}>{never ? "● " : ""}Say “all good” to every disk</button></div>
      </div>

      <div className="mlpr-two">
        <svg viewBox={`-1 -1 ${SIDE + 2} ${SIDE + 2}`} role="img" aria-label={`10,000 disks: ${b.caught} failing and caught, ${b.missed} failing and missed, ${b.alarms} healthy with an alarm, ${b.quiet} healthy and quiet.`}>
          <path d={drawn.alarms} className="alarms" /><path d={drawn.missed} className="missed" /><path d={drawn.caught} className="caught" />
        </svg>
        <table className="mlpr-boxes">
          <thead><tr><td /><th scope="col">failing</th><th scope="col">healthy</th></tr></thead>
          <tbody>
            <tr><th scope="row">alarm</th><td className="caught"><b>{b.caught.toLocaleString("en-US")}</b><small>caught</small></td><td className="alarms"><b>{b.alarms.toLocaleString("en-US")}</b><small>false alarm</small></td></tr>
            <tr><th scope="row">quiet</th><td className="missed"><b>{b.missed.toLocaleString("en-US")}</b><small>missed</small></td><td><b>{b.quiet.toLocaleString("en-US")}</b><small>rightly quiet</small></td></tr>
          </tbody>
        </table>
      </div>

      <dl className="mlpr-scores" aria-live="polite">
        <div><dt>Accuracy</dt><dd>{pct(accuracy(b), 1)}</dd><small>right about all {N.toLocaleString("en-US")}</small></div>
        <div className={precision(b) === null || precision(b)! < 0.5 ? "bad" : ""}><dt>Precision</dt><dd>{pct(precision(b))}</dd><small>{alarms ? `${b.caught.toLocaleString("en-US")} of ${alarms.toLocaleString("en-US")} alarms are true` : "there is no alarm"}</small></div>
        <div className={recall(b) < 0.5 ? "bad" : ""}><dt>Recall</dt><dd>{pct(recall(b))}</dd><small>{b.caught.toLocaleString("en-US")} of {(b.caught + b.missed).toLocaleString("en-US")} failing disks caught</small></div>
      </dl>

      {touched && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your alarm</span>
          <p>1 disk in {s.rate.toLocaleString("en-US")} is failing. {never ? `You never warn, so you are ${pct(accuracy(b), 1)} right and catch nothing.` : `You are ${pct(accuracy(b), 1)} right. You catch ${b.caught.toLocaleString("en-US")} of ${(N / s.rate).toLocaleString("en-US")} and swap ${b.alarms.toLocaleString("en-US")} healthy disks. Saying “all good” every time would be ${pct(accuracy(dead), 1)} right.`}</p>
          <p className="pg-takeaway">For a rare event, leave accuracy out of the report. Say how many were caught, and how many alarms were true.</p>
        </div>
      )}
      <PgSources links={[{ title: "Crash Course on accuracy, precision and recall", href: "https://developers.google.com/machine-learning/crash-course/classification/accuracy-precision-recall" }]} />
    </PgFrame>
  );
}

const CSS = `
.mlpr-slide { display: grid; gap: 2px; font-size: .92rem; }
.mlpr-slide input { width: 100%; margin: 0; accent-color: var(--accent); }
.mlpr-ends { display: flex; justify-content: space-between; color: var(--ink-2); }
.mlpr-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; align-items: center; }
.mlpr-two svg { width: 100%; display: block; border: 1px solid var(--line); background: var(--surface-2); }
.mlpr-two .alarms { fill: var(--pain); }
.mlpr-two .caught { fill: var(--good); }
.mlpr-two .missed { fill: var(--ink); }
.mlpr-boxes { border-collapse: collapse; width: 100%; font-size: .85rem; margin: 0; }
.mlpr-boxes th { font-weight: 500; color: var(--ink-2); padding: 3px 6px; text-align: left; }
.mlpr-boxes tbody td { border: 1px solid var(--line); padding: 6px 8px; border-left: 5px solid var(--surface-2); background: var(--surface); }
.mlpr-boxes td b { display: block; font-family: var(--f-code); font-size: 1.05rem; }
.mlpr-boxes td.alarms { border-left-color: var(--pain); }
.mlpr-boxes td.caught { border-left-color: var(--good); }
.mlpr-boxes td.missed { border-left-color: var(--ink); }
.mlpr-boxes small { color: var(--ink-2); }
.mlpr-scores { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 0; }
.mlpr-scores div { border: 1px solid var(--line); padding: 6px 8px; display: grid; gap: 1px; background: var(--bg); }
.mlpr-scores dt { font-size: .82rem; color: var(--ink-2); }
.mlpr-scores dd { margin: 0; font-family: var(--f-code); font-size: 1.2rem; font-weight: 600; }
.mlpr-scores .bad dd { color: var(--pain); }
.mlpr-scores small { color: var(--ink-2); font-size: .74rem; }
@media (max-width: 640px) { .mlpr-two { grid-template-columns: minmax(0, 1fr); } .mlpr-scores { grid-template-columns: minmax(0, 1fr); } }
`;
