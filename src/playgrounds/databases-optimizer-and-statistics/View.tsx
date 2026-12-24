"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CROSSOVER, QUERIES, QUERY_IDS, best, choose, estimate, init, step, summary, why, type Guess, type Plan } from "./model";

const fmt = (x: number) => x.toLocaleString("en-US");
const PLAN: Record<Plan, string> = { loop: "Nested loop", hash: "Hash join" };
/** Position on a log axis from 1 to 1,000,000 rows. */
const at = (rows: number) => `${(100 * Math.log10(Math.max(1, rows))) / 6}%`;

export default function OptimizerAndStatistics() {
  const { state: s, dispatch } = useModel(step, init);
  const line = summary(s);

  return (
    <PgFrame title="Repair the planner's estimates" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Of 10,000,000 payments, 1% are from Japan and 1% are in yen. The planner multiplies and expects 1,000 payments in yen from Japan. How many are there really?"
        options={[
          { value: "same", label: "About 1,000" },
          { value: "ten", label: "About 10,000" },
          { value: "hundred", label: "About 100,000" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="hundred"
        explain="In this data the yen payments are the Japanese ones. The second condition removes nothing, and multiplying counts it anyway." />

      <div className="pg-req">
        <span className="label">Each report joins its payments to customers</span>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the three reports</PgButton>
        </div>
        <span className="label">Repairs</span>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "analyze" })}>ANALYZE payments</PgButton>
          <PgButton disabled={s.object} onClick={() => dispatch({ type: "create" })}>CREATE STATISTICS on country, currency</PgButton>
        </div>
        <div className="dos-knob">
          <span className="pg-place">Nested loops</span>
          <PgChoice label="Nested loops" value={s.loopAllowed ? "on" : "off"} onChange={(v) => dispatch({ type: "loop", allowed: v === "on" })}
            options={[{ value: "on", label: "Allowed" }, { value: "off", label: "Turned off" }]} />
        </div>
        {s.object && !s.objectFilled && <p className="pg-note" aria-live="polite">The statistics object exists and is empty. The next ANALYZE fills it.</p>}
      </div>

      <div className="dos-list" aria-live="polite">
        {QUERY_IDS.map((q) => {
          const est = estimate(s, q), plan = choose(est, s.loopAllowed), r = s.last?.[q], bad = !!r && r.reads > best(q);
          return (
            <section key={q} className={"dos-q" + (bad ? " bad" : r ? " good" : "")} aria-label={QUERIES[q].title}>
              <header><b>{QUERIES[q].title}</b><code>{QUERIES[q].where}</code></header>
              <div className="dos-axis" role="img" aria-label={`Estimate ${fmt(est)} rows${r ? `, really ${fmt(QUERIES[q].actual)} rows` : ""}. Nested loop is cheaper below ${fmt(CROSSOVER)} rows.`}>
                <i className="zone" style={{ width: at(CROSSOVER) }} />
                <span className="l">nested loop cheaper</span><span className="r">hash cheaper</span>
                <i className="est" style={{ left: at(est) }} />
                {r && <i className="act" style={{ left: at(QUERIES[q].actual) }} />}
              </div>
              <p className="dos-nums"><span><i className="est" /> expects <b>{fmt(est)}</b></span>{r && <span><i className="act" /> really <b>{fmt(QUERIES[q].actual)}</b></span>}</p>
              <p className="dos-why">{why(s, q)}</p>
              <p className="dos-plan">{PLAN[plan]}{r ? `: ${fmt(r.reads)} pages visited${bad ? `, best is ${fmt(best(q))}` : ", the best plan"}` : ""}</p>
            </section>
          );
        })}
      </div>
      <p className="pg-note">A nested loop looks up each payment&apos;s customer, 4 pages a time. A hash join reads all 25,000 pages of customers once. They cost the same at {fmt(CROSSOVER)} payments. The scale is logarithmic, from 1 to 1,000,000 rows.</p>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What the estimates cost</span>
          <p>{line}</p>
          <p className="pg-takeaway">The planner chose well for the rows it expected. When a plan is bad, compare expected and real rows, and repair the estimate.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the Picasso plan diagram project", href: "https://dsl.cds.iisc.ac.in/projects/PICASSO/" },
        { title: "PostgreSQL's row estimation examples", href: "https://www.postgresql.org/docs/current/row-estimation-examples.html" },
      ]} />

      <style>{`
        .dos-knob { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
        .dos-list { display: grid; gap: 10px; }
        .dos-q { border: 1px solid var(--line); border-left: 3px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 6px; min-width: 0; }
        .dos-q.bad { border-left-color: var(--pain); }
        .dos-q.good { border-left-color: var(--good); }
        .dos-q header { display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: baseline; }
        .dos-q code { font-size: .74rem; overflow-wrap: anywhere; }
        .dos-q p { margin: 0; }
        .dos-axis { position: relative; height: 30px; border: 1px solid var(--line); background: var(--surface); margin: 0 7px; }
        .dos-axis .zone { position: absolute; left: 0; top: 0; bottom: 0; background: var(--hl); border-right: 1px dashed var(--accent); }
        .dos-axis span { position: absolute; top: 2px; font-family: var(--f-code); font-size: .56rem; color: var(--ink-2); }
        .dos-axis .l { left: 6px; }
        .dos-axis .r { right: 6px; }
        .dos-q .est, .dos-q .act { width: 12px; height: 12px; border: 2px solid var(--accent); background: var(--surface); }
        .dos-q .act { background: var(--ink); border-color: var(--ink); }
        .dos-axis .est, .dos-axis .act { position: absolute; bottom: 2px; margin-left: -6px; transition: left .3s var(--ease); }
        .dos-axis .act { width: 6px; margin-left: -3px; }
        .dos-nums { display: flex; flex-wrap: wrap; gap: 2px 14px; font-size: .92rem; }
        .dos-nums i { display: inline-block; vertical-align: -1px; }
        .dos-nums b { font-family: var(--f-code); }
        .dos-why { font-size: .86rem; color: var(--ink-2); }
        .dos-plan { font-family: var(--f-code); font-size: .78rem; }
        .dos-q.bad .dos-plan { color: var(--pain); }
        @media (prefers-reduced-motion: reduce) { .dos-axis .est, .dos-axis .act { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
