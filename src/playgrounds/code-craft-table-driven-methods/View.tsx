"use client";
import { Fragment, useState } from "react";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  NEW, PARCELS, ZONES, badRow, chainDone, chainWrong, comparisons, count, dead, init, refused, step, tableDone, tableWrong,
  type Wrong, type Zone,
} from "./model";

const kg = (w: number) => (w / 10).toFixed(1);
const money = (c: number | null) => (c === null ? "an error" : (c / 100).toFixed(2));
const n = (k: number, one: string) => `${k} ${k === 1 ? one : one + "s"}`;
const ZONE: Record<Zone, string> = { home: "home", eu: "EU" };
type Guess = "new" | "old" | "error";

function Result({ wrong }: { wrong: Wrong[] }) {
  if (!wrong.length) return <p>All {PARCELS} parcels get the right fee.</p>;
  return (
    <>
      <p><b>{count(wrong)} of {PARCELS} parcels get the wrong fee.</b>{wrong.every((w) => w.got !== null) && " No error is reported."}</p>
      <ul>
        {wrong.slice(0, 3).map((w) => (
          <li key={`${w.zone}${w.from}`}>{ZONE[w.zone]}, {w.from === w.to ? kg(w.from) : `${kg(w.from)} to ${kg(w.to)}`} kg: charged {money(w.got)}, should be {money(w.want)}</li>
        ))}
        {wrong.length > 3 && <li>and {n(wrong.length - 3, "more range")}</li>}
      </ul>
    </>
  );
}

export default function TablePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const cw = chainWrong(st), tw = tableWrong(st), stop = refused(st), bad = badRow(st);
  const done = chainDone(st) && tableDone(st);
  const cmp = comparisons(st);
  const rowIn = st.rows.some((r) => r.upTo === NEW);

  const slot = (label: string, onClick: () => void, placed: boolean) => (
    <button className="cctdm-slot" onClick={onClick} aria-label={label}>{placed ? "move here" : "+ insert here"}</button>
  );

  return (
    <PgFrame title="One price list, written twice" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="You add the new 2 kg line at the end of the if-chain, after the 20 kg line. What is a 1.5 kg parcel charged?"
        options={[{ value: "new", label: "The new fee" }, { value: "old", label: "The old fee" }, { value: "error", label: "An error" }]}
        value={guess} onChange={setGuess} revealed={st.shadowed || done} answer="old"
        explain="The chain stops at the first line that is true. 1.5 kg is already under 5 kg, so the new line is never reached, and nothing reports it."
      />
      <div className="pg-req">
        <span className="label">The carrier&rsquo;s new price list</span>
        <p>&ldquo;Parcels up to and including 2 kg now cost 6.50 at home and 11.00 to the EU.&rdquo;</p>
      </div>
      <p className="pg-rule"><b>Make the change in both versions.</b> Choose where the new line goes. Click a comparison to change it. Every parcel from 0.1 to 20.0 kg is priced after each edit.</p>

      <div className="pg-sides cctdm-sides">
        <div className="pg-side">
          <header><h4>If-chains</h4><span className={"pg-status" + (cw.length ? "" : " done")}>{cw.length ? `${count(cw)} wrong` : "correct"}</span></header>
          {ZONES.map((z) => {
            const lines = st.chain[z], placed = lines.some((l) => l.upTo === NEW);
            return (
              <div key={z} className="cctdm-code">
                <span className="label">{ZONE[z]}</span>
                {lines.map((l, i) => {
                  const gone = dead(lines, i);
                  return (
                    <Fragment key={l.upTo}>
                      {slot(`${ZONE[z]} chain: put the 2 kg line before the ${kg(l.upTo)} kg line`, () => dispatch({ type: "line", zone: z, at: i }), placed)}
                      <div className={"cctdm-line" + (l.upTo === NEW ? " new" : "") + (gone ? " dead" : "")}>
                        <span>if kg <button className="cctdm-op" onClick={() => dispatch({ type: "op", zone: z, i })} aria-label={`${ZONE[z]}, ${kg(l.upTo)} kg line: comparison is ${l.op === "<=" ? "up to and including" : "less than"}. Change it`}>{l.op}</button> {kg(l.upTo)}: {money(l.fee)}</span>
                        {gone && <em>never reached</em>}
                      </div>
                    </Fragment>
                  );
                })}
                {slot(`${ZONE[z]} chain: put the 2 kg line at the end`, () => dispatch({ type: "line", zone: z, at: lines.length }), placed)}
              </div>
            );
          })}
          <div className={"cctdm-out" + (cw.length ? " bad" : "")} aria-live="polite"><Result wrong={cw} /></div>
        </div>

        <div className="pg-side">
          <header><h4>Table</h4><span className={"pg-status" + (stop || tw.length ? "" : " done")}>{stop ? "will not start" : tw.length ? `${count(tw)} wrong` : "correct"}</span></header>
          <div className="cctdm-code">
            <span className="label">rows: up to kg, home, EU</span>
            {st.rows.map((r, i) => (
              <Fragment key={r.upTo}>
                {slot(`Table: put the 2 kg row before the ${kg(r.upTo)} kg row`, () => dispatch({ type: "row", at: i }), rowIn)}
                <div className={"cctdm-line cctdm-row" + (r.upTo === NEW ? " new" : "") + (i === bad ? " dead" : "")}>
                  <span>{kg(r.upTo)}</span><span>{money(r.home)}</span><span>{money(r.eu)}</span>
                </div>
              </Fragment>
            ))}
            {slot("Table: put the 2 kg row at the end", () => dispatch({ type: "row", at: st.rows.length }), rowIn)}
          </div>
          <div className="cctdm-code">
            <span className="label">the only lookup</span>
            <div className="cctdm-line"><span>first row where kg <button className="cctdm-op" onClick={() => dispatch({ type: "tableOp" })} aria-label={`Table lookup: comparison is ${st.op === "<=" ? "up to and including" : "less than"}. Change it`}>{st.op}</button> up to</span></div>
          </div>
          <label className="cctdm-check"><input type="checkbox" checked={st.guard} onChange={() => dispatch({ type: "guard" })} /> Check at start-up that the limits rise</label>
          <div className={"cctdm-out" + (stop || tw.length ? " bad" : "")} aria-live="polite">
            {stop
              ? <p><b>The service refuses to start.</b> Row {bad + 1} says {kg(st.rows[bad].upTo)} kg after {kg(st.rows[bad - 1].upTo)} kg. No parcel was priced.</p>
              : <Result wrong={tw} />}
          </div>
        </div>
      </div>

      <dl className="pg-stats cctdm-stats">
        <div><dt>Comparisons: chains</dt><dd>{cmp.chain}</dd></div>
        <div><dt>Comparisons: table</dt><dd>{cmp.table}</dd></div>
        <div><dt>Your edits: chains</dt><dd>{st.edits.chain}</dd></div>
        <div><dt>Your edits: table</dt><dd>{st.edits.table}</dd></div>
      </dl>

      {done && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What this request cost</span>
          <p className="pg-takeaway">
            The chains took you {n(st.edits.chain, "edit")}, and one version of them priced {n(st.worst, "parcel")} wrongly without a word. The table took {n(st.edits.table, "edit")}.
            The chains hold {cmp.chain} comparisons that each have to be right. The table holds one, and a short check can read every row. When branches differ only in their values, write the values as a table.
          </p>
          <p className="pg-rule">Now break the table: move the 2 kg row to the end, with the start-up check on and then off.</p>
        </div>
      )}
      <PgSources links={[
        { title: "Rob Pike's rules of programming (rule 5, data dominates)", href: "https://www.cs.unc.edu/~stotts/COMP590-059-f24/robsrules.html" },
        { title: "Code Complete, chapter 18", href: "https://www.oreilly.com/library/view/code-complete-2nd/0735619670/ch18.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.cctdm-code { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 2px; }
.cctdm-line { font-family: var(--f-code); font-size: .78rem; line-height: 1.7; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 8px; padding: 1px 6px; border-left: 3px solid transparent; }
.cctdm-line.new { background: var(--hl); border-left-color: var(--accent); }
.cctdm-line.dead { background: var(--pain-bg); border-left-color: var(--pain); }
.cctdm-line em { color: var(--pain); font-style: normal; font-size: .7rem; }
.cctdm-row { display: grid; grid-template-columns: 1fr 1fr 1fr; }
.cctdm-op { font: inherit; border: 1px solid var(--accent); background: var(--bg); color: var(--accent); padding: 0 6px; min-width: 2.4em; }
.cctdm-slot { font-family: var(--f-code); font-size: .64rem; color: var(--ink-2); border: 1px dashed var(--line); background: transparent; padding: 2px 6px; text-align: left; }
.cctdm-slot:hover, .cctdm-slot:focus-visible { color: var(--accent); border-color: var(--accent); }
.cctdm-out { border-left: 3px solid var(--good); padding: 4px 8px; font-size: .92rem; display: grid; gap: 4px; }
.cctdm-out.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.cctdm-out p { margin: 0; }
.cctdm-out ul { margin: 0; padding-left: 1.1em; }
.cctdm-check { display: flex; gap: 8px; align-items: center; font-size: .9rem; }
@media (max-width: 760px) { .cctdm-sides { grid-template-columns: minmax(0, 1fr); } .cctdm-stats { grid-template-columns: 1fr 1fr; } }
`;
