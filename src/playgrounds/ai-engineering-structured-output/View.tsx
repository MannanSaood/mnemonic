"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, INVOICE, MANY, fields, init, outcome, step, type Setup } from "./model";

const pct = (p: number) => `${Math.round(p * 100)}%`;
const n = (k: number) => k.toLocaleString("en");

export default function StructuredOutputPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const f = fields(s), o = outcome(s);
  const toggle = (name: keyof Setup, label: string, on: string, off: string) => (
    <div className="aiso-row"><span className="aiso-k">{label}</span>
      <PgChoice<string> label={label} value={s[name] ? "on" : "off"} onChange={(v) => dispatch({ type: "set", name, on: v === "on" })} options={[{ value: "off", label: off }, { value: "on", label: on }]} /></div>
  );
  return (
    <PgFrame title="A schema and a missing date" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <div className="pg-card">
        <span className="label">The invoice</span>
        <pre className="aiso-inv">{INVOICE.join("\n")}</pre>
      </div>
      <PgPredict
        question="This invoice names no due date. The schema says that due_date is required and must be a date. The service allows only answers that fit the schema. What comes back?"
        options={[{ value: "error", label: "An error" }, { value: "empty", label: "An answer without the field" }, { value: "invent", label: "An invented date" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.ran} answer="invent"
        explain="An invented date. Everything that would have said “there is none” was struck out before the model could choose it. The only values left are dates." />
      {!s.ran ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Ask with this schema</PgButton></div> : (
        <>
          <div className="pg-card">
            <span className="label">Your setup</span>
            {toggle("mask", "Schema", "Enforced while writing", "Only asked for")}
            {toggle("nullable", "due_date", "Date or null", "Always a date")}
            {toggle("check", "Your code", "Looks for the date in the invoice", "Trusts the values")}
          </div>
          <div className="pg-card">
            <span className="label">What the model may write next</span>
            <div className="aiso-fields">
              {f.map((x) => (
                <div key={x.id}>
                  <b className="aiso-k">{x.label}</b>
                  <ul>{x.options.map((op) => (
                    <li key={op.text} className={op.struck ? "struck" : op.right ? "right" : "wrong"}>
                      <code>{op.text}</code><span className="aiso-bar"><i style={{ width: pct(op.odds) }} /></span><em>{op.struck ? "forbidden" : pct(op.odds)}</em>
                    </li>
                  ))}</ul>
                </div>
              ))}
            </div>
            <p className="pg-note">Teal is right for this invoice, red is not. The mask looks only at the form.</p>
          </div>
          <div className="pg-card">
            <span className="label">{n(MANY)} invoices like this one</span>
            <div className="aiso-stack" role="img" aria-label={`${o.right} right, ${o.review} sent to a person, ${o.invented} invented dates accepted, ${o.broken} unreadable`}>
              <i className="right" style={{ width: `${o.right / 10}%` }} /><i className="review" style={{ width: `${o.review / 10}%` }} /><i className="invented" style={{ width: `${o.invented / 10}%` }} /><i className="broken" style={{ width: `${o.broken / 10}%` }} />
            </div>
            <dl className="pg-stats">
              <div><dt>Right, no date</dt><dd>{n(o.right)}</dd></div>
              <div><dt>Sent to a person</dt><dd>{n(o.review)}</dd></div>
              <div className={o.invented ? "bad" : ""}><dt>Paid on a made-up date</dt><dd>{n(o.invented)}</dd></div>
              <div className={o.broken ? "bad" : ""}><dt>Unreadable</dt><dd>{n(o.broken)}</dd></div>
            </dl>
          </div>
          <div className="pg-card"><span className="label">Challenges</span>
            <ol className="aiso-ch">{CHALLENGES.map((c) => { const d = s.seen.includes(c.id); return <li key={c.id} className={d ? "done" : ""}>{d ? "✓ " : ""}{c.text}</li>; })}</ol></div>
          <div className="pg-result" aria-live="polite">
            <span className="label">Your result</span>
            <p>{n(MANY - o.broken)} of {n(MANY)} answers had the right form. {o.invented > 0 ? `${n(o.invented)} of them carried a date that nobody wrote.` : "No made-up date got through."}</p>
            <p className="pg-takeaway">{o.invented === MANY ? "Every answer is valid and every answer is wrong. A schema with no way to say “not there” forces the model to invent."
              : o.broken > 0 ? "Asking politely for JSON works most of the time. An enforced schema removes the rest of these errors."
              : o.invented > 0 ? "The form is now certain, the value is not. Your code still has to check what the schema cannot."
              : "The schema guarantees the form, null leaves room for the truth, and your check catches what is left."}</p>
          </div>
        </>
      )}
      <p className="pg-note">A small simulation. The odds were written by hand and no model is called. Real services mask single tokens instead of whole values.</p>
      <PgSources links={[
        { title: "the paper on guided generation with state machines", href: "https://arxiv.org/abs/2307.09702" },
        { title: "a provider’s structured output guide", href: "https://developers.openai.com/api/docs/guides/structured-outputs" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.aiso-inv { margin: 0; font-family: var(--f-code); font-size: .78rem; white-space: pre-wrap; background: var(--surface); border: 1px solid var(--line); padding: 8px 10px; }
.aiso-row { display: grid; grid-template-columns: 90px minmax(0, 1fr); gap: 8px; align-items: center; } .aiso-row .pg-choice { justify-self: start; }
.aiso-k { font-family: var(--f-code); font-size: .66rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); font-weight: 600; }
.aiso-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px 16px; }
.aiso-fields ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; }
.aiso-fields li { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) 62px; gap: 6px; align-items: center; font-size: .76rem; }
.aiso-fields code { overflow-wrap: anywhere; font-size: .72rem; background: none; padding: 0; } .aiso-fields em { font-style: normal; text-align: right; font-variant-numeric: tabular-nums; }
.aiso-fields .struck { opacity: .55; } .aiso-fields .struck code { text-decoration: line-through; }
.aiso-bar { height: 9px; border: 1px solid var(--line); background: var(--surface); } .aiso-bar i { display: block; height: 100%; background: var(--pain); transition: width .2s; } .aiso-fields .right .aiso-bar i { background: var(--accent); }
.aiso-stack { display: flex; height: 16px; border: 1px solid var(--line); background: var(--surface); } .aiso-stack i { transition: width .2s; }
.aiso-stack .right { background: var(--accent); } .aiso-stack .review { background: var(--ink-2); } .aiso-stack .invented { background: var(--pain); } .aiso-stack .broken { background: repeating-linear-gradient(45deg, var(--pain) 0 2px, var(--pain-bg) 2px 6px); }
.aiso-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; } .aiso-ch .done { color: var(--good); }
@media (max-width: 460px) { .aiso-row { grid-template-columns: 1fr; gap: 3px; } }
@media (prefers-reduced-motion: reduce) { .aiso-bar i, .aiso-stack i { transition: none; } }
`;
