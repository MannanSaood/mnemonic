"use client";
import { PgButton, PgChoice, PgFrame, PgSources, useModel } from "../kit";
import { DUE, NAME, NEEDS, OUTPUTS, REBUILD, STOPPED, USUAL_GAP, clock, goodLimits, hurt, init, morning, score, step, type Node, type Watch } from "./model";

const AT: Record<Node, [number, number]> = {
  prices: [8, 40], orders: [8, 130], ads: [8, 220], margins: [214, 60], clean: [214, 130], results: [214, 220],
  list: [420, 8], margin: [420, 62], buying: [420, 116], sales: [420, 170], adrep: [420, 224],
};
const W = 132, HGT = 32, FIRST = 2, LAST = 14, at = (h: number) => `${((h - FIRST) / (LAST - FIRST)) * 100}%`;

export default function Freshness() {
  const { state: s, dispatch } = useModel(step, init);
  const m = morning(s), old = hurt("prices"), right = score(s), good = goodLimits(s.repair);
  const tone = (n: Node) => (n === "prices" ? "stop" : s.opened && old.includes(n) ? "old" : s.picks.includes(n) ? "pick" : "");
  return (
    <PgFrame title="The prices stop at two" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <svg className="defr-map" viewBox="0 0 560 264" role="img" aria-label="Prices feed the price list and the margins. Clean orders feed the margins, the ad results and the sales report. Margins feed the margin report and the buying plan. Ad results feed the ad report.">
        {(Object.keys(NEEDS) as Node[]).flatMap((n) => NEEDS[n].map((from) => {
          const [x1, y1] = AT[from], [x2, y2] = AT[n], hit = s.opened && (from === "prices" || old.includes(from));
          return <path key={from + n} className={hit ? "hit" : ""} d={`M${x1 + W} ${y1 + HGT / 2} C${x1 + W + 40} ${y1 + HGT / 2} ${x2 - 40} ${y2 + HGT / 2} ${x2} ${y2 + HGT / 2}`} />;
        }))}
        {(Object.keys(NEEDS) as Node[]).map((n) => <g key={n} className={tone(n)}><rect x={AT[n][0]} y={AT[n][1]} width={W} height={HGT} /><text x={AT[n][0] + W / 2} y={AT[n][1] + 20} textAnchor="middle">{NAME[n]}</text></g>)}
      </svg>
      <div className="pg-predict">
        <span className="label">Predict first</span>
        <p className="pg-q">From 02:00 on, the price files have no rows. Every job runs and is green. Which outputs are built on old prices at {clock(DUE)}? Pick them.</p>
        <div className="pg-choice" role="group" aria-label="Outputs that are touched">
          {OUTPUTS.map((o) => <button key={o} aria-pressed={s.picks.includes(o)} className={s.picks.includes(o) ? "defr-on" : ""} disabled={s.opened} onClick={() => dispatch({ type: "pick", node: o })}>{NAME[o]}</button>)}
        </div>
        {!s.opened && <PgButton primary onClick={() => dispatch({ type: "open" })}>Open the morning</PgButton>}
        {s.opened && <p className="pg-explain" aria-live="polite"><b>{right === OUTPUTS.length ? "You called it. " : `${right} of ${OUTPUTS.length} right. `}</b>Everything downstream of prices is touched: the price list directly, the margin report and the buying plan through the margins. No job has failed, so no mail was sent.</p>}
      </div>

      {s.opened && (
        <>
          <div className="pg-req">
            <span className="label">What you watch</span>
            <PgChoice<Watch> label="What you watch" value={s.watch} options={[{ value: "jobs", label: "jobs that fail" }, { value: "source", label: "age of the prices" }, { value: "report", label: "age of the report" }]} onChange={(value) => dispatch({ type: "watch", value })} />
            {s.watch === "source" && <label className="defr-slide"><span>Ring when the newest price is <b>{s.limit} {s.limit === 1 ? "hour" : "hours"}</b> old</span><input type="range" min={1} max={8} value={s.limit} onChange={(e) => dispatch({ type: "limit", value: Number(e.target.value) })} /></label>}
            <label className="defr-slide"><span>A repair takes <b>{s.repair} {s.repair === 1 ? "hour" : "hours"}</b></span><input type="range" min={1} max={5} value={s.repair} onChange={(e) => dispatch({ type: "repair", value: Number(e.target.value) })} /></label>
          </div>
          <div className="defr-time" role="img" aria-label={`Prices stop at ${clock(STOPPED)}. ${m.rings ? `The alarm rings at ${clock(m.rings)}` : "A reader notices at 09:00"}. The outputs are right again at ${clock(m.ready)}. They are due at ${clock(DUE)}.`}>
            <i className="wait" style={{ left: at(STOPPED), width: `calc(${at(m.rings ?? 9)} - ${at(STOPPED)})` }} />
            <i className="fix" style={{ left: at(m.rings ?? 9), width: `${((m.ready - (m.rings ?? 9)) / (LAST - FIRST)) * 100}%` }} />
            <b style={{ left: at(DUE) }}><span>due {clock(DUE)}</span></b>
          </div>
          <p className="muted">Orange: nobody knows. Teal: repair, and {REBUILD} hour to build the outputs again. The line is the promise.</p>
          <dl className="pg-stats" aria-live="polite">
            <div className={m.rings === null ? "bad" : ""}><dt>Someone knows at</dt><dd>{clock(m.rings ?? 9)}</dd></div>
            <div className={m.inTime ? "" : "bad"}><dt>Outputs right at</dt><dd>{clock(m.ready)}</dd></div>
            <div className={m.false ? "bad" : ""}><dt>Rings on normal nights</dt><dd>{m.false ? "yes" : "no"}</dd></div>
            <div className={m.inTime ? "" : "bad"}><dt>Outputs touched at {clock(DUE)}</dt><dd>{m.inTime ? 0 : old.filter((n) => OUTPUTS.includes(n)).length}</dd></div>
          </dl>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your morning</span>
            <p>{s.watch === "jobs" ? "No job failed, so nothing rang. Someone in purchasing sees it at 09:00, after the price list has gone out."
              : m.inTime ? m.false ? `It would be in time. But prices are sometimes ${USUAL_GAP} hours apart, so this alarm also rings when nothing is wrong, and soon nobody gets up for it.` : `It rings at ${clock(m.rings!)}, and by ${clock(m.ready)} all is right. The readers notice nothing.`
                : `It rings at ${clock(m.rings!)}. With ${s.repair + REBUILD} hours of work, the outputs are right at ${clock(m.ready)}, which is ${m.ready - DUE} ${m.ready - DUE === 1 ? "hour" : "hours"} after they were due.${s.watch === "source" ? good.length ? ` A limit of ${good.length > 1 ? `${good[0]} to ${good[good.length - 1]}` : good[0]} hours would do.` : " With such a long repair no limit helps. Promise a later time, or make the repair quicker." : ""}`}</p>
            <p className="pg-takeaway">Ask how old the data is and not whether the jobs ran. Ring early enough that someone can still do something, and say who is touched.</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "OpenLineage", href: "https://openlineage.io/docs/" }, { title: "dbt on source freshness", href: "https://docs.getdbt.com/docs/deploy/source-freshness" }]} />
      <p className="pg-note">A small simulation. Prices normally come every hour, and now and then after {USUAL_GAP} hours.</p>
    </PgFrame>
  );
}

const CSS = `
.defr-map { width: 100%; height: auto; }
.defr-map path { fill: none; stroke: var(--line); stroke-width: 1.5; }
.defr-map path.hit { stroke: var(--pain); stroke-width: 2.5; }
.defr-map rect { fill: var(--surface); stroke: var(--ink-2); }
.defr-map text { font-family: var(--f-code); font-size: 13px; fill: var(--ink); }
.defr-map .stop rect { fill: var(--pain); stroke: var(--pain); }
.defr-map .stop text { fill: var(--bg); }
.defr-map .old rect { fill: var(--pain-bg); stroke: var(--pain); }
.defr-map .pick rect { stroke: var(--accent); stroke-width: 3; }
.pg-choice button.defr-on { background: var(--accent); color: var(--accent-ink); }
.pg-predict > .pg-btn { justify-self: start; margin-top: 8px; }
.pg-req > .pg-choice { justify-self: start; }
.defr-slide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 12px; align-items: center; font-size: .92rem; }
.defr-slide input { width: 100%; accent-color: var(--accent); }
.defr-time { position: relative; height: 26px; margin: 22px 0 2px; border: 1px solid var(--line); background: var(--surface); }
.defr-time i { position: absolute; top: 0; bottom: 0; transition: left .25s, width .25s; }
.defr-time .wait { background: var(--pain); }
.defr-time .fix { background: var(--accent); }
.defr-time b { position: absolute; top: -6px; bottom: -4px; width: 2px; background: var(--ink); }
.defr-time b span { position: absolute; bottom: 100%; left: 0; transform: translateX(-50%); white-space: nowrap; font-family: var(--f-code); font-size: .7rem; font-weight: 400; }
@media (max-width: 640px) { .defr-slide { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .defr-time i { transition: none; } }
`;
