"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BLIP, BLIP_AT, CHALLENGES, DEPLOY_AT, HOLDS, LENGTH, LIMIT, OUTAGES, OUTAGE_AT, STEP, WINDOWS,
  challengeDone, init, minutes, num, run, step, takeaway, verdict,
  type Day, type Order, type Result,
} from "./model";

const TOP = 25; // the chart is cut off here
const clock = (t: number) => `${10 + Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const left = (t: number) => `${(t / LENGTH) * 100}%`;

/** The computed value over two hours, what really happened, and when the rule fires. */
function Chart({ r, day }: { r: Result; day: Day }) {
  const line = r.values.map((v, i) => `${i * STEP},${100 - (Math.min(v, TOP) / TOP) * 100}`).join(" ");
  const events = [
    day.deploy && { name: "Deploy", from: DEPLOY_AT, to: DEPLOY_AT + 6, bad: false },
    day.blip && { name: "Blip", from: BLIP_AT, to: BLIP_AT + BLIP.minutes, bad: true },
    { name: "Outage", from: OUTAGE_AT, to: OUTAGE_AT + day.outage, bad: true },
  ].filter((e) => !!e);
  const strip = r.values.map((_, i) => (r.firing[i] ? "fire" : r.waiting[i] ? "wait" : ""));
  const runs: { from: number; to: number; kind: string }[] = [];
  strip.forEach((kind, i) => {
    const last = runs[runs.length - 1];
    if (last && last.kind === kind) last.to = i + 1; else runs.push({ from: i, to: i + 1, kind });
  });
  const cut = r.peak > TOP;
  return (
    <div className="tsr-chart" role="img" aria-label={`Computed failures a second from ${clock(0)} to ${clock(LENGTH)}. Highest value ${num(r.peak)}. The rule fires ${r.pages.length === 0 ? "never" : r.pages.map((p) => `from ${clock(p.from)} to ${clock(p.to)}`).join(", ")}.`}>
      <div className="tsr-events">{events.map((e) => <span key={e.name} style={{ left: left(e.from) }}>{e.name}</span>)}</div>
      <div className="tsr-plot">
        {events.map((e) => <i key={e.name} className={"tsr-band" + (e.bad ? " bad" : "")} style={{ left: left(e.from), width: left(e.to - e.from) }} />)}
        <i className="tsr-limit" style={{ bottom: `${(LIMIT / TOP) * 100}%` }} />
        <span className="tsr-limit-name" style={{ bottom: `${(LIMIT / TOP) * 100}%` }}>limit {LIMIT}/s</span>
        <svg viewBox={`0 0 ${LENGTH} 100`} preserveAspectRatio="none" aria-hidden="true"><polyline points={line} /></svg>
        {cut && <span className="tsr-peak" style={{ left: left(DEPLOY_AT + 9) }}>↑ {num(r.peak)}/s</span>}
      </div>
      <div className="tsr-strip">{runs.filter((x) => x.kind).map((x) => <i key={x.from} className={x.kind} style={{ left: left(x.from * STEP), width: left((x.to - x.from) * STEP) }} />)}</div>
      <div className="tsr-axis">{[0, 30, 60, 90, 120].map((t) => <span key={t}>{clock(t)}</span>)}</div>
    </div>
  );
}

export default function AlertRulePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { rule, day } = st;
  const r = useMemo(() => run(rule, day), [rule, day]);
  const other = useMemo(() => run({ ...rule, order: rule.order === "sum-first" ? "rate-first" : "sum-first" }, day), [rule, day]);

  return (
    <PgFrame title="Two hours, one alert rule" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Four pods each count failed payments, and each count stands at about 40,000. The rule adds the four counts, takes the rate of the total and pages above 5 failures a second. A deploy restarts the pods one by one. No payment fails. What does the rule see?"
        options={[{ value: "zero", label: "A drop to zero" }, { value: "flat", label: "Nothing unusual" }, { value: "spike", label: "Hundreds of failures a second" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.started} answer="spike"
        explain="Hundreds a second. When one pod starts again from zero, the total falls. The rate function reads any fall as a restart from zero, so it counts everything the other three pods still hold, about 120,000 failures, as new."
      />
      {!st.started ? (
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "start" })}>Run the rule over two hours</PgButton></div>
      ) : (
        <>
          <div className="pg-card">
            <span className="label">What the rule computes</span>
            <Chart r={r} day={day} />
            <p className="tsr-key"><span><i className="wait" /> waiting</span><span><i className="fire" /> paging</span><span>Line: failures a second</span></p>
            <p className="tsr-verdict" aria-live="polite">{verdict(r)}</p>
          </div>

          <div className="pg-card">
            <span className="label">Your rule</span>
            <div className="tsr-ctl">
              <div><span className="tsr-k">Order</span>
                <PgChoice<Order> label="Order of sum and rate" value={rule.order} onChange={(order) => dispatch({ type: "rule", patch: { order } })}
                  options={[{ value: "sum-first", label: "Add, then rate" }, { value: "rate-first", label: "Rate of each pod, then add" }]} /></div>
              <div><span className="tsr-k">Rate over the last</span>
                <PgChoice<string> label="Window of the rate" value={String(rule.window)} onChange={(v) => dispatch({ type: "rule", patch: { window: Number(v) } })}
                  options={WINDOWS.map((w) => ({ value: String(w), label: `${w} min` }))} /></div>
              <div><span className="tsr-k">Hold time before paging</span>
                <PgChoice<string> label="Hold time" value={String(rule.hold)} onChange={(v) => dispatch({ type: "rule", patch: { hold: Number(v) } })}
                  options={HOLDS.map((h) => ({ value: String(h), label: h ? `${h} min` : "none" }))} /></div>
            </div>
            <span className="label">What happens in the two hours</span>
            <div className="tsr-ctl">
              <div><span className="tsr-k">Deploy at 10:20</span>
                <PgChoice<string> label="Deploy" value={day.deploy ? "on" : "off"} onChange={(v) => dispatch({ type: "day", patch: { deploy: v === "on" } })} options={[{ value: "on", label: "On" }, { value: "off", label: "Off" }]} /></div>
              <div><span className="tsr-k">2-minute blip at 10:50</span>
                <PgChoice<string> label="Blip" value={day.blip ? "on" : "off"} onChange={(v) => dispatch({ type: "day", patch: { blip: v === "on" } })} options={[{ value: "on", label: "On" }, { value: "off", label: "Off" }]} /></div>
              <div><span className="tsr-k">Outage at 11:20 lasts</span>
                <PgChoice<string> label="Length of the outage" value={String(day.outage)} onChange={(v) => dispatch({ type: "day", patch: { outage: Number(v) } })}
                  options={OUTAGES.map((o) => ({ value: String(o), label: `${o} min` }))} /></div>
            </div>
          </div>

          <div className="pg-card">
            <span className="label">Challenges</span>
            <ol className="tsr-ch">{CHALLENGES.map((c) => { const d = challengeDone(st, c.id); return <li key={c.id} className={d ? "done" : ""}>{d ? "✓ " : ""}{c.text}</li>; })}</ol>
          </div>

          <div className="pg-result" aria-live="polite">
            <span className="label">What your rule did to the person on call</span>
            <p>{verdict(r)} With the order swapped: {other.needless} needless, and {other.toldAfter === null ? "nobody told" : `told after ${minutes(other.toldAfter)}`}.</p>
            <p className="pg-takeaway">{takeaway(rule, day)}</p>
            <p className="pg-note">Counters are read every 30 seconds. The outage lets up for one minute in every four. We leave out how Prometheus stretches a rate to the edges of its window, which changes the values a little and none of the shapes.</p>
          </div>
        </>
      )}
      <PgSources links={[
        { title: "Robust Perception on rate and sum", href: "https://www.robustperception.io/rate-then-sum-never-sum-then-rate/" },
        { title: "PromLabs on how rates are calculated", href: "https://promlabs.com/blog/2021/01/29/how-exactly-does-promql-calculate-rates/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tsr-chart { display: grid; gap: 3px; min-width: 0; }
.tsr-events { position: relative; height: 1.2em; font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; letter-spacing: .04em; color: var(--ink-2); }
.tsr-events span { position: absolute; }
.tsr-plot { position: relative; height: 150px; border-left: 1px solid var(--line); border-bottom: 1px solid var(--line); background: var(--surface); overflow: hidden; }
.tsr-plot svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.tsr-plot polyline { fill: none; stroke: var(--accent); stroke-width: 2; vector-effect: non-scaling-stroke; }
.tsr-band { position: absolute; top: 0; bottom: 0; background: color-mix(in srgb, var(--ink-2) 16%, transparent); }
.tsr-band.bad { background: var(--pain-bg); }
.tsr-limit { position: absolute; left: 0; right: 0; border-top: 1px dashed var(--pain); }
.tsr-limit-name { position: absolute; left: 4px; font-family: var(--f-code); font-size: .64rem; color: var(--pain); }
.tsr-peak { position: absolute; top: 4px; font-family: var(--f-code); font-size: .72rem; font-weight: 600; color: var(--pain); background: var(--surface); padding: 0 4px; }
.tsr-strip { position: relative; height: 12px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
.tsr-strip i { position: absolute; top: 0; bottom: 0; }
.tsr-chart .wait, .tsr-key .wait { background: repeating-linear-gradient(135deg, var(--ink-2) 0 2px, transparent 2px 5px); }
.tsr-chart .fire, .tsr-key .fire { background: var(--pain); }
.tsr-axis { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .64rem; color: var(--ink-2); }
.tsr-key { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0; font-size: .82rem; color: var(--ink-2); }
.tsr-key i { display: inline-block; width: 14px; height: 9px; border: 1px solid var(--line); }
.tsr-verdict { margin: 0; font-weight: 600; font-size: .98rem; }
.tsr-ctl { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.tsr-ctl > div { display: grid; gap: 3px; justify-items: start; }
.tsr-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.tsr-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.tsr-ch li.done { color: var(--good); }
`;
