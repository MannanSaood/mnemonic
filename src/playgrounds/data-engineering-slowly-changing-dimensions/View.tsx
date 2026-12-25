"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { QUARTERS, init, report, reports, right, rows, step, stored, type Design, type Kind, type Question } from "./model";

const NAME: Record<Design, string> = { overwrite: "Overwrite the row", versions: "One row per period" };
const printed = report(0, () => "North");

export default function WhatWasTrue() {
  const { state: s, dispatch } = useModel(step, init);
  const old = reports(s, "overwrite")[0];
  return (
    <PgFrame title="Ana moves to the South" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`In January 2026 you printed the report for 2025: North €${printed.North}, South €${printed.South}. In July Ana moves to the South, and her row is overwritten. You run the 2025 report again. What does it say?`}
        options={[{ value: "same", label: "The same as in January" }, { value: "moved", label: "North €200, South €720" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={s.revealed} answer="moved"
        explain="A sale only knows that Ana bought something. The region comes from her row, and her row now says South for every year." />

      <div className="pg-req">
        <PgChoice<Kind> label="What happens" value={s.kind} options={[{ value: "move", label: "Ana moves" }, { value: "typo", label: "Someone finds a typo: she was always in the South" }]} onChange={(value) => dispatch({ type: "kind", value })} />
        <span className="label">In which quarter? Pick one</span>
        <div className="desc-q" role="radiogroup" aria-label="Quarter of the change">
          {QUARTERS.map((q, i) => <button key={q} role="radio" aria-checked={s.at === i} disabled={i === 0} onClick={() => dispatch({ type: "at", quarter: i })}>{q}</button>)}
        </div>
        {!s.happened && <PgButton primary onClick={() => dispatch({ type: "change" })}>Change her row</PgButton>}
        <PgChoice<Question> label="Question" value={s.question} options={[{ value: "then", label: "Where did we sell at the time?" }, { value: "now", label: "What did today's South customers buy?" }]} onChange={(value) => dispatch({ type: "question", value })} />
        <PgChoice label="History of logins" value={s.logins ? "all" : "region"} options={[{ value: "region", label: "Keep history of region" }, { value: "all", label: "Of the last login too" }]} onChange={(v) => dispatch({ type: "logins", on: v === "all" })} />
      </div>

      <div className="pg-sides" aria-live="polite">
        {(["overwrite", "versions"] as const).map((d) => {
          const ok = right(s, d);
          return (
            <section key={d} className="pg-side">
              <header><h4>{NAME[d]}</h4><span className={"pg-status" + (ok ? " done" : "")}>{!s.happened ? "before" : ok ? "right" : "wrong"}</span></header>
              <p className="muted">Customer table: {rows(s, d).toLocaleString("en")} rows</p>
              <ul className="desc-cust">
                {!s.happened || d === "overwrite"
                  ? <li><code>Ana</code><code>{s.happened ? "South" : "North"}</code><span>always</span></li>
                  : <><li><code>Ana</code><code>North</code><span>until {QUARTERS[s.at - 1]}</span></li><li className="new"><code>Ana</code><code>South</code><span>from {QUARTERS[s.at]}</span></li></>}
              </ul>
              <span className="label">Ana&apos;s sales are counted for</span>
              <div className="desc-strip" role="img" aria-label={QUARTERS.map((q, i) => `${q} ${stored(s, d, i)}`).join(", ")}>
                {QUARTERS.map((q, i) => <i key={q} className={stored(s, d, i) === "South" ? "south" : ""}>{stored(s, d, i)[0]}</i>)}
              </div>
              <table className="desc-rep">
                <thead><tr><th>Report</th><th>North</th><th>South</th></tr></thead>
                <tbody>{reports(s, d).map((r) => (
                  <tr key={r.year} className={r.right ? "" : "bad"}>
                    <td>{r.year}</td><td>€{r.got.North}</td><td>€{r.got.South}</td>
                  </tr>
                ))}</tbody>
              </table>
              {!ok && <p className="muted">{reports(s, d).filter((r) => !r.right).map((r) => `${r.year} should be €${r.want.North} and €${r.want.South}.`).join(" ")}</p>}
            </section>
          );
        })}
      </div>

      {s.happened && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your change</span>
          <p>{s.kind === "typo"
            ? "The old value was never true. Overwriting repairs both years, and a new period keeps the mistake in the past as if it had been real."
            : s.question === "now"
              ? "This question is about today's customers, so both tables give the right answer. The table with periods can answer the other question as well."
              : `You moved Ana in ${QUARTERS[s.at]}. With one overwritten row, the report for 2025 now says North €${old.got.North}${old.right ? "" : `, and it should say €${old.want.North}`}. With one row per period, both years are right.`}
            {s.logins && " Keeping every login makes 2,190 rows out of 3 customers, and no report asks for them."}</p>
          <p className="pg-takeaway">Ask of each change: was the old value true once? If it was, keep it with its dates. If it never was, overwrite it.</p>
        </div>
      )}
      <PgSources links={[{ title: "Kimball Group on type 2 changes", href: "https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/type-2/" }, { title: "dbt snapshots", href: "https://docs.getdbt.com/docs/build/snapshots" }]} />
    </PgFrame>
  );
}

const CSS = `
.desc-q { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 2px; }
.desc-q button { border: 1px solid var(--line); background: var(--surface); padding: 5px 2px; font-family: var(--f-code); font-size: .7rem; }
.desc-q button[aria-checked="true"] { background: var(--accent); color: var(--accent-ink); }
.desc-q button:disabled { opacity: .4; }
.pg-req > .pg-btn.primary { justify-self: start; }
.desc-cust { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; min-height: 58px; align-content: start; }
.desc-cust li { display: grid; grid-template-columns: 3em 4em minmax(0, 1fr); gap: 6px; padding: 3px 8px; background: var(--surface); border-left: 3px solid var(--line); font-size: .82rem; }
.desc-cust li.new { border-left-color: var(--good); }
.desc-cust code { background: none; padding: 0; font-size: .78rem; }
.desc-strip { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 2px; }
.desc-strip i { font-style: normal; font-family: var(--f-code); font-size: .74rem; text-align: center; border: 1px solid var(--line); background: var(--surface); }
.desc-strip i.south { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.desc-rep { width: 100%; border-collapse: collapse; font-size: .84rem; }
.desc-rep th, .desc-rep td { text-align: left; border-bottom: 1px solid var(--line); padding: 3px 4px; font-family: var(--f-code); font-size: .78rem; }
.desc-rep tr.bad td { background: var(--pain-bg); color: var(--pain); }
@media (max-width: 640px) { .desc-q { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
`;
