"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { EUROS, FROM, HOUR_END, IDLE_AFTER, NEXT_END, STOP, clock, init, result, step, type Mode } from "./model";

const x = (m: number) => 14 + ((m - FROM) / (STOP - FROM)) * 532;

export default function Watermarks() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), missing = r.ten.truth - r.ten.shown, late = r.list.filter((e) => e.missed).length;
  const shown = r.list.filter((e) => e.at < NEXT_END && e.seen <= STOP);
  return (
    <PgFrame title="When is ten to eleven done?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Tills in trains send their sales 30 minutes late. The job publishes the total for 10 to 11 as soon as every input has reached 11:00. Is the total right?"
        options={[{ value: "yes", label: "Yes, all inputs are past 11:00" }, { value: "low", label: "No, it is too low" }, { value: "high", label: "No, it is too high" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.ran} answer="low"
        explain="Tills in shops and trains share one input. A shop has already sold something at 11:04 while a sale from a train at 10:54 is still on its way." />

      <div className="pg-req">
        <span className="label">Your stream</span>
        <label className="deet-slide"><span>Trains are offline until 11:00 and send <b>{s.delay} minutes</b> late</span><input type="range" min={0} max={90} step={5} value={s.delay} onChange={(e) => dispatch({ type: "delay", value: Number(e.target.value) })} /></label>
        <PgChoice<Mode> label="How sales are counted" value={s.mode} options={[{ value: "event", label: "by time of the sale" }, { value: "arrival", label: "by time of arrival" }]} onChange={(value) => dispatch({ type: "mode", value })} />
        {s.mode === "event" && <label className="deet-slide"><span>Wait another <b>{s.wait} minutes</b> before closing</span><input type="range" min={0} max={90} step={5} value={s.wait} onChange={(e) => dispatch({ type: "wait", value: Number(e.target.value) })} /></label>}
        {s.ran && s.mode === "event" && <PgChoice label="Web shop" value={s.silent ? "yes" : "no"} options={[{ value: "no", label: "web shop sells all the time" }, { value: "yes", label: "silent from 10:50" }]} onChange={(v) => dispatch({ type: "silent", on: v === "yes" })} />}
        {s.ran && s.mode === "event" && s.silent && <PgChoice label="Silent inputs" value={s.dropIdle ? "yes" : "no"} options={[{ value: "no", label: "wait for silent inputs" }, { value: "yes", label: `leave out after ${IDLE_AFTER} min` }]} onChange={(v) => dispatch({ type: "dropIdle", on: v === "yes" })} />}
        {!s.ran && <PgButton primary onClick={() => dispatch({ type: "run" })}>Start the stream</PgButton>}
      </div>

      {s.ran && (
        <>
          <svg className="deet-plot" viewBox="0 0 560 200" role="img" aria-label={`${late} sales from 10 to 11 arrived after the total was published${r.ten.published ? ` at ${clock(r.ten.published)}` : ", which has not happened yet"}.`}>
            <rect x={x(FROM)} y={30} width={x(HOUR_END) - x(FROM)} height={130} className="hour" />
            <text x={14} y={20}>sold at</text><text x={14} y={192}>arrived at</text>
            {[600, 630, 660, 690, 720, 750, 780].map((m) => <g key={m}><line x1={x(m)} x2={x(m)} y1={26} y2={34} className="tick" /><line x1={x(m)} x2={x(m)} y1={156} y2={164} className="tick" />{m > 600 && <text x={x(m)} y={20} textAnchor="middle">{clock(m)}</text>}{m > 630 && <text x={x(m)} y={178} textAnchor="middle">{clock(m)}</text>}</g>)}
            <line x1={14} x2={546} y1={30} y2={30} className="axis" /><line x1={14} x2={546} y1={160} y2={160} className="axis" />
            {shown.map((e) => <g key={e.kind + e.at} className={e.missed ? "missed" : e.at < HOUR_END ? "ten" : "other"}><line x1={x(e.at)} x2={x(e.seen)} y1={30} y2={160} /><circle cx={x(e.at)} cy={30} r={3} /></g>)}
            {r.ten.published !== null && <line x1={x(r.ten.published)} x2={x(r.ten.published)} y1={60} y2={172} className="pub" />}
          </svg>
          <p className="muted">Straight lines are shops and web, slanted ones are trains. The strong dashed line is the moment in which the total for 10 to 11 goes out. Orange sales came after it.</p>
          <dl className="pg-stats" aria-live="polite">
            <div className={r.ten.published === null ? "bad" : ""}><dt>10 to 11 published</dt><dd>{r.ten.published === null ? "not yet" : clock(r.ten.published)}</dd></div>
            <div className={missing && r.ten.published !== null ? "bad" : ""}><dt>Total 10 to 11</dt><dd>{r.ten.published === null ? "–" : `€${r.ten.shown} of ${r.ten.truth}`}</dd></div>
            <div className={r.eleven.published !== null && r.eleven.shown !== r.eleven.truth ? "bad" : ""}><dt>Total 11 to 12</dt><dd>{r.eleven.published === null ? "–" : `€${r.eleven.shown} of ${r.eleven.truth}`}</dd></div>
            <div><dt>{s.mode === "event" ? "Behind at 13:30" : "Wait"}</dt><dd>{s.mode === "event" ? `${r.behind} min` : "none"}</dd></div>
          </dl>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your total</span>
            <p>{r.ten.published === null
              ? s.silent && !s.dropIdle ? "It is 13:30 and the total for 10 to 11 has not been published. The tills are busy, and the job waits for a web shop that sells nothing." : "With this wait the hour is still open at 13:30."
              : s.mode === "arrival" ? `The total was there at 11:00. ${late ? `${late} sales worth €${late * EUROS} went into the next hour, so both hours are wrong.` : "All sales came at once, so it is right."}`
                : missing ? `You published at ${clock(r.ten.published)}, and €${missing} came after that. A wait of ${s.delay} minutes would have caught them.`
                  : `The total is right. You published it at ${clock(r.ten.published)}, ${r.ten.published - HOUR_END} minutes after the hour ended.${s.wait > s.delay ? " You could wait less." : ""}`}</p>
            <p className="pg-takeaway">You never know that an hour is complete. You decide how long to wait, and you must not wait for someone who has stopped talking.</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "Flink on watermarks", href: "https://nightlies.apache.org/flink/flink-docs-stable/docs/dev/datastream/event-time/generating_watermarks/" }, { title: "The Dataflow Model paper", href: "https://research.google/pubs/the-dataflow-model-a-practical-approach-to-balancing-correctness-latency-and-cost-in-massive-scale-unbounded-out-of-order-data-processing/" }]} />
      <p className="pg-note">A small simulation. Every sale is €{EUROS}, and all sales from trains before 11:00 are late by the same time.</p>
    </PgFrame>
  );
}

const CSS = `
.deet-slide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 12px; align-items: center; font-size: .92rem; }
.deet-slide input { width: 100%; accent-color: var(--accent); }
.pg-req > .pg-choice, .pg-req > .pg-btn { justify-self: start; }
.deet-plot { width: 100%; height: auto; border: 1px solid var(--line); background: var(--surface); }
.deet-plot text { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); }
.deet-plot .hour { fill: var(--accent); opacity: .08; }
.deet-plot .axis { stroke: var(--ink); }
.deet-plot .tick { stroke: var(--ink-2); }
.deet-plot g.ten line { stroke: var(--accent); stroke-width: 1.5; }
.deet-plot g.ten circle { fill: var(--accent); }
.deet-plot g.other line { stroke: var(--ink-2); opacity: .3; }
.deet-plot g.other circle { fill: var(--ink-2); opacity: .5; }
.deet-plot g.missed line { stroke: var(--pain); stroke-width: 2.5; }
.deet-plot g.missed circle { fill: var(--pain); }
.deet-plot .pub { stroke: var(--ink); stroke-width: 2.5; stroke-dasharray: 5 4; }
@media (max-width: 640px) { .deet-slide { grid-template-columns: minmax(0, 1fr); } .deet-plot text { font-size: 15px; } }
`;
