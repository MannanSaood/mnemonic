"use client";
import { PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { EVENT, EVENTS, LONGEST, MAX, PREDICT_ANSWER, PROMISES, STATES, STATUS, broken, init, play, step, type Ev, type Predict } from "./model";

const EXAMPLES: { label: string; story: Ev[] }[] = [
  { label: "A normal order", story: ["pay", "ok"] },
  { label: "Late failure after a cancellation", story: ["pay", "cancel", "no"] },
  { label: "Late success after a cancellation", story: ["pay", "cancel", "ok"] },
];

export default function ReducersPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const frames = play(s.rules, s.story);
  const faults = broken(frames);
  const end = frames.at(-1)?.status ?? "cart";
  const r = s.report;

  return (
    <PgFrame title="Every order of events" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>A checkout gets four events, in any order. The table says for each state what an event does. At the start every event sets its status without looking, as handlers with <code>setStatus</code> do.</p>
        <p className="pg-rule"><b>Play a story, find one that ends badly, and change the rule that lets it happen.</b></p>
      </div>

      <PgPredict<Predict>
        question="The customer pays and cancels while the bank is still working. Then the bank says the payment failed. Where does the order end with the first set of rules?"
        options={[{ value: "cancelled", label: "Cancelled" }, { value: "failed", label: "Failed, try again" }, { value: "error", label: "With an exception" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={s.seen} answer={PREDICT_ANSWER}
        explain={<>The last event wins, because nobody asked what the state was. The customer sees &quot;try again&quot; on an order that was cancelled.</>}
      />

      <div className="pg-card">
        <span className="label">The story, up to {MAX} events</span>
        <div className="pg-actions">{EVENTS.map((e) => <button key={e} className="pg-btn" disabled={s.story.length >= MAX} onClick={() => dispatch({ type: "add", event: e })}>+ {EVENT[e]}</button>)}</div>
        <ol className="rred-tape">
          <li className="start"><b>{STATUS.cart}</b></li>
          {frames.map((f, i) => (
            <li key={i} className={f.happened ? "" : "skip"}>
              <span>{EVENT[f.event]}</span>
              <b>{f.happened ? STATUS[f.status] : "no payment to answer"}</b>
              <div>
                <button aria-label={`Move ${EVENT[f.event]} one place earlier`} disabled={i === 0} onClick={() => dispatch({ type: "earlier", index: i })}>←</button>
                <button aria-label={`Remove ${EVENT[f.event]}`} onClick={() => dispatch({ type: "remove", index: i })}>×</button>
              </div>
            </li>
          ))}
        </ol>
        <div className="pg-actions">{EXAMPLES.map((x) => <button key={x.label} className="pg-btn ghost" onClick={() => dispatch({ type: "load", story: x.story })}>{x.label}</button>)}</div>
        <p className={"rred-say " + (faults.length ? "no" : "ok")} aria-live="polite">The order ends as <b>{STATUS[end]}</b>. {faults.length ? `Broken promise: ${faults.map((p) => PROMISES[p]).join(" ")}` : "No promise is broken."}</p>
      </div>

      <div className="pg-card">
        <span className="label">The rules. Click a cell to change it</span>
        <div className="rred-scroll">
          <table className="rred-rules">
            <thead><tr><th>State</th>{EVENTS.map((e) => <th key={e}>{EVENT[e]}</th>)}</tr></thead>
            <tbody>
              {STATES.map((st) => (
                <tr key={st} className={st === end ? "here" : ""}>
                  <th>{STATUS[st]}</th>
                  {EVENTS.map((e) => {
                    const to = s.rules[st][e], name = to === "ignore" ? "ignore" : STATUS[to];
                    const used = frames.some((f, i) => f.happened && f.event === e && (frames[i - 1]?.status ?? "cart") === st);
                    return <td key={e}><button className={(to === "ignore" ? "none" : "") + (used ? " used" : "")} aria-label={`${STATUS[st]}, ${EVENT[e]}: ${name}`} onClick={() => dispatch({ type: "rule", status: st, event: e })}>{name}</button></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="rred-check">
          <button className="pg-btn primary" onClick={() => dispatch({ type: "check" })}>Play every story</button>
          <p aria-live="polite">{r
            ? r.bad === 0 ? `All ${r.stories} stories with up to ${LONGEST} events keep every promise.` : `${r.bad} of ${r.stories} stories break a promise. The shortest one: ${r.example!.map((e) => EVENT[e]).join(", ")}. ${PROMISES[r.promise!]}`
            : `Plays all stories with up to ${LONGEST} events that can happen, and looks for broken promises.`}</p>
          {r?.example && <button className="pg-btn" onClick={() => dispatch({ type: "load", story: r.example! })}>Show me that story</button>}
        </div>
      </div>

      <dl className="pg-stats">
        <div><dt>Rules changed</dt><dd>{s.edits}</dd></div>
        <div><dt>Stories played</dt><dd>{r ? r.stories : "not yet"}</dd></div>
        <div className={r && r.bad ? "bad" : ""}><dt>Break a promise</dt><dd>{r ? r.bad : "?"}</dd></div>
        <div><dt>At the first check</dt><dd>{s.first ? `${s.first.bad} bad` : "?"}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{!s.first ? `Your story has ${s.story.length} ${s.story.length === 1 ? "event" : "events"} and ends as ${STATUS[end]}.` : r && r.bad === 0 ? `You changed rules ${s.edits} times. The number of bad stories went from ${s.first.bad} to 0, and ${r.stories} stories were played without a page or a bank.` : `The first check found ${s.first.bad} bad stories. You have changed rules ${s.edits} times since the start.`}</p>
        <p className="pg-takeaway">{r && r.bad === 0 ? "One function holds the rules, so one loop can test them all." : s.rules.cancelled.ok === "ignore" ? "Ignoring a late success loses a fact: the money was taken. Some late events need a state of their own." : "The event says what happened. What it means depends on the state, so decide with both in your hands."}</p>
      </div>

      <PgSources links={[
        { title: "Extracting State Logic into a Reducer", href: "https://react.dev/learn/extracting-state-logic-into-a-reducer" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rred-tape { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.rred-tape li { border: 1px solid var(--line); border-top: 3px solid var(--accent); background: var(--surface); padding: 5px 8px; display: grid; gap: 2px; font-size: .84rem; align-content: space-between; }
.rred-tape li.start { border-top-color: var(--ink-2); align-content: end; }
.rred-tape li.skip { opacity: .55; border-top-color: var(--line); }
.rred-tape span { color: var(--ink-2); }
.rred-tape li div { display: flex; gap: 4px; }
.rred-tape li button { border: 1px solid var(--line); background: var(--bg); color: var(--ink); width: 26px; padding: 0; line-height: 1.4; }
.rred-tape li button:disabled { opacity: .35; }
.rred-say { margin: 0; border-left: 3px solid var(--good); padding-left: 10px; font-size: .96rem; }
.rred-say.no { border-left-color: var(--pain); }
.rred-scroll { overflow-x: auto; }
.rred-rules { border-collapse: collapse; width: 100%; min-width: 440px; font-size: .84rem; }
.rred-rules th { text-align: left; font-weight: 600; padding: 4px 6px; border-bottom: 1px solid var(--line); vertical-align: bottom; }
.rred-rules td { padding: 2px; border-bottom: 1px solid var(--line); }
.rred-rules td button { width: 100%; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 4px 6px; font-size: .82rem; text-align: left; }
.rred-rules td button:hover { border-color: var(--accent); }
.rred-rules td button.none { color: var(--ink-2); background: none; border-style: dashed; }
.rred-rules td button.used { outline: 2px solid var(--accent); outline-offset: -1px; }
.rred-rules tr.here th { color: var(--accent); }
.rred-check { display: grid; gap: 8px; justify-items: start; }
.rred-check p { margin: 0; font-size: .95rem; }
`;
