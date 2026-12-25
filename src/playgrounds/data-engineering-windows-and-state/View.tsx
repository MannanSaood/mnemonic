"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DAYS, FOUND, MEMORY_GB, fullOn, init, memory, size, step } from "./model";

const TOP = 24, px = (d: number) => 44 + (d / DAYS) * 504, py = (gb: number) => 170 - (Math.min(gb, TOP) / TOP) * 150;
const path = (clicks: number, wait: number) => {
  const pts: string[] = [];
  for (let d = 0; d <= DAYS; d++) { const gb = memory(clicks, wait, d); pts.push(`${px(d).toFixed(1)},${py(gb).toFixed(1)}`); if (gb >= TOP) break; }
  return pts.join(" ");
};

export default function StreamState() {
  const { state: s, dispatch } = useModel(step, init);
  const w = FOUND[s.wait], end = memory(s.clicks, s.wait, DAYS), full = fullOn(s.clicks, s.wait), none = FOUND.length - 1;
  const longer = s.wait < none - 1 ? s.wait + 1 : null;
  return (
    <PgFrame title="A year of clicks" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A job keeps each ad click until a purchase matches it. It gets a million clicks a day of 200 bytes each. How much does it hold after a year?"
        options={[{ value: "day", label: "About 200 MB" }, { value: "month", label: "About 6 GB" }, { value: "all", label: "About 73 GB" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.ran} answer="all"
        explain="Most clicks never lead to a purchase, and nothing tells the job to stop waiting for them. So it keeps every one." />

      <div className="pg-req">
        <span className="label">Your job</span>
        <label className="dews-slide"><span><b>{s.clicks} million</b> clicks a day</span><input type="range" min={0.5} max={20} step={0.5} value={s.clicks} onChange={(e) => dispatch({ type: "clicks", value: Number(e.target.value) })} /></label>
        {s.ran && <label className="dews-slide"><span>A click counts for <b>{w.hours ? w.label : "ever, no limit"}</b></span><input type="range" min={0} max={none} value={s.wait} aria-valuetext={w.label} onChange={(e) => dispatch({ type: "wait", value: Number(e.target.value) })} /></label>}
        {!s.ran && <PgButton primary onClick={() => dispatch({ type: "run" })}>Let it run for a year</PgButton>}
      </div>

      {s.ran && (
        <>
          <svg className="dews-plot" viewBox="0 0 560 200" role="img" aria-label={`Memory over a year. After a year the job holds ${size(end)}. ${full ? `The machine is full on day ${full}.` : "The machine is never full."}`}>
            <rect x={44} y={py(TOP)} width={504} height={py(MEMORY_GB) - py(TOP)} className="over" />
            <line x1={44} x2={548} y1={py(MEMORY_GB)} y2={py(MEMORY_GB)} className="limit" />
            <text x={52} y={py(MEMORY_GB) - 6}>memory of the machine</text>
            {[0, 8, 16, 24].map((g) => <text key={g} x={38} y={py(g) + 4} textAnchor="end">{g}</text>)}
            <text x={2} y={12}>GB</text>
            {[0, 90, 180, 270, 360].map((d) => <text key={d} x={px(d)} y={190} textAnchor="middle">{d ? `day ${d}` : "start"}</text>)}
            <line x1={44} x2={548} y1={170} y2={170} className="axis" />
            {s.wait !== none && <polyline points={path(s.clicks, none)} className="ghost" />}
            <polyline points={path(s.clicks, s.wait)} className={full ? "line bad" : "line"} />
            {full && full <= DAYS && <circle cx={px(full)} cy={py(MEMORY_GB)} r={5} className="hit" />}
          </svg>
          <dl className="pg-stats" aria-live="polite">
            <div className={full ? "bad" : ""}><dt>Held after a year</dt><dd>{size(end)}</dd></div>
            <div className={full ? "bad" : ""}><dt>Machine is full</dt><dd>{full ? `on day ${full}` : "never"}</dd></div>
            <div><dt>Purchases matched</dt><dd>{w.share}%</dd></div>
            <div><dt>Grows</dt><dd>{w.hours ? `for ${w.label}` : "for ever"}</dd></div>
          </dl>
          {s.tried.length > 1 && (
            <table className="dews-tried"><thead><tr><th>Wait</th><th>Matched</th><th>Held after a year</th></tr></thead>
              <tbody>{s.tried.map((t) => <tr key={t} className={t === s.wait ? "now" : ""}><td>{FOUND[t].label}</td><td>{FOUND[t].share}%</td><td>{size(memory(s.clicks, t, DAYS))}</td></tr>)}</tbody></table>
          )}
          <div className="pg-result" aria-live="polite">
            <span className="label">Your job</span>
            <p>{!w.hours ? `Without a limit, your job is full on day ${full}. Twice the memory moves that to about day ${(full ?? 0) * 2}, and it comes anyway.`
              : full ? `With ${w.label}, the job needs ${size(end)} and the machine has ${MEMORY_GB} GB. Wait less, or use more machines.`
                : `Waiting ${w.label} finds ${w.share}% of the purchases and needs ${size(end)}, on every day of every year.${longer !== null ? ` Waiting ${FOUND[longer].label} would find ${FOUND[longer].share - w.share}% more for ${Math.round(memory(s.clicks, longer, DAYS) / end)} times the memory.` : ""}`}</p>
            <p className="pg-takeaway">Ask of every wait: when does it end? The answer decides both what the report means and how much the job must remember.</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "Flink on joining two streams", href: "https://nightlies.apache.org/flink/flink-docs-stable/docs/dev/datastream/operators/joining/" }]} />
      <p className="pg-note">A small simulation. How many purchases come within an hour or a week is our assumption. Measure your own.</p>
    </PgFrame>
  );
}

const CSS = `
.dews-slide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 12px; align-items: center; font-size: .92rem; }
.dews-slide input { width: 100%; accent-color: var(--accent); }
.pg-req > .pg-btn { justify-self: start; }
.dews-plot { width: 100%; height: auto; border: 1px solid var(--line); background: var(--surface); }
.dews-plot text { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); }
.dews-plot .over { fill: var(--pain-bg); }
.dews-plot .limit { stroke: var(--pain); stroke-dasharray: 5 4; }
.dews-plot .axis { stroke: var(--ink-2); }
.dews-plot polyline { fill: none; stroke-width: 3; }
.dews-plot .line { stroke: var(--accent); }
.dews-plot .line.bad { stroke: var(--pain); }
.dews-plot .ghost { stroke: var(--ink-2); stroke-width: 1.5; stroke-dasharray: 3 4; }
.dews-plot .hit { fill: var(--pain); }
.dews-tried { width: 100%; border-collapse: collapse; font-size: .88rem; margin: 0; }
.dews-tried th, .dews-tried td { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--line); }
.dews-tried tr.now td { background: var(--surface); font-weight: 600; }
@media (max-width: 640px) { .dews-slide { grid-template-columns: minmax(0, 1fr); } .dews-plot text { font-size: 15px; } }
`;
