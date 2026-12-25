"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, CUSTOMERS, LISTS, TERMS, counts, init, loads, step, tally, total, totals } from "./model";

export default function OverlapPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const t = totals(st), load = loads(st), c = counts(st), sum = total(st);
  const shown = load.map((k) => tally(k, st.terms)), wrong = shown.filter((n, i) => n !== (load[i] > 0 ? 1 : 0)).length;
  const chosen = TERMS.filter((x) => st.terms[x.id]);
  return (
    <PgFrame title="Twelve customers, three lists" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="An outage hit three products. Their lists name 7, 6 and 5 customers, and the company has 12 customers. Could it be that nobody is on two lists?"
        options={[{ value: "yes", label: "Yes, if the lists differ" }, { value: "six", label: "No, at least 6 names are repeats" }, { value: "depends", label: "Compare the lists to know" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="six"
        explain={<>18 names have 12 customers to go to. The first 12 names can all be different people. The other 6 have nobody new left. You know that from the sizes, before you compare a single name.</>}
      />

      <div className="pg-card">
        <span className="label">1 · Put the names on customers</span>
        <div className="mpi-wrap">
          {LISTS.map((l, i) => (
            <div key={l.id} className="mpi-list">
              <div className="mpi-head"><span>{l.label} <small>{st.lists[i].length} of {st.sizes[i]} placed</small></span>
                <span className="mpi-step">
                  <button className="pg-btn" aria-label={`Shorter list: ${l.label}`} disabled={st.sizes[i] <= 1} onClick={() => dispatch({ type: "size", list: i, by: -1 })}>−</button>
                  <button className="pg-btn" aria-label={`Longer list: ${l.label}`} disabled={st.sizes[i] >= CUSTOMERS} onClick={() => dispatch({ type: "size", list: i, by: 1 })}>+</button>
                </span></div>
              <div className="mpi-row">
                {load.map((_, n) => (
                  <button key={n} className="mpi-cell" aria-pressed={st.lists[i].includes(n)} aria-label={`${l.label}: customer ${n + 1}`} onClick={() => dispatch({ type: "toggle", list: i, customer: n })} />
                ))}
              </div>
            </div>
          ))}
          <div className="mpi-list">
            <div className="mpi-head"><span>Messages each customer gets</span></div>
            <div className="mpi-row">{load.map((k, n) => <span key={n} className={"mpi-num" + (k > 1 ? " bad" : k === 1 ? " good" : "")} aria-label={`Customer ${n + 1}: ${k}`}>{k}</span>)}</div>
          </div>
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "fill", how: "spread" })}>Spread them out</PgButton>
          <PgButton onClick={() => dispatch({ type: "fill", how: "outage" })}>Yesterday’s outage</PgButton>
          <PgButton onClick={() => dispatch({ type: "fill", how: "clear" })}>Clear</PgButton>
        </div>
        <p className="muted" aria-live="polite">{t.full
          ? <>All {t.names} names are placed: {t.reached} customers and {t.repeats} repeats. The sizes force at least {t.forced}.</>
          : <>{t.placed} of {t.names} names placed, {t.repeats} repeats so far. A full list moves its first name when you pick a new customer.</>}</p>
      </div>

      <div className="pg-card">
        <span className="label">2 · Count the customers from the lists</span>
        <div className="pg-actions" role="group" aria-label="Terms of the count">
          {TERMS.map((x) => <button key={x.id} className="pg-btn mpi-term" aria-pressed={st.terms[x.id]} onClick={() => dispatch({ type: "term", id: x.id })}>{x.label} ({c[x.id]})</button>)}
        </div>
        <div className="mpi-list">
          <div className="mpi-head"><span>How often each customer is counted</span></div>
          <div className="mpi-row">{shown.map((n, i) => <span key={i} className={"mpi-num" + (n === (load[i] > 0 ? 1 : 0) ? (load[i] ? " good" : "") : " bad")} aria-label={`Customer ${i + 1} counted ${n} times`}>{n < 0 ? `−${-n}` : n}</span>)}</div>
        </div>
        <p className="mpi-sum" aria-live="polite">{chosen.length ? chosen.map((x, i) => `${x.id === "pairs" ? "− " : i ? "+ " : ""}${c[x.id]}`).join(" ") : "nothing"} = <b>{sum}</b>, and {t.reached} customers are on a list. {t.placed === 0 ? "" : wrong ? `${wrong} ${wrong === 1 ? "customer is" : "customers are"} counted wrongly.` : "Everybody is counted once."}</p>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your lists say</span>
        {!t.full ? <p>Place all {t.names} names, by hand or with Spread them out.</p>
          : <p className="pg-takeaway">{t.forced > 0
            ? <>{t.names} names for {CUSTOMERS} customers: at least {t.forced} {t.forced === 1 ? "name is a repeat" : "names are repeats"}, and one customer is on {Math.ceil(t.names / CUSTOMERS)} lists or more, wherever you put them.</>
            : <>{t.names} names fit on {CUSTOMERS} customers, so the sizes force no repeat. They do not rule one out either.</>}
            {" "}In your placement {t.reached} customers are hit: {c.lists} names − {c.pairs} in pairs + {c.all} in all three = {t.reached}. {t.repeats ? <>One message per name would send {t.repeats} too many.</> : <>One message per name would be right here, by luck.</>}</p>}
      </div>

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((x) => st.done[x.id]).length} of {CHALLENGES.length}</span>
        <ul className="mpi-todo">
          {CHALLENGES.map((x) => <li key={x.id} className={st.done[x.id] ? "got" : ""}><span aria-hidden="true">{st.done[x.id] ? "■" : "□"}</span> {x.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "Academo, Venn Diagram Generator", href: "https://academo.org/demos/venn-diagram-generator/" },
        { title: "Cut the Knot, Pigeonhole Principle", href: "https://www.cut-the-knot.org/ctk/Pigeonhole.shtml" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.mpi-wrap { display: grid; gap: 10px; }
.mpi-list { display: grid; gap: 4px; max-width: 560px; }
.mpi-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: .86rem; min-height: 26px; }
.mpi-head small { font-family: var(--f-code); font-size: .72rem; color: var(--ink-2); margin-left: 4px; }
.mpi-step { display: flex; gap: 4px; } .mpi-step .pg-btn { padding: 1px 9px; }
.mpi-row { display: grid; grid-template-columns: repeat(${CUSTOMERS}, minmax(0, 1fr)); gap: 2px; }
.mpi-cell { height: 28px; padding: 0; min-width: 0; border: 1px solid var(--line); background: var(--surface); transition: background .15s var(--ease); }
.mpi-cell[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); }
.mpi-num { height: 26px; display: grid; place-items: center; border: 1px solid var(--line); font-family: var(--f-code); font-size: .8rem; color: var(--ink-2); }
.mpi-num.good { background: var(--good-bg); color: var(--good); } .mpi-num.bad { background: var(--pain-bg); color: var(--pain); font-weight: 600; }
.mpi-term[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.mpi-sum { margin: 0; font-family: var(--f-code); font-size: .82rem; }
.mpi-todo { list-style: none; padding-left: 0 !important; }
.mpi-todo li.got { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .mpi-cell { transition: none; } }
`;
