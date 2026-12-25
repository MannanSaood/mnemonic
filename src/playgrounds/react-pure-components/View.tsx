"use client";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { IDS, PREDICT_ANSWER, SPECIMENS, init, inputChanged, isGuilty, money, outputWrong, step, total, wanted, type Id, type Predict } from "./model";

export default function PureComponentsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const spec = SPECIMENS[s.id];
  const repaired = s.repaired.includes(s.id), solved = s.solved.includes(s.id);
  const bad = outputWrong(s), dirty = inputChanged(s);
  const fees = s.shown?.rows.filter((r) => r.text === "Shipping").length ?? 0;

  return (
    <PgFrame title="Find the guilty line" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>An order page owns an array of lines. The invoice gets it through props, and so does the activity list. The page renders again whenever the customer clicks something.</p>
        <p className="pg-rule"><b>Render a few times, then click the line that is at fault.</b> Strict Mode works in development only, so this page makes its second call itself.</p>
      </div>

      <PgPredict<Predict>
        question="A component does lines.push(SHIPPING) while it renders. Strict Mode calls it twice. How many shipping lines does the first render show?"
        options={[{ value: "one", label: "One" }, { value: "two", label: "Two" }, { value: "none", label: "None" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.seenTwice} answer={PREDICT_ANSWER}
        explain={<>Both calls push into the same array. One of the two answers is used, and by then the array holds two fees.</>}
      />

      <div className="rpur-pick" role="radiogroup" aria-label="Component">
        {IDS.map((id: Id) => (
          <button key={id} role="radio" aria-checked={s.id === id} onClick={() => dispatch({ type: "choose", id })}>
            <span>{SPECIMENS[id].name}</span>
            <i>{s.repaired.includes(id) ? "repaired" : s.solved.includes(id) ? "found" : "not checked"}</i>
          </button>
        ))}
      </div>

      <div className="rpur-main">
        <div className="pg-card">
          <span className="label">The component. Click the guilty line</span>
          <div className="rpur-code">
            {spec.code.map((line, i) => {
              const isRepair = repaired && i === spec.guilty;
              return (
                <button key={i} className={(s.pick === i ? (isGuilty(s.id, i) ? "hit" : "miss") : "") + (isRepair ? " new" : "")} aria-pressed={s.pick === i} onClick={() => dispatch({ type: "pick", line: i })}>
                  <code>{isRepair ? spec.repair : repaired && i > spec.guilty! ? line.replace("of={lines}", s.id === "counter" ? "of={lines}" : "of={rows}") : line}</code>
                </button>
              );
            })}
          </div>
          <div className="pg-actions">
            <button className="pg-btn" aria-pressed={s.pick === "none"} onClick={() => dispatch({ type: "pick", line: "none" })}>No line is at fault</button>
            {spec.repair && <button className="pg-btn" disabled={!solved || repaired} onClick={() => dispatch({ type: "repair" })}>Repair it</button>}
          </div>
          <p className="rpur-say" aria-live="polite">{s.pick === null ? "Render first, then decide." : isGuilty(s.id, s.pick) ? spec.why : s.pick === "none" ? "Something does change. Render again and compare both lists." : "This line only reads, or changes something of its own."}</p>
        </div>

        <div className="rpur-screen">
          <div className="pg-actions">
            <button className="pg-btn primary" onClick={() => dispatch({ type: "render" })}>{s.renders === 0 ? "Render the page" : "Customer clicks, render again"}</button>
            <label className="rpur-twice"><input type="checkbox" checked={s.twice} onChange={() => dispatch({ type: "twice" })} />Call twice, like Strict Mode</label>
          </div>
          <div className="rpur-lists">
            <div className={"pg-card" + (bad ? " rpur-bad" : "")}>
              <span className="label">{s.shown?.title ?? "Invoice"}</span>
              {s.shown ? (
                <>
                  <ul>{s.shown.rows.map((r, i) => <li key={i} className={r.text === "Shipping" && s.shown!.rows.slice(0, i).some((x) => x.text === "Shipping") ? "extra" : ""}><span>{r.text}</span><b>{money(r.cents)}</b></li>)}</ul>
                  <p className="pg-line"><span>Total</span><b>{money(total(s.shown.rows))}</b></p>
                </>
              ) : <p className="pg-empty">Not rendered yet.</p>}
              <p className="rpur-note">{!s.shown ? "" : bad ? `Should be: ${wanted(s.id).title}, ${wanted(s.id).rows.length} rows.` : "As it should be."}</p>
            </div>
            <div className={"pg-card" + (dirty ? " rpur-bad" : "")}>
              <span className="label">Activity list, same array</span>
              <ul>{s.world.lines.map((r, i) => <li key={i}><span>{r.text}</span></li>)}</ul>
              <p className="rpur-note">{dirty ? "Changed, although nobody touched this list." : "In the order in which the customer added them."}</p>
            </div>
          </div>
        </div>
      </div>

      <dl className="pg-stats">
        <div><dt>Renders</dt><dd>{s.renders}</dd></div>
        <div><dt>Calls</dt><dd>{s.calls}</dd></div>
        <div className={fees > 1 ? "bad" : ""}><dt>Fees on the invoice</dt><dd>{fees}</dd></div>
        <div><dt>Components solved</dt><dd>{s.solved.length} of {IDS.length}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{s.renders === 0 ? "Nothing has been rendered yet." : `${s.renders} ${s.renders === 1 ? "render" : "renders"} made ${s.calls} ${s.calls === 1 ? "call" : "calls"}. The invoice went through ${s.history.join(", ")} rows${bad ? "" : ", which is right each time"}.`}</p>
        <p className="pg-takeaway">{repaired
          ? "Call it as often as you like. The input stays the same, so the answer does too."
          : dirty && !bad ? "The invoice is right and the damage is next door. A second call cannot show you this one, so look for sort, push and splice on props."
            : bad ? "The result depends on the number of calls, and that number is React's business. Something in the function outlives the call."
              : s.solved.length === IDS.length ? "A component may change what it created in this call, and nothing else."
                : "Watch both lists. They share one array."}</p>
      </div>

      <PgSources links={[
        { title: "Keeping Components Pure", href: "https://react.dev/learn/keeping-components-pure" },
        { title: "the StrictMode page of the React documentation", href: "https://react.dev/reference/react/StrictMode" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rpur-pick { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 6px; }
.rpur-pick button { display: grid; gap: 2px; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 7px 9px; font-size: .9rem; }
.rpur-pick i { font-style: normal; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.rpur-pick button[aria-checked="true"] { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.rpur-main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 12px; }
.rpur-code { display: grid; border: 1px solid var(--line); background: var(--surface); padding: 4px 0; }
.rpur-code button { border: 0; border-left: 3px solid transparent; background: none; color: var(--ink); text-align: left; padding: 3px 8px; }
.rpur-code button:hover { background: var(--hl); }
.rpur-code code { font-size: .74rem; white-space: pre-wrap; overflow-wrap: anywhere; background: none; border: 0; padding: 0; }
.rpur-code .hit { border-left-color: var(--pain); background: var(--pain-bg); }
.rpur-code .miss { border-left-color: var(--ink-2); }
.rpur-code .new { border-left-color: var(--good); background: var(--good-bg); }
.rpur-say { margin: 0; font-size: .93rem; min-height: 4.2em; }
.rpur-screen { display: grid; gap: 10px; align-content: start; min-width: 0; }
.rpur-twice { display: inline-flex; gap: 6px; align-items: center; font-size: .92rem; }
.rpur-twice input { accent-color: var(--accent); }
.rpur-lists { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 10px; }
.rpur-lists ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-size: .9rem; }
.rpur-lists li { display: flex; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--line); padding: 2px 0; }
.rpur-lists li b, .rpur-lists .pg-line b { font-family: var(--f-code); font-size: .8rem; }
.rpur-lists li.extra { color: var(--pain); }
.pg-card.rpur-bad { border-color: var(--pain); }
.rpur-note { margin: 0; font-size: .84rem; color: var(--ink-2); }
.rpur-bad .rpur-note { color: var(--pain); }
@media (max-width: 760px) { .rpur-main { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 420px) { .rpur-lists { grid-template-columns: minmax(0, 1fr); } }
`;
