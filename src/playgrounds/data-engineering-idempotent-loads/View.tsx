"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { init, right, source, step, table, total, tuesday, type Design } from "./model";

const NAME: Record<Design, { title: string; sub: string }> = {
  append: { title: "Append", sub: "INSERT each row" },
  merge: { title: "Merge", sub: "update by id, or insert" },
  replace: { title: "Replace the day", sub: "delete and insert, in one transaction" },
};
const DESIGNS: Design[] = ["append", "merge", "replace"];

export default function IdempotentLoads() {
  const { state: s, dispatch } = useModel(step, init);
  const want = total(source(s)), app = total(tuesday(table(s, "append")));
  return (
    <PgFrame title="Run the job again" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A job inserts Tuesday's six orders, €230 in all. It stops after three of them, which are €125, and runs again from the start. What does the table say for Tuesday?"
        options={[{ value: "230", label: "€230" }, { value: "355", label: "€355" }, { value: "460", label: "€460" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.runs > 1} answer="355"
        explain="The first three orders were already in the table, and the second run did not know. It ended without an error." />

      <div className="pg-req">
        <label className="deil-stop">
          <span>The first run stops after <b>{s.stop} of 6</b> orders.</span>
          <input type="range" min={0} max={5} value={s.stop} onChange={(e) => dispatch({ type: "stop", after: Number(e.target.value) })} />
        </label>
        <div className="deil-row"><span>Between the runs</span>
          <PgChoice label="What changes at the source" value={s.cancelled ? "yes" : "no"} options={[{ value: "no", label: "nothing changes" }, { value: "yes", label: "order T4 is cancelled" }]} onChange={(v) => dispatch({ type: "cancelled", on: v === "yes" })} />
        </div>
        <div className="deil-row"><span>Which day to load</span>
          <PgChoice label="How the job knows its day" value={s.clock ? "clock" : "told"} options={[{ value: "told", label: "the job is told: Tuesday" }, { value: "clock", label: "now() minus a day, second run on Thursday" }]} onChange={(v) => dispatch({ type: "clock", on: v === "clock" })} />
        </div>
        <div className="pg-actions">
          <PgButton primary disabled={s.runs >= 4} onClick={() => dispatch({ type: "run" })}>{s.runs === 0 ? "Run the job" : "Run it again"}</PgButton>
          <PgButton disabled={s.runs === 0} onClick={() => dispatch({ type: "again" })}>Empty the tables</PgButton>
          <span className="muted" aria-live="polite">{s.runs === 0 ? "Not run yet." : s.runs === 1 ? "Run 1 has stopped." : `${s.runs} runs. Run 1 stopped, the ${s.runs === 2 ? "other" : "others"} ended well.`}</span>
        </div>
      </div>

      <div className="deil-tables" aria-live="polite">
        {DESIGNS.map((d) => {
          const t = table(s, d), sum = total(tuesday(t)), ok = right(s, d), seen = new Set<string>();
          return (
            <section key={d} className={"deil-table" + (s.runs < 2 ? "" : ok ? " ok" : " bad")}>
              <h4>{NAME[d].title}</h4>
              <p className="muted">{NAME[d].sub}</p>
              <ul>
                {t.map((r, i) => {
                  const twice = seen.has(r.id), stale = r.day === "Tue" && !source(s).some((x) => x.id === r.id);
                  seen.add(r.id);
                  return <li key={r.id + i} className={twice ? "twice" : stale ? "stale" : r.day === "Tue" ? "" : "other"}><code>{r.id}</code><code>€{r.euros}</code>{twice ? <span>again</span> : stale ? <span>cancelled</span> : null}</li>;
                })}
              </ul>
              <p className="deil-sum">Tuesday <b>€{sum}</b>{s.runs > 1 && <small>{ok ? "right" : `should be €${want}`}</small>}</p>
            </section>
          );
        })}
      </div>

      {s.runs > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your runs</span>
          <p>{s.clock
            ? `The second run started on Thursday and asked the clock for its day, so it loaded Wednesday. Tuesday was never finished in any of the tables, and the job reports success.`
            : `You ran the job ${s.runs} times. Appending says €${app}, merging €${total(tuesday(table(s, "merge")))}, and replacing €${total(tuesday(table(s, "replace")))}. The source says €${want}.`}
            {!s.clock && s.cancelled && " Merging updates what it is given. It never hears about a row that is no longer there."}</p>
          <p className="pg-takeaway">A job will run twice. Tell it which day it is for, and let it replace that day in one step. Then the number of runs does not matter.</p>
        </div>
      )}
      <PgSources links={[{ title: "Airflow's best practices", href: "https://airflow.apache.org/docs/apache-airflow/stable/best-practices.html" }, { title: "dbt on incremental models", href: "https://docs.getdbt.com/docs/build/incremental-models-overview" }]} />
    </PgFrame>
  );
}

const CSS = `
.deil-stop { display: grid; gap: 4px; }
.deil-stop input { width: 100%; accent-color: var(--accent); }
.deil-row { display: grid; grid-template-columns: 9em minmax(0, 1fr); gap: 6px 10px; align-items: center; font-size: .9rem; }
.deil-row .pg-choice { justify-self: start; }
.deil-tables { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.deil-table { border: 1px solid var(--line); background: var(--bg); padding: 10px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.deil-table.ok { border-color: var(--good); }
.deil-table.bad { border-color: var(--pain); }
.deil-table h4 { margin: 0; }
.deil-table ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.deil-table li { display: flex; flex-wrap: wrap; gap: 2px 8px; padding: 1px 6px; background: var(--surface); border-left: 3px solid var(--accent); font-size: .74rem; }
.deil-table li.other { border-left-color: var(--line); opacity: .6; }
.deil-table li.twice, .deil-table li.stale { border-left-color: var(--pain); background: var(--pain-bg); }
.deil-table li code { background: none; padding: 0; font-size: .74rem; }
.deil-sum { margin: 0; display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: baseline; }
.deil-table.bad .deil-sum small { color: var(--pain); }
.deil-table.ok .deil-sum small { color: var(--good); }
@media (max-width: 640px) { .deil-row { grid-template-columns: minmax(0, 1fr); } .deil-tables { grid-template-columns: minmax(0, 1fr); } .deil-table ul { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;
