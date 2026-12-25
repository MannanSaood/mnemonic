"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { EVENTS, ORDERS, TODAY, TRUE_TOTAL, init, step, table, total, type Design } from "./model";

const NAME: Record<Design, { title: string; sub: string }> = {
  result: { title: "Kept the result", sub: "Cleaned on the way in. The events were not stored." },
  raw: { title: "Kept the events", sub: "Stored as they came. The table is built from them." },
};

export default function Layers() {
  const { state: s, dispatch } = useModel(step, init);
  const a = table(s, "result"), b = table(s, "raw"), done = s.built !== null, fixes = Number(s.rules.refund) + Number(s.rules.country);
  const wrong = a.filter((r) => !r.ok).length;
  return (
    <PgFrame title="A rule was wrong for a month" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="For a month, a job counted refunds twice and dropped orders from Ireland. One team stored only the cleaned table. The other also stored the events as they came. Who can repair the month?"
        options={[{ value: "both", label: "Both, by fixing the rule" }, { value: "raw", label: "Only the team with the events" }, { value: "none", label: "Neither" }]}
        value={s.guess} onChange={(value) => dispatch({ type: "guess", value })} revealed={done} answer="raw"
        explain="A fixed rule needs something to run on. The first team can use it for new events and has nothing left of most old ones." />

      <div className="pg-req">
        <span className="label">Events of the month. Today is day {TODAY}</span>
        <ul className="delt-events">
          {EVENTS.map((e, i) => (
            <li key={i} className={e.day > TODAY - s.keep ? "" : "gone"}>
              <code>day {e.day}</code><code>{e.order}</code><span>{e.kind}</span><code>{e.euros < 0 ? "−" : ""}€{Math.abs(e.euros)}</code><code>{e.country}</code>
            </li>
          ))}
        </ul>
        <label className="delt-keep">
          <span>The source system keeps events for <b>{s.keep} {s.keep === 1 ? "day" : "days"}</b>. The faded ones are gone there.</span>
          <input type="range" min={0} max={31} value={s.keep} onChange={(e) => dispatch({ type: "keep", days: Number(e.target.value) })} />
        </label>
      </div>

      <div className="pg-req">
        <span className="label">Two faults in the rules. Fix them, then build again</span>
        <div className="pg-actions">
          <button className="pg-btn" aria-pressed={s.rules.refund} onClick={() => dispatch({ type: "fix", rule: "refund" })}>{s.rules.refund ? "✓ " : ""}Count a refund once</button>
          <button className="pg-btn" aria-pressed={s.rules.country} onClick={() => dispatch({ type: "fix", rule: "country" })}>{s.rules.country ? "✓ " : ""}Accept Ireland (IE)</button>
          <PgButton primary disabled={fixes === 0} onClick={() => dispatch({ type: "rebuild" })}>Build the month again</PgButton>
        </div>
      </div>

      <div className="pg-sides" aria-live="polite">
        {(["result", "raw"] as const).map((d) => {
          const rows = d === "result" ? a : b, t = total(rows);
          return (
            <section key={d} className="pg-side">
              <header><h4>{NAME[d].title}</h4><span className={"pg-status" + (t === TRUE_TOTAL ? " done" : "")}>{t === TRUE_TOTAL ? "right" : "wrong"}</span></header>
              <p className="muted">{NAME[d].sub}</p>
              <ul className="delt-rows">
                {rows.map((r) => (
                  <li key={r.order} className={r.repaired ? "fixed" : r.ok ? "" : "bad"}>
                    <code>{r.order}</code><code>{r.net === null ? "no row" : `${r.net < 0 ? "−" : ""}€${Math.abs(r.net)}`}</code><span>{r.repaired ? "repaired" : r.ok ? "" : `should be €${r.want}`}</span>
                  </li>
                ))}
              </ul>
              <p className="delt-total">Total <b>€{t}</b><span>true: €{TRUE_TOTAL}</span></p>
            </section>
          );
        })}
      </div>

      {done && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your repair</span>
          <p>Of {ORDERS.length} orders, {wrong} {wrong === 1 ? "is" : "are"} still wrong where only the result was kept, and {b.filter((r) => !r.ok).length} where the events were kept.{!(s.built!.refund && s.built!.country) && " One fault is still in the rules. With the events, you can find it next week and build once more."}{wrong > 0 && a.some((r) => r.repaired) && ` The source still had part of the month, and that saved ${a.filter((r) => r.repaired).length}.`}</p>
          <p className="pg-takeaway">Store what arrives before you judge it. A wrong rule is then a second run, and not a loss.</p>
        </div>
      )}
      <PgSources links={[{ title: "Data Engineering Zoomcamp", href: "https://github.com/DataTalksClub/data-engineering-zoomcamp" }, { title: "Fundamentals of Data Engineering", href: "https://www.oreilly.com/library/view/fundamentals-of-data/9781098108298/" }]} />
    </PgFrame>
  );
}

const CSS = `
.delt-events, .delt-rows { list-style: none; margin: 0 !important; padding: 0 !important; display: grid; gap: 2px; }
.delt-events { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px 10px; }
.delt-events li { display: grid; grid-template-columns: 4em 2em minmax(0, 1fr) 3em 2em; gap: 6px; padding: 2px 6px; background: var(--surface); font-size: .8rem; }
.delt-events li.gone { opacity: .45; }
.delt-events code, .delt-rows code { background: none; padding: 0; font-size: .74rem; }
.delt-keep { display: grid; gap: 4px; font-size: .92rem; }
.delt-keep input { width: 100%; accent-color: var(--accent); }
.delt-rows li { display: grid; grid-template-columns: 2.4em 4.4em minmax(0, 1fr); gap: 6px; padding: 2px 8px; background: var(--surface); border-left: 3px solid var(--line); font-size: .82rem; }
.delt-rows li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.delt-rows li.fixed { border-left-color: var(--good); background: var(--good-bg); }
.delt-total { margin: 0; display: flex; justify-content: space-between; gap: 8px; }
.delt-total span { color: var(--ink-2); }
@media (max-width: 640px) { .delt-events { grid-template-columns: minmax(0, 1fr); } }
`;
