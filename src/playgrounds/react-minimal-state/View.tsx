"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PREDICT_ANSWER, SLOTS, STORIES, init, loadValues, money, passed, play, possible, solved, step, variables, type Choice, type Predict } from "./model";

export default function MinimalStatePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const now = play(s.story, s.layout), v = now.screen;
  const shown = s.ran.includes(s.story);
  const n = variables(s.layout), room = possible(s.layout);

  return (
    <PgFrame title="Remove what can be worked out" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>An order page stores seven values. Its handlers were written by different people at different times, and each of them forgot something.</p>
        <p className="pg-rule"><b>Leave the handlers alone. Change only what is stored, until all four stories end with a page that agrees with itself.</b></p>
      </div>

      <PgPredict<Predict>
        question="The new handler for the quantity changes the lines and nothing else. Which parts of this page are wrong afterwards?"
        options={[{ value: "none", label: "None, React updates them" }, { value: "total", label: "The total" }, { value: "all", label: "Total, item count and panel" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.seen} answer={PREDICT_ANSWER}
        explain={<>All three are copies. React renders again and shows each of them as it is stored, and that is the old value.</>}
      />

      <div className="rmin-main">
        <div className="pg-card">
          <span className="label">What the page stores</span>
          {SLOTS.map((slot) => (
            <div key={slot.id} className="rmin-slot">
              <p><b>{slot.name}</b> <span>{slot.note}</span></p>
              <PgChoice<Choice> label={slot.name} value={s.layout[slot.id]} options={slot.options} onChange={(value) => dispatch({ type: "choose", slot: slot.id, value })} />
            </div>
          ))}
        </div>

        <div className="rmin-right">
          <div className="pg-card">
            <span className="label">Four stories</span>
            <div className="rmin-stories">
              {STORIES.map((x) => {
                const ran = s.ran.includes(x.id), ok = ran && play(x.id, s.layout).faults.length === 0;
                return (
                  <button key={x.id} aria-pressed={s.story === x.id} className={ran ? (ok ? "ok" : "no") : ""} onClick={() => dispatch({ type: "story", id: x.id })}>
                    <span>{x.text}</span><i>{ran ? (ok ? "right" : "wrong") : "not run"}</i>
                  </button>
                );
              })}
            </div>
            <div className="pg-actions"><button className="pg-btn primary" onClick={() => dispatch({ type: "all" })}>Run all four</button></div>
          </div>

          <div className={"rmin-page" + (shown && now.faults.length ? " bad" : "")}>
            {shown ? (
              <>
                <header><b>Your order</b><span>{v.count} items</span></header>
                {v.error && <p className="rmin-err">The order could not be loaded.</p>}
                <ul>{v.lines.map((l) => <li key={l.id}><span>{l.qty} × {l.name}</span><b>{money(l.qty * l.cents)}</b></li>)}</ul>
                <p className="pg-line"><span>Total</span><b>{money(v.total)}</b></p>
                <p className="rmin-panel">{v.selected ? `Selected: ${v.selected.name}, quantity ${v.selected.qty}` : "Nothing selected"}</p>
              </>
            ) : <p className="pg-empty">Run a story to see the page.</p>}
          </div>
          <div className="rmin-faults" aria-live="polite">
            {shown && (now.faults.length ? now.faults.map((f) => <p key={f}>{f}</p>) : <p className="ok">All parts of the page agree.</p>)}
          </div>
        </div>
      </div>

      <div className="rmin-values">
        <span className="label">What &quot;loading, failed, loaded&quot; can hold</span>
        <p>{loadValues(s.layout).map((x) => <span key={x.label} className={x.valid ? "ok" : "no"}>{x.label}</span>)}</p>
      </div>

      <dl className="pg-stats">
        <div><dt>State variables</dt><dd>{n}</dd></div>
        <div className={room > 3 ? "bad" : ""}><dt>Possible states</dt><dd>{room}</dd></div>
        <div><dt>States that make sense</dt><dd>3</dd></div>
        <div className={s.ran.length > passed(s) ? "bad" : ""}><dt>Stories right</dt><dd>{passed(s)} of 4</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>Your page stores {n} {n === 1 ? "value" : "values"} and can be in {room} different states, counting each stored copy as right or wrong. {passed(s)} of 4 stories end well. You changed the layout {s.tried} {s.tried === 1 ? "time" : "times"} and the handlers not once.</p>
        <p className="pg-takeaway">{s.layout.lines === "derive" ? "The lines cannot be worked out from anything. That makes them a fact, and facts have to be stored."
          : s.layout.selected === "derive" ? "Only the click of the customer knows which line it was. Store the smallest thing that says so, which is the id."
            : solved(s) ? "The handlers still forget the same things. There is nothing left that they could forget."
              : "Every stored copy is a promise that all handlers will remember it. Ask for each value whether another one already knows it."}</p>
      </div>

      <PgSources links={[
        { title: "Choosing the State Structure", href: "https://react.dev/learn/choosing-the-state-structure" },
        { title: "You Might Not Need an Effect", href: "https://react.dev/learn/you-might-not-need-an-effect" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rmin-main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 12px; }
.rmin-slot { display: grid; gap: 4px; justify-items: start; border-top: 1px solid var(--line); padding-top: 8px; }
.rmin-slot p { margin: 0; font-size: .95rem; }
.rmin-slot p span { color: var(--ink-2); font-size: .85rem; }
.rmin-right { display: grid; gap: 10px; align-content: start; min-width: 0; }
.rmin-stories { display: grid; gap: 4px; }
.rmin-stories button { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; text-align: left; border: 1px solid var(--line); border-left-width: 3px; background: var(--surface); color: var(--ink); padding: 5px 9px; font-size: .9rem; }
.rmin-stories button[aria-pressed="true"] { outline: 1px solid var(--accent); }
.rmin-stories button.ok { border-left-color: var(--good); }
.rmin-stories button.no { border-left-color: var(--pain); }
.rmin-stories i { font-style: normal; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); white-space: nowrap; }
.rmin-page { border: 1px solid var(--line); background: var(--surface); padding: 12px; display: grid; gap: 8px; min-height: 180px; align-content: start; }
.rmin-page.bad { border-color: var(--pain); }
.rmin-page header { display: flex; justify-content: space-between; }
.rmin-page header span, .rmin-page b { font-size: .92rem; }
.rmin-page ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-size: .92rem; }
.rmin-page li { display: flex; justify-content: space-between; border-bottom: 1px solid var(--line); padding: 2px 0; }
.rmin-err { margin: 0; border-left: 3px solid var(--pain); padding-left: 8px; font-size: .92rem; }
.rmin-panel { margin: 0; border: 1px dashed var(--line); padding: 5px 8px; font-size: .9rem; }
.rmin-faults { display: grid; gap: 4px; min-height: 1.6em; }
.rmin-faults p { margin: 0; border-left: 3px solid var(--pain); padding-left: 9px; font-size: .92rem; }
.rmin-faults p.ok { border-left-color: var(--good); }
.rmin-values p { margin: 4px 0 0; display: flex; flex-wrap: wrap; gap: 4px; }
.rmin-values p span { border: 1px solid var(--good); background: var(--good-bg); font-family: var(--f-code); font-size: .7rem; padding: 2px 7px; }
.rmin-values p span.no { border-color: var(--pain); background: var(--pain-bg); }
@media (max-width: 700px) { .rmin-main { grid-template-columns: minmax(0, 1fr); } }
`;
