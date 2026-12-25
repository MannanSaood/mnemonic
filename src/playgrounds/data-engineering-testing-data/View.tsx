"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHECKS, DAYS, GOOD, init, result, rows, step, type Mode, type Outcome } from "./model";

const SAY: Record<Outcome, string> = { stopped: "stopped", warned: "warned", ignored: "warning not read", unseen: "not noticed" };

export default function TestingData() {
  const { state: s, dispatch } = useModel(step, init);
  const r = result(s), day = DAYS.find((d) => d.id === s.day)!, table = rows(s.day);
  const hits = CHECKS.filter((c) => s.modes[c.id] !== "off").map((c) => ({ c, bad: c.failing(table) }));
  const bad = new Set(hits.flatMap((h) => h.bad)), sum = table.reduce((n, o) => n + o.euros, 0), usual = GOOD.reduce((n, o) => n + o.euros, 0);
  const count = CHECKS.filter((c) => s.modes[c.id] !== "off").length;
  return (
    <PgFrame title="Five bad days in one month" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="In one month, five loads bring bad rows. Your four checks: the id is unique, the customer is not empty, the status is a known word, the customer exists. How many of the five days do they find?"
        options={[{ value: "1", label: "One or two" }, { value: "4", label: "Four" }, { value: "5", label: "All five" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.ran} answer="4"
        explain="Each check is one short query. The fifth day is a file that broke off. All its rows are fine, so no check of single rows can see it." />
      {!s.ran && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the month with four checks</PgButton></div>}

      {s.ran && (
        <>
          <div className="detd-days" role="group" aria-label="The five bad days">
            {DAYS.map((d) => <button key={d.id} aria-pressed={d.id === s.day} className={r.days[d.id]} onClick={() => dispatch({ type: "day", value: d.id })}><b>Day {d.day}</b><span>{SAY[r.days[d.id]]}</span></button>)}
          </div>
          <div className="detd-two">
            <div>
              <span className="label">Day {day.day}: {day.name}</span>
              <table><thead><tr><th>id</th><th>customer</th><th>status</th><th>€</th></tr></thead>
                <tbody>{table.map((o, i) => <tr key={i} className={bad.has(i) ? "bad" : ""}><td>{o.id}</td><td>{o.customer || "(empty)"}</td><td>{o.status}</td><td>{o.euros}</td></tr>)}</tbody></table>
              <p className="muted">{table.length} rows, €{sum}. A normal day has {GOOD.length} rows and €{usual}.</p>
            </div>
            <div>
              <span className="label">Your checks</span>
              <ul className="detd-checks">
                {CHECKS.map((c) => {
                  const h = hits.find((x) => x.c.id === c.id);
                  return (
                    <li key={c.id}><span>{c.name}{h && h.bad.length > 0 && <em> found it</em>}</span>
                      <PgChoice<Mode> label={c.name} value={s.modes[c.id]} options={[{ value: "off", label: "off" }, { value: "warn", label: "warns" }, { value: "stop", label: "stops" }]} onChange={(value) => dispatch({ type: "mode", check: c.id, value })} /></li>
                  );
                })}
              </ul>
              <label className="detd-slide"><span>Your team really reads <b>{s.reads}</b> warnings a month</span><input type="range" min={0} max={40} value={s.reads} onChange={(e) => dispatch({ type: "reads", value: Number(e.target.value) })} /></label>
            </div>
          </div>
          <dl className="pg-stats" aria-live="polite">
            <div className={r.through ? "bad" : ""}><dt>Bad days nobody noticed</dt><dd>{r.through} of 5</dd></div>
            <div className={r.ignored ? "bad" : ""}><dt>Warnings</dt><dd>{r.warnings}{r.ignored ? ", too many" : ""}</dd></div>
            <div className={r.late > 3 ? "bad" : ""}><dt>Late for no reason</dt><dd>{r.late} {r.late === 1 ? "day" : "days"}</dd></div>
            <div><dt>Checks</dt><dd>{count}</dd></div>
          </dl>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your month</span>
            <p>{r.ignored ? `${r.warnings} warnings came, and your team reads ${s.reads}. After the first weeks nobody opens them any more, so checks that only warn are worth nothing.`
              : r.through === 0 ? `With ${count} checks, no bad day went by unnoticed. The report was late on ${r.late} ${r.late === 1 ? "day" : "days"} because a check was wrong${r.warnings ? `, and there were ${r.warnings} warnings to read` : ""}.`
                : `${r.through} of the 5 bad days went into the report and nobody noticed. ${r.days.half === "unseen" ? "One of them is day 28, on which rows are missing. A check has to count them." : ""}`}</p>
            <p className="pg-takeaway">Test today&apos;s rows and not only the code. A few checks that stop the load are worth more than many that warn.</p>
          </div>
        </>
      )}
      <PgSources links={[{ title: "dbt on data tests", href: "https://docs.getdbt.com/docs/build/data-tests" }]} />
      <p className="pg-note">The checks run on the rows you see. How often each one is wrong in a month is our assumption: 21 days for “within 5% of yesterday”, and one day at most for the others.</p>
    </PgFrame>
  );
}

const CSS = `
.detd-days { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.detd-days button { display: grid; gap: 2px; padding: 7px 8px; text-align: left; border: 1px solid var(--line); border-top: 3px solid var(--pain); background: var(--bg); color: var(--ink); font: inherit; font-size: .84rem; cursor: pointer; min-width: 0; }
.detd-days button.stopped, .detd-days button.warned { border-top-color: var(--good); }
.detd-days button[aria-pressed="true"] { background: var(--surface); box-shadow: 0 0 0 2px var(--accent); }
.detd-days span { font-size: .74rem; color: var(--ink-2); }
.detd-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 14px; }
.detd-two > div { display: grid; gap: 6px; align-content: start; min-width: 0; }
.detd-two table { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .78rem; margin: 0; }
.detd-two th, .detd-two td { text-align: left; padding: 3px 6px; border-bottom: 1px solid var(--line); }
.detd-two tr.bad td { background: var(--pain-bg); }
.detd-checks { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 6px; }
.detd-checks li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 10px; margin: 0; padding-bottom: 6px; border-bottom: 1px solid var(--line); font-size: .88rem; }
.detd-checks em { color: var(--pain); font-style: normal; font-weight: 600; }
.detd-slide { display: grid; gap: 4px; font-size: .88rem; }
.detd-slide input { width: 100%; accent-color: var(--accent); }
@media (max-width: 760px) { .detd-two { grid-template-columns: minmax(0, 1fr); } .detd-days { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;
