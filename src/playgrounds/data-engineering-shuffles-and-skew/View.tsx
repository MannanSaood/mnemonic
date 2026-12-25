"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MACHINES, MEMORY, TABLE, init, result, step, time, type How, type Size } from "./model";

const HOW: Record<How, string> = { hash: "by seller", copy: "sellers copied", split: "large one split" };

export default function Skew() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), double = result({ ...s, how: "hash", machines: s.machines * 2 }), now = result({ ...s, how: "hash" });
  const top = Math.max(result({ ...s, how: "hash" }).minutes, r.minutes);
  const gain = Math.round((1 - double.minutes / now.minutes) * 100);
  return (
    <PgFrame title="Ten machines and one large seller" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A job on 10 machines joins orders to sellers. One seller has 40% of the orders. You double the machines. How much sooner is it done?"
        options={[{ value: "half", label: "In half the time" }, { value: "third", label: "About a third sooner" }, { value: "hardly", label: "Hardly at all" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.ran} answer="hardly"
        explain="All orders of one seller go to one machine. With 20 machines it is still one machine: 430 minutes and not 460." />

      <div className="pg-req">
        <span className="label">Your job</span>
        <label className="desk-slide"><span>The largest seller has <b>{s.share}%</b> of the orders</span><input type="range" min={1} max={80} value={s.share} onChange={(e) => dispatch({ type: "share", value: Number(e.target.value) })} /></label>
        <PgChoice label="Number of machines" value={String(s.machines)} options={MACHINES.map((m) => ({ value: String(m), label: `${m} machines` }))} onChange={(v) => dispatch({ type: "machines", value: Number(v) })} />
        <PgChoice<How> label="Where orders go" value={s.how} options={[{ value: "hash", label: "to the owner of the seller" }, { value: "copy", label: "nowhere, copy the sellers" }, { value: "split", label: "split the large seller" }]} onChange={(value) => dispatch({ type: "how", value })} />
        {s.how === "copy" && <PgChoice<Size> label="Size of the seller table" value={s.size} options={[{ value: "small", label: "seller table: 10 MB" }, { value: "large", label: "seller table: 60 GB" }]} onChange={(value) => dispatch({ type: "size", value })} />}
        {!s.ran && <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the job</PgButton>}
      </div>

      {s.ran && (
        <>
          <div className={r.fails ? "desk-chart fails" : "desk-chart"} style={{ gridTemplateColumns: `repeat(${s.machines}, minmax(0, 1fr))` }} role="img"
            aria-label={r.fails ? "The job fails" : `Work of ${s.machines} machines. The fullest needs ${time(r.minutes)}, an even share would be ${time(r.even)}.`}>
            {!r.fails && r.bars.map((b, i) => <div key={i}><i className="large" style={{ height: `${(b.large / top) * 100}%` }} /><i className="rest" style={{ height: `${(b.rest / top) * 100}%` }} /></div>)}
            {!r.fails && <b style={{ bottom: `${(r.even / top) * 100}%` }} />}
            {r.fails && <p>Each machine would have to hold {TABLE.large} GB of sellers and has {MEMORY} GB of memory.</p>}
          </div>
          <p className="muted">One bar for each machine. The upper part is the large seller, the lower part all others. The dashed line is an even share.</p>
          <dl className="pg-stats" aria-live="polite">
            <div className={r.fails || r.minutes > r.even * 1.5 ? "bad" : ""}><dt>Job ends after</dt><dd>{r.fails ? "never" : time(r.minutes)}</dd></div>
            <div><dt>Even share</dt><dd>{time(r.even)}</dd></div>
            <div className={!r.fails && r.idle > 30 ? "bad" : ""}><dt>Paid and idle</dt><dd>{r.fails ? "–" : `${r.idle}%`}</dd></div>
            <div><dt>Orders moved</dt><dd>{r.fails ? "–" : `${r.moved} million`}</dd></div>
          </dl>
          {s.tried.length > 1 && <ul className="desk-tried">{s.tried.map((t) => <li key={`${t.machines}${t.how}`}>{t.machines} machines, {HOW[t.how]}: <b>{time(t.minutes)}</b></li>)}</ul>}
          <div className="pg-result" aria-live="polite">
            <span className="label">Your job</span>
            <p>{r.fails ? "A copy on every machine only works while the table fits in memory. Split the large seller instead."
              : s.how === "hash" ? `The fullest machine works for ${time(r.minutes)}. With twice the machines it would be ${time(double.minutes)}, which is ${gain}% less for twice the money an hour.`
                : `The job takes ${time(r.minutes)} on ${s.machines} machines. By the usual rule it would take ${time(now.minutes)}.${s.how === "copy" ? " No order had to change its machine." : ""}`}</p>
            <p className="pg-takeaway">Look at the fullest machine before you add another. If one key fills it, place that key differently.</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "Spark on skewed joins and broadcast", href: "https://spark.apache.org/docs/latest/sql-performance-tuning.html" }]} />
      <p className="pg-note">A small simulation: 1000 million orders, one million a minute for each machine. The time to move rows is left out.</p>
    </PgFrame>
  );
}

const CSS = `
.desk-slide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 12px; align-items: center; font-size: .92rem; }
.desk-slide input { width: 100%; accent-color: var(--accent); }
.pg-req > .pg-choice, .pg-req > .pg-btn { justify-self: start; }
.desk-chart { position: relative; display: grid; gap: 3px; height: 170px; border-bottom: 1px solid var(--line); }
.desk-chart.fails { display: flex; align-items: center; border: 1px solid var(--pain); background: var(--pain-bg); height: auto; padding: 14px; }
.desk-chart p { margin: 0; }
.desk-chart div { display: flex; flex-direction: column; justify-content: flex-end; min-width: 0; }
.desk-chart i { transition: height .3s; }
.desk-chart .large { background: var(--pain); }
.desk-chart .rest { background: var(--accent); }
.desk-chart b { position: absolute; left: 0; right: 0; border-top: 2px dashed var(--ink); }
.desk-tried { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 3px; font-size: .88rem; }
@media (max-width: 640px) { .desk-slide { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .desk-chart i { transition: none; } }
`;
