"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHANGES, PREDICT_ANSWER, best, challenges, hint, init, same, spotName, step, why,
  type Predict, type Run, type TableSpot, type TopicSpot, type Verdict,
} from "./model";

const TABLE: { value: TableSpot; label: string; sub: string }[] = [
  { value: "call", label: "Our method calls", sub: "setStatus(sub_7, cancelled)" },
  { value: "wire", label: "The SQL we send", sub: "UPDATE plans SET …" },
  { value: "end", label: "The rows at the end", sub: "real database, read back" },
];
const READER = { value: "reader" as const, label: "Rows + Finance's query", sub: "real database, read twice" };
const TOPIC: { value: TopicSpot; label: string; sub: string }[] = [
  { value: "call", label: "Our method calls", sub: "publishCancelled(sub_7, …)" },
  { value: "wire", label: "The JSON we send", sub: '{"id":"sub_7","endsOn":…}' },
  { value: "end", label: "Did it arrive?", sub: "real broker, one message" },
];
const MARK: Record<Verdict, { sign: string; text: string }> = {
  caught: { sign: "✓", text: "Bug caught" },
  missed: { sign: "–", text: "Bug missed" },
  alarm: { sign: "✗", text: "False alarm" },
  quiet: { sign: "✓", text: "Rightly green" },
};
const alarms = (n: number) => `${n} false alarm${n === 1 ? "" : "s"}`;
const places = (r: Run) => `${spotName("table", r.setup.table)} and ${spotName("topic", r.setup.topic)}`;

function Lane<T extends string>({ title, spots, value, reader, onPick }: { title: string; spots: { value: T; label: string; sub: string }[]; value: T; reader: string; onPick: (v: T) => void }) {
  return (
    <div className="tmu-lane">
      <span className="label">{title}</span>
      <div className="tmu-track" role="radiogroup" aria-label={`${title}: where the test looks`}>
        {spots.map((s) => (
          <button key={s.value} role="radio" aria-checked={value === s.value} onClick={() => onPick(s.value)}>
            <small className="tmu-flag">{value === s.value ? "Test looks here" : "Look here"}</small>
            <b>{s.label}</b><code>{s.sub}</code>
          </button>
        ))}
      </div>
      <p className="tmu-note">Who else sees it: <b>{reader}</b></p>
    </div>
  );
}

export default function ManagedPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const { setup, last } = st;
  const top = best(st), first = st.history[0];
  return (
    <PgFrame title="Where should the test look?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className={"tmu" + (reduced ? " still" : "")}>
        <div className="pg-req">
          <span className="label">The setup</span>
          <p>A service cancels a subscription. It saves the change in a table, then sends a message to Billing. You have one test. For each of the two lanes, choose the place where the test looks. Then run it against seven changes to the code. Some are bugs and some are harmless clean-ups.</p>
        </div>
        <PgPredict<Predict>
          question="The test replaces both sides and checks the calls on our own classes. Four of the seven changes are bugs. How many turn the test red?"
          options={[{ value: "one", label: "One" }, { value: "two", label: "Two" }, { value: "four", label: "All four" }]}
          value={st.predict} onChange={(v) => dispatch({ type: "predict", value: v })}
          revealed={st.history.length > 0} answer={PREDICT_ANSWER}
          explain="With both checks on our own calls, only the double send shows. The SQL, the columns and the JSON are all behind the place where the test looks."
        />
        <div className="tmu-lanes">
          <Lane title="The table" spots={setup.finance ? [...TABLE, READER] : TABLE} value={setup.table} reader={setup.finance ? "Finance, with its own query" : "nobody"} onPick={(spot) => dispatch({ type: "table", spot })} />
          <Lane title="The message" spots={TOPIC} value={setup.topic} reader="Billing" onPick={(spot) => dispatch({ type: "topic", spot })} />
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={!!last}>Run the seven changes</PgButton>
          <button className="pg-btn" aria-pressed={setup.finance} onClick={() => dispatch({ type: "finance", on: !setup.finance })}>{setup.finance ? "Stop Finance reading the table" : "Let Finance read the table"}</button>
        </div>
        <ul className="tmu-lines" aria-live="polite">
          {CHANGES.map((c) => {
            const l = last?.lines.find((x) => x.id === c.id);
            return (
              <li key={c.id} className={l ? l.verdict : ""}>
                <b className="tmu-mark">{l ? <><span aria-hidden="true">{MARK[l.verdict].sign}</span> {MARK[l.verdict].text}</> : c.on === "table" ? "Table" : "Message"}</b>
                <span><b>{c.title}.</b> {c.what}</span>
                {l && <span className="tmu-why">{why(l, setup)}</span>}
              </li>
            );
          })}
        </ul>
        {top && (
          <div className="pg-result" aria-live="polite">
            <span className="label">What this test tells you</span>
            {last ? <p>{last.caught} of {last.bugs} bugs caught, {alarms(last.alarms)}. {hint(last)}</p> : <p>You moved a check. Run the changes again.</p>}
            {first && !same(top.setup, first.setup) && (
              <p className="pg-takeaway">
                Your first try looked at {places(first)}. It caught {first.caught} of {first.bugs} with {alarms(first.alarms)}. Your best looked at {places(top)}{top.setup.finance ? ", with Finance reading the table" : ""}, and caught {top.caught} of {top.bugs} with {alarms(top.alarms)}. Ask who else can see it. If nobody can, check the state at the end. If somebody can, check exactly what they get.
              </p>
            )}
          </div>
        )}
        <ul className="tmu-goals">{challenges(st).map((c) => <li key={c.text}>{c.done ? "✓ " : "○ "}{c.text}</li>)}</ul>
        <p className="tmu-note">You can also run a real broker in the test and read the message back as Billing would. That is the middle place in the lower lane, because the test then compares the content.</p>
      </div>
      <PgSources links={[
        { title: "Vladimir Khorikov: When to Mock", href: "https://enterprisecraftsmanship.com/posts/when-to-mock/" },
        { title: "Martin Fowler: Contract Test", href: "https://martinfowler.com/bliki/ContractTest.html" },
        { title: "Hynek Schlawack: “Don't Mock What You Don't Own” in 5 Minutes", href: "https://hynek.me/articles/what-to-mock-in-5-mins/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.tmu, .tmu-lanes { display: grid; gap: 12px; }
.tmu p { margin: 0; }
.tmu-lane { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; min-width: 0; }
.tmu-track { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 14px; }
.tmu-track button { position: relative; display: grid; gap: 2px; align-content: start; text-align: left; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 9px; font-size: .88rem; min-width: 0; transition: border-color .2s var(--ease); }
.tmu-track button + button::before { content: "→"; position: absolute; left: -14px; top: 50%; width: 13px; text-align: center; color: var(--ink-2); font-size: .8rem; transform: translateY(-50%); }
.tmu-track button[aria-checked="true"] { border-color: var(--accent); box-shadow: inset 0 3px 0 var(--accent); }
.tmu-track code { background: none; padding: 0; font-size: .66rem; color: var(--ink-2); overflow-wrap: anywhere; }
.tmu-flag { font-family: var(--f-code); font-size: .6rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.tmu-track button[aria-checked="true"] .tmu-flag { color: var(--accent); }
.tmu-lines, .tmu-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.tmu-lines li { display: grid; grid-template-columns: 8em minmax(0, 1fr); gap: 1px 10px; border: 1px solid var(--line); border-left-width: 3px; background: var(--surface); padding: 6px 10px; font-size: .88rem; }
.tmu-lines li > span { grid-column: 2; }
.tmu-mark { grid-row: 1 / span 2; color: var(--ink-2); }
.tmu-why { font-size: .84rem; color: var(--ink-2); }
.tmu-lines li.caught, .tmu-lines li.quiet { border-left-color: var(--good); }
.tmu-lines li.caught .tmu-mark, .tmu-lines li.quiet .tmu-mark { color: var(--good); }
.tmu-lines li.missed, .tmu-lines li.alarm { border-left-color: var(--pain); background: var(--pain-bg); }
.tmu-lines li.missed .tmu-mark, .tmu-lines li.alarm .tmu-mark { color: var(--pain); }
.tmu-note { font-size: .85rem; color: var(--ink-2); }
@media (max-width: 620px) {
  .tmu-track { grid-auto-flow: row; }
  .tmu-track button + button::before { content: "↓"; left: 50%; top: -14px; transform: translateX(-50%); }
  .tmu-lines li { grid-template-columns: minmax(0, 1fr); } .tmu-lines li > span { grid-column: 1; } .tmu-mark { grid-row: auto; }
}
.tmu.still * { transition: none !important; }
@media (prefers-reduced-motion: reduce) { .tmu-track button { transition: none; } }
`;
