"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DAYS, STEPS, UNITS, bars, hours, init, result, step, wait, type Place } from "./model";

export default function Backfills() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), cells = bars(s), fresh = cells.filter(Boolean).length;
  const jobs = s.atOnce * UNITS, total = Math.max(100, r.asked), over = r.asked > 100;
  return (
    <PgFrame title="400 old days and one live shop" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You must rebuild 400 days from the database that also takes the orders. It is half busy. You start all 400 at once. What happens?"
        options={[{ value: "fast", label: "It is done in 10 minutes" }, { value: "shop", label: "It is done in a few hours, and the shop crawls" }, { value: "slow", label: "It takes days, and the shop is fine" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.ran} answer="shop"
        explain="The database does not get faster because you ask for more. The backfill takes its share from the orders." />

      <div className="pg-req">
        <span className="label">Your backfill</span>
        <label className="debf-slide"><span><b>{s.atOnce}</b> {s.atOnce === 1 ? "day" : "days"} at a time</span><input type="range" min={0} max={STEPS.length - 1} value={STEPS.indexOf(s.atOnce)} aria-valuetext={`${s.atOnce} days at a time`} onChange={(e) => dispatch({ type: "atOnce", value: STEPS[Number(e.target.value)] })} /></label>
        <label className="debf-slide"><span>The shop uses <b>{s.shop}%</b> of the database</span><input type="range" min={10} max={90} step={5} value={s.shop} onChange={(e) => dispatch({ type: "shop", value: Number(e.target.value) })} /></label>
        <PgChoice<Place> label="Where rebuilt days go" value={s.place} options={[{ value: "live", label: "write into the live table" }, { value: "side", label: "write next to it, then swap" }]} onChange={(value) => dispatch({ type: "place", value })} />
        {!s.ran && <PgButton primary onClick={() => dispatch({ type: "run" })}>Start the backfill</PgButton>}
      </div>

      {s.ran && (
        <>
          <div>
            <span className="label">What the database is asked for</span>
            <div className="debf-load" role="img" aria-label={`The shop asks for ${s.shop} percent and the backfill for ${jobs} percent of the capacity.`}>
              <i className="shop" style={{ width: `${(s.shop / total) * 100}%` }} /><i className={over ? "job over" : "job"} style={{ width: `${(jobs / total) * 100}%` }} />
              <b style={{ left: `${(100 / total) * 100}%` }} />
            </div>
            <p className="muted">Shop {s.shop}%, backfill {jobs}%. The line marks 100%, which is all there is.</p>
          </div>
          <dl className="pg-stats" aria-live="polite">
            <div className={over ? "bad" : ""}><dt>One checkout</dt><dd>{wait(r.checkout)}</dd></div>
            <div><dt>Backfill takes</dt><dd>{hours(r.minutes)}</dd></div>
            <div className={r.mixedMinutes ? "bad" : ""}><dt>Report shows a mix</dt><dd>{r.mixedMinutes ? hours(r.mixedMinutes) : "never"}</dd></div>
            <div><dt>Room for</dt><dd>{r.room} at a time</dd></div>
          </dl>
          <div className="pg-req">
            <label className="debf-slide"><span>Look at the report after <b>{hours((r.minutes * s.at) / 100)}</b></span><input type="range" min={0} max={100} value={s.at} onChange={(e) => dispatch({ type: "at", value: Number(e.target.value) })} /></label>
            <div className="debf-bars" role="img" aria-label={`The report has ${fresh * 10} days by the new rule and ${DAYS - fresh * 10} by the old one.`}>
              {cells.map((c, i) => <i key={i} className={c ? "new" : ""} style={{ height: `${55 + ((i * 37) % 45) - (c ? 15 : 0)}%` }} />)}
            </div>
            <p className="muted">One bar for ten days. Teal follows the new rule: {fresh * 10} of {DAYS} days. {s.place === "side" && r.done < DAYS ? `${r.done} finished days wait in the side table.` : ""}</p>
          </div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your backfill</span>
            <p>{over
              ? `With ${s.atOnce} days at a time you ask for ${(r.asked / 100).toFixed(1)} times what the database has. Every checkout takes ${wait(r.checkout)} for ${hours(r.minutes)}.`
              : `With ${s.atOnce} ${s.atOnce === 1 ? "day" : "days"} at a time it takes ${hours(r.minutes)}, and a checkout still takes ${wait(r.checkout)}.${s.atOnce < r.room ? ` There is room for ${r.room}.` : ""}`}{" "}
              {s.place === "side" ? "The report changes once, at the end." : r.mixedMinutes ? `For ${hours(r.mixedMinutes)} the report adds up days made by two different rules.` : ""}</p>
            <p className="pg-takeaway">Use the room that is free and no more, and let nobody read the result before all of it is there.</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "Airflow on backfills", href: "https://airflow.apache.org/docs/apache-airflow/stable/core-concepts/backfill.html" }]} />
      <p className="pg-note">A small simulation. One day needs 10 minutes and 5% of the database. A real one also has queues, locks and caches.</p>
    </PgFrame>
  );
}

const CSS = `
.debf-slide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 12px; align-items: center; font-size: .92rem; }
.debf-slide input { width: 100%; accent-color: var(--accent); }
.pg-req > .pg-choice, .pg-req > .pg-btn { justify-self: start; }
.debf-load { position: relative; display: flex; height: 22px; margin-top: 6px; border: 1px solid var(--line); background: var(--surface); }
.debf-load i { transition: width .25s; }
.debf-load .shop { background: var(--ink-2); }
.debf-load .job { background: var(--accent); }
.debf-load .job.over { background: var(--pain); }
.debf-load b { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -2px; background: var(--ink); }
.debf-bars { display: grid; grid-template-columns: repeat(40, minmax(0, 1fr)); gap: 2px; height: 80px; align-items: end; border-bottom: 1px solid var(--line); }
.debf-bars i { background: var(--ink-2); opacity: .45; }
.debf-bars i.new { background: var(--accent); opacity: 1; }
@media (max-width: 640px) { .debf-slide { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .debf-load i { transition: none; } }
`;
