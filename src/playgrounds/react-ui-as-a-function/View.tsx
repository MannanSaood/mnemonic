"use client";
import { useState } from "react";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  EVENTS, FACTS, FRAGILE, PREDICT_ANSWER, START, bits, broken, differences, init, possible, revealed, step, view,
  type EventId, type Facts, type Predict, type Screen, type SideId,
} from "./model";

const FACT_LABEL: Record<keyof Facts, string> = { card: "card complete", sending: "sending", declined: "declined", paid: "paid", online: "online" };
const WORLD: EventId[] = ["card", "clear", "drop", "back", "no", "yes"];

function PayForm({ screen, card, onPay, label }: { screen: Screen; card: boolean; onPay?: () => void; label: string }) {
  return (
    <div className="rufn-form" role="group" aria-label={label}>
      {screen.notice && <p className="rufn-notice">You are offline. Nothing is charged.</p>}
      {screen.receipt && <p className="rufn-ok">Paid. Your receipt is on its way.</p>}
      <span className={"rufn-field" + (card ? "" : " empty")}>{card ? "4000 0025 0000 3155" : "Card number"}</span>
      <button className={"pg-btn rufn-pay" + (screen.payOn ? " primary" : "")} disabled={!screen.payOn || !onPay} onClick={onPay}>Pay 48.00</button>
      {screen.spinner && <p>Sending your payment.</p>}
      {screen.error && <p className="rufn-err">The bank declined this card.</p>}
    </div>
  );
}

export default function UiAsAFunctionPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [peek, setPeek] = useState<Facts>(START);
  const bad = broken(s);
  const press = (side: SideId) => dispatch({ type: "press", side });
  const doubles = s.faults.filter((f) => f === "twice").length;

  return (
    <PgFrame title="Two payment forms" onReset={() => { dispatch({ type: "reset" }); setPeek(START); }}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>Both forms get the same events. In the first, each handler changes parts of the screen. In the second, each handler changes facts, and one function draws the screen.</p>
        <p className="pg-rule"><b>Press the events in an odd order and find a screen that does not fit the facts.</b></p>
      </div>

      <PgPredict<Predict>
        question="A payment is running. The connection drops and comes back. What does the Pay button of the first form do?"
        options={[{ value: "off", label: "It stays off" }, { value: "on", label: "It is on again" }, { value: "gone", label: "It disappears" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>The handler for the returning connection switches Pay on, because it switched it off before. It does not know about the payment.</>}
      />

      <div className="rufn-events" role="group" aria-label="Events for both forms">
        <span className="label">Send an event to both forms</span>
        <div className="pg-actions">
          {WORLD.map((e) => <button key={e} className="pg-btn" disabled={!possible(s.facts, e)} onClick={() => dispatch({ type: "event", event: e })}>{EVENTS[e]}</button>)}
          <button className="pg-btn ghost" onClick={() => dispatch({ type: "again" })}>New customer</button>
        </div>
      </div>

      <div className="pg-sides">
        <section className={"pg-side" + (bad ? " rufn-bad" : "")}>
          <header><h4>Changed by hand</h4><span className={"pg-status" + (bad ? "" : " done")}>{bad ? "wrong screen" : "fits the facts"}</span></header>
          <PayForm label="The form changed by hand" screen={s.hand} card={s.facts.card} onPay={() => press("hand")} />
          <p className="rufn-say" aria-live="polite">{s.message ?? (bad ? `${differences(s).join(", and ")}.` : "Nothing wrong at the moment.")}</p>
        </section>
        <section className="pg-side">
          <header><h4>Described</h4><span className="pg-status done">fits the facts</span></header>
          <PayForm label="The described form" screen={view(s.facts)} card={s.facts.card} onPay={() => press("view")} />
          <p className="rufn-say"><code>canPay = card && online && !sending && !paid</code></p>
        </section>
      </div>

      <div className="rufn-tape">
        <span className="label">What happened</span>
        <p>{s.tape.length === 0 ? "No event yet." : s.tape.map((t, i) => <span key={i} className={t.wrong ? "wrong" : ""}>{EVENTS[t.event]}</span>)}</p>
      </div>

      <div className="rufn-fix">
        <span className="label">Repair a handler of the first form</span>
        <div className="pg-actions">
          {FRAGILE.map((e) => (
            <button key={e} className="pg-btn" aria-pressed={s.repaired.includes(e)} onClick={() => dispatch({ type: "repair", event: e })}>
              {s.repaired.includes(e) ? "✓ " : ""}{EVENTS[e]}{s.blame.includes(e) && !s.repaired.includes(e) ? " (caused a fault)" : ""}
            </button>
          ))}
        </div>
      </div>

      <div className="rufn-peek">
        <div>
          <span className="label">Or set the facts yourself</span>
          <div className="rufn-facts">
            {FACTS.map((k) => (
              <label key={k}><input type="checkbox" checked={peek[k]} onChange={() => setPeek({ ...peek, [k]: !peek[k] })} />{FACT_LABEL[k]}</label>
            ))}
          </div>
          <div className="rufn-grid" role="img" aria-label={`32 combinations of facts. You met ${s.met.length}. The first form was wrong in ${s.wrong.length}.`}>
            {Array.from({ length: 32 }, (_, n) => <i key={n} className={(s.wrong.includes(n) ? "wrong" : s.met.includes(n) ? "met" : "") + (n === bits(peek) ? " here" : "")} />)}
          </div>
          <p className="pg-note">One square for each combination. Filled squares are those you met.</p>
        </div>
        <PayForm label="The described form for your facts" screen={view(peek)} card={peek.card} />
      </div>

      <dl className="pg-stats">
        <div><dt>Combinations met</dt><dd>{s.met.length} of 32</dd></div>
        <div className={s.wrong.length ? "bad" : ""}><dt>Wrong by hand</dt><dd>{s.wrong.length}</dd></div>
        <div><dt>Wrong described</dt><dd>0</dd></div>
        <div className={doubles ? "bad" : ""}><dt>Paid twice</dt><dd>{doubles}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>You met {s.met.length} of the 32 combinations. The form changed by hand showed a wrong screen in {s.wrong.length} of them, and you repaired {s.repaired.length} of its handlers. The described form needed no repair.</p>
        <p className="pg-takeaway">{s.wrong.length === 0
          ? "Try events that nobody expects together, such as a lost connection during a payment."
          : s.repaired.length < FRAGILE.length
            ? "Each handler must know every fact that could matter to the part it changes. The function reads all facts in one place."
            : "All three handlers now ask for the same rule. When three places need one rule, write it once: that is the function on the right."}</p>
      </div>

      <PgSources links={[
        { title: "Reacting to Input with State, in the React documentation", href: "https://react.dev/learn/reacting-to-input-with-state" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rufn-form { display: grid; gap: 8px; border: 1px solid var(--line); background: var(--surface); padding: 12px; align-content: start; min-height: 128px; }
.rufn-form p { margin: 0; font-size: .92rem; }
.rufn-field { border: 1px solid var(--line); background: var(--bg); padding: 6px 9px; font-family: var(--f-code); font-size: .8rem; }
.rufn-field.empty { color: var(--ink-2); }
.rufn-pay { justify-self: start; }
.rufn-notice { border-left: 3px solid var(--ink-2); padding-left: 8px; }
.rufn-ok { border-left: 3px solid var(--good); padding-left: 8px; }
.rufn-err { border-left: 3px solid var(--pain); padding-left: 8px; }
.pg-side.rufn-bad { border-color: var(--pain); }
.rufn-say { margin: 0; font-size: .92rem; color: var(--ink-2); min-height: 2.8em; }
.rufn-say code { font-size: .74rem; overflow-wrap: anywhere; white-space: normal; }
.rufn-bad .rufn-say { color: var(--pain); }
.rufn-events, .rufn-fix { display: grid; gap: 6px; }
.rufn-fix [aria-pressed="true"] { border-color: var(--good); color: var(--good); }
.rufn-tape p { margin: 4px 0 0; display: flex; flex-wrap: wrap; gap: 4px; font-size: .9rem; color: var(--ink-2); }
.rufn-tape span:not(.label) { border: 1px solid var(--line); background: var(--surface); padding: 1px 7px; font-size: .8rem; color: var(--ink); }
.rufn-tape span.wrong { border-color: var(--pain); background: var(--pain-bg); }
.rufn-peek { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 12px; }
.rufn-facts { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 6px 0 10px; font-size: .92rem; }
.rufn-facts label { display: inline-flex; gap: 6px; align-items: center; }
.rufn-facts input { accent-color: var(--accent); }
.rufn-grid { display: grid; grid-template-columns: repeat(16, minmax(0, 18px)); gap: 3px; }
.rufn-grid i { aspect-ratio: 1; border: 1px solid var(--line); background: var(--surface); }
.rufn-grid i.met { background: var(--good); border-color: var(--good); }
.rufn-grid i.wrong { background: var(--pain); border-color: var(--pain); }
.rufn-grid i.here { outline: 2px solid var(--accent); outline-offset: 1px; }
@media (max-width: 640px) { .rufn-peek { grid-template-columns: minmax(0, 1fr); } }
`;
