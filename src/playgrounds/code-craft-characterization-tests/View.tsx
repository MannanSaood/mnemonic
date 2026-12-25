"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  AMOUNTS, DAYS, LINES, SLIP, TABLE, casesOf, differs, escaped, fee, get, id, init, linesRun, money, pointed, step,
  type Plan,
} from "./model";

const n = (k: number, one: string) => `${k} ${k === 1 ? one : one + "s"}`;
type Guess = "yes" | "no";

export default function CharacterizationPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const lines = linesRun(casesOf(st));
  const reds = st.red ?? [];
  const points = pointed(st);
  const out = st.shipped ? escaped(st) : [];
  const last = st.last ? get(st.last) : null;

  return (
    <PgFrame title="Write down what it does" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="You record cases that run every line of an old function. A tidied version passes them all. Does it do the same as the old one?"
        options={[{ value: "yes", label: "Yes, every line was checked" }, { value: "no", label: "Not necessarily" }]}
        value={guess}
        onChange={setGuess}
        revealed={st.shipped}
        answer="no"
        explain="Running a line with one value says nothing about the value where its answer changes. The differences sit at the limits, such as day 3 or an amount of zero."
      />

      <p className="pg-rule"><b>Nobody can explain this late-fee function. Tap an invoice to run it and record the fee.</b> A colleague has tidied the code. Your recorded cases decide what gets noticed.</p>

      <div className="ct-bar">
        <PgChoice<Plan> label="Plan" value={st.plan} onChange={(plan) => dispatch({ type: "plan", plan })}
          options={[{ value: "monthly", label: "Monthly plan" }, { value: "annual", label: "Annual plan" }]} />
      </div>
      <div className="ct-wrap">
        <table className="ct-table">
          <caption>Late fee for an invoice of this amount, this many days late</caption>
          <thead><tr><th scope="col">Days</th>{AMOUNTS.map((a) => <th key={a} scope="col">{a}.00</th>)}</tr></thead>
          <tbody>
            {DAYS.map((days) => (
              <tr key={days}>
                <th scope="row">{days}</th>
                {AMOUNTS.map((amount) => {
                  const c = { plan: st.plan, days, amount }, key = id(c);
                  const on = st.recorded.includes(key), red = reds.includes(key), miss = st.shipped && differs(c, st.slips);
                  return (
                    <td key={amount}>
                      <button aria-pressed={on} disabled={st.shipped} className={(on ? "on" : "") + (red ? " red" : "") + (miss ? " miss" : "")}
                        aria-label={`${amount}.00, ${days} days late: ${on ? `recorded, ${money(fee(c))}` : "not recorded"}${red ? `, now ${money(fee(c, st.slips))}` : ""}${miss ? `, customers now pay ${money(fee(c, st.slips))}` : ""}`}
                        onClick={() => dispatch({ type: "record", key })}>
                        {on || miss ? money(fee(c)) : "·"}
                        {(red || miss) && <small>now {money(fee(c, st.slips))}</small>}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ct-last" aria-live="polite">
        {last ? <>Recorded: {last.plan}, {last.amount}.00, {last.days} days late gives a fee of <b>{money(fee(last))}</b>.{last.amount === 0 && last.days > 3 ? " An empty invoice gets a fee. It looks wrong. Record it anyway, and ask." : ""}</> : "Nothing recorded yet. You learn what the function does by running it."}
      </p>

      <div className="pg-actions">
        <PgButton disabled={st.shipped} onClick={() => dispatch({ type: "example", which: "lines" })}>Record one case per line</PgButton>
        <PgButton disabled={st.shipped} onClick={() => dispatch({ type: "example", which: "edges" })}>Record around the limits</PgButton>
        <PgButton primary disabled={!st.recorded.length || st.shipped} onClick={() => dispatch({ type: "run" })}>Run them on the tidied code</PgButton>
        <PgButton disabled={st.red === null || st.shipped} onClick={() => dispatch({ type: "ship" })}>Ship it</PgButton>
      </div>

      <div aria-live="polite" className="ct-run">
        {st.red === null && <p className="pg-empty">{st.recorded.length ? "The tidied code has not been run against these cases yet." : "Record at least one case first."}</p>}
        {st.red !== null && (reds.length === 0
          ? <p className="ct-msg">All {n(st.recorded.length, "recorded case")} still give the same fee.</p>
          : <p className="ct-msg bad"><b>{n(reds.length, "recorded case")} changed.</b> The red cells show the old fee and the new one.</p>)}
        {!st.shipped && points.map((s) => (
          <div key={s} className="ct-diff">
            <span className="label">{SLIP[s].title}</span>
            <code>- {SLIP[s].was}</code>
            <code>+ {SLIP[s].now}</code>
            <PgButton onClick={() => dispatch({ type: "restore", slip: s })}>Put the old behaviour back</PgButton>
          </div>
        ))}
      </div>

      <dl className="pg-stats ct-stats">
        <div><dt>Recorded cases</dt><dd>{st.recorded.length} of {TABLE.length}</dd></div>
        <div><dt>Lines run</dt><dd>{lines} of {LINES}</dd></div>
        <div className={reds.length ? "bad" : ""}><dt>Red now</dt><dd>{st.red === null ? "–" : reds.length}</dd></div>
        <div><dt>Slips caught</dt><dd>{st.fixed.length}</dd></div>
      </dl>

      {st.shipped && (
        <div className="pg-result">
          {st.slips.length > 0 && <ul className="ct-out">{st.slips.map((s) => <li key={s}><b>{SLIP[s].title}.</b> {SLIP[s].hurt}</li>)}</ul>}
          <p><b>{out.length ? `Shipped. ${out.length} of the ${TABLE.length} invoices in the table now get a different fee.` : `Shipped. All ${TABLE.length} invoices in the table get the same fee as before.`}</b></p>
          <p className="pg-takeaway">
            Your {n(st.recorded.length, "case")} ran {lines} of {LINES} lines and caught {n(st.fixed.length, "slip")} of 3.
            {out.length
              ? ` ${reds.length ? "You shipped with red cases, and the rest" : "The rest"} changed where nothing was recorded. Look at both plans, and at the cells beside each limit.`
              : " You recorded the cells where the answer changes, so no slip had a place to hide."}
            {" "}A recorded case protects one input. Spend them where the code makes a decision.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Michael Feathers, Characterization Testing", href: "https://michaelfeathers.silvrback.com/characterization-testing" },
        { title: "the Gilded Rose kata", href: "https://github.com/emilybache/GildedRose-Refactoring-Kata" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ct-wrap { overflow-x: auto; }
.ct-table { border-collapse: collapse; width: 100%; table-layout: fixed; margin: 0; }
.ct-table caption { text-align: left; font-size: .82rem; color: var(--ink-2); padding-bottom: 4px; }
.ct-table th { font-family: var(--f-code); font-size: .64rem; font-weight: 600; padding: 3px 2px; text-align: center; color: var(--ink-2); border: 0; background: none; }
.ct-table td { padding: 1px; border: 0; }
.ct-table td button { width: 100%; min-height: 36px; padding: 2px 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); font-family: var(--f-code); font-variation-settings: "wdth" 80; font-size: .72rem; display: grid; align-content: center; justify-items: center; line-height: 1.25; opacity: 1; }
.ct-table td button.on { border-color: var(--accent); color: var(--ink); font-weight: 700; }
.ct-table td button.miss { background: var(--pain-bg); border: 1px dashed var(--pain); color: var(--ink); }
.ct-table td button.red { background: var(--pain-bg); border: 1px solid var(--pain); }
.ct-table small { font-size: .58rem; font-weight: 400; color: var(--pain); }
.ct-last, .ct-msg { margin: 0; font-size: .95rem; }
.ct-msg { border-left: 3px solid var(--good); background: var(--good-bg); padding: 6px 10px; }
.ct-msg.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.ct-run { display: grid; gap: 8px; }
.ct-diff { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 4px; justify-items: start; }
.ct-diff code { font-size: .74rem; overflow-wrap: anywhere; background: none; }
.ct-out { margin: 0; padding-left: 1.1em; display: grid; gap: 4px; }
@media (max-width: 760px) { .ct-stats { grid-template-columns: 1fr 1fr; } }
`;
