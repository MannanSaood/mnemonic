"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { NEWCOMER, contradictions, facts, init, listReads, lost, step, summary, type Careful, type Copies, type Guess } from "./model";

export default function NormalizationAndSchemaDesign() {
  const { state: s, dispatch } = useModel(step, init);
  const line = summary(s), all = facts(s), c = contradictions(s), l = lost(s), reads = listReads(s);
  const disputed = new Set(all.filter((f) => f.flat.length > 1).map((f) => f.key));

  return (
    <PgFrame title="One fact, how many places?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Guess>
        question="Acme has three subscriptions, and each row repeats its billing email. Acme changes the email on the page of subscription 1. Which email does the table give for Acme afterwards?"
        options={[
          { value: "new", label: "The new one" },
          { value: "old", label: "The old one" },
          { value: "both", label: "Both" },
        ]}
        value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={s.revealed} answer="both"
        explain="One row has the new email and the others the old one. The table cannot say which is right, and each query gets whichever row it meets." />

      <div className="pg-req">
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "week" })}>Run a normal week</PgButton>
          <PgButton disabled={!!s.customers[NEWCOMER]} onClick={() => dispatch({ type: "signup" })}>{NEWCOMER} signs up</PgButton>
        </div>
        <span className="label">An update of the one table changes</span>
        <PgChoice<Careful> label="An update of the one table changes" value={s.careful} onChange={(careful) => dispatch({ type: "careful", careful })}
          options={[{ value: "row", label: "The row at hand" }, { value: "all", label: "Every copy" }]} />
        <span className="label">Copies in the split design</span>
        <PgChoice<Copies> label="Copies in the split design" value={s.copies} onChange={(copies) => dispatch({ type: "copies", copies })}
          options={[{ value: "none", label: "None" }, { value: "kept", label: "Kept by the database" }]} />
      </div>
      <p className="dns-say" aria-live="polite">{s.said}</p>

      <div className="pg-sides">
        <section className="pg-side" aria-label="One table">
          <header><h4>One table</h4><span className={"pg-status" + (c + l ? "" : " done")}>{c} contradicted, {l} lost</span></header>
          <span className="label">Subscriptions. Press a value to change it.</span>
          <ul className="dns-rows">
            {s.flat.map((r) => (
              <li key={r.id}>
                <span><b>{r.id}</b> {r.customer} · {r.plan}</span>
                <button className="dns-x" aria-label={`Cancel subscription ${r.id}`} onClick={() => dispatch({ type: "cancel", id: r.id })}>Cancel</button>
                <button className={"dns-v" + (disputed.has(`c-${r.customer}`) ? " bad" : "")} aria-label={`Change the email on subscription ${r.id}, now ${r.email}`} onClick={() => dispatch({ type: "email", id: r.id })}>{r.email}</button>
                <button className={"dns-v" + (disputed.has(`p-${r.plan}`) ? " bad" : "")} aria-label={`Change the price on subscription ${r.id}, now $${r.price}`} onClick={() => dispatch({ type: "price", id: r.id })}>${r.price}</button>
              </li>
            ))}
          </ul>
        </section>
        <section className="pg-side" aria-label="Split into three tables">
          <header><h4>Split</h4><span className="pg-status done">0 contradicted, 0 lost</span></header>
          <span className="label">Customers</span>
          <div className="pg-chips">{Object.entries(s.customers).map(([k, v]) => <code key={k}>{k}: {v}</code>)}</div>
          <span className="label">Plans</span>
          <div className="pg-chips">{Object.entries(s.plans).map(([k, v]) => <code key={k}>{k}: ${v}</code>)}</div>
          <span className="label">Subscriptions</span>
          <div className="pg-chips">{s.subs.map((r) => <code key={r.id}>{r.id} {r.customer}, {r.plan}{s.copies === "kept" ? ` (${s.customers[r.customer]}, $${s.plans[r.plan]})` : ""}</code>)}</div>
        </section>
      </div>

      <div className="dns-ask" aria-live="polite">
        <div className="head"><span className="label">Ask both</span><span className="label">One table says</span><span className="label">Split says</span></div>
        {all.map((f) => (
          <div key={f.key} className={f.flat.length === 1 ? "" : "bad"}>
            <span>{f.question}</span><span>{f.flat.length ? f.flat.join(" and ") : "nothing"}</span><span>{f.split}</span>
          </div>
        ))}
      </div>

      <dl className="pg-stats">
        <div><dt>Written, one table</dt><dd>{s.flatWritten} rows</dd></div>
        <div><dt>Written, split</dt><dd>{s.splitWritten} rows</dd></div>
        <div><dt>List all, one table</dt><dd>{reads.flat} rows</dd></div>
        <div><dt>List all, split</dt><dd>{reads.split} rows</dd></div>
      </dl>

      {line && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your updates left behind</span>
          <p>{line}</p>
          <p className="pg-takeaway">Store each fact once, and no update can leave two answers. Copy a fact only for a read that needs it, and only when you know who keeps the copy right.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the Normalization Journey simulation", href: "https://dmccreary.github.io/information-systems/sims/normalization-journey-1nf-to-3nf/" },
        { title: "Aalto University's lesson on normalization", href: "https://opencs.aalto.fi/en/courses/databases/part-8/4-normalization" },
      ]} />

      <style>{`
        .dns-say { margin: 0; min-height: 3em; font-weight: 600; }
        .dns-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
        .dns-rows li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 8px; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-size: .9rem; }
        .dns-v, .dns-x { border: 1px solid var(--line); background: var(--bg); padding: 4px 8px; font-size: .8rem; text-align: left; }
        .dns-v { font-family: var(--f-code); overflow-wrap: anywhere; }
        .dns-v.bad { color: var(--pain); border-color: var(--pain); background: var(--pain-bg); }
        .dns-x { background: transparent; color: var(--ink-2); }
        .dns-ask { border: 1px solid var(--line); background: var(--bg); }
        .dns-ask > div { display: grid; grid-template-columns: 1fr 1.4fr 1fr; gap: 8px; padding: 5px 10px; font-size: .86rem; border-top: 1px solid var(--line); }
        .dns-ask > div:first-child { border-top: 0; }
        .dns-ask span { min-width: 0; overflow-wrap: anywhere; }
        .dns-ask > .bad { background: var(--pain-bg); }
        .dns-ask > .bad span:nth-child(2) { color: var(--pain); font-weight: 600; }
      `}</style>
    </PgFrame>
  );
}
