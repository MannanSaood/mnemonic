"use client";
import { useState } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CALLS, STATEMENTS, attempt, decide, init, jobWorks, seenIn, step, thiefGets, type StmtId } from "./model";

type Guess = "yes" | "no" | "last";
const nameOf = (id: StmtId | null) => STATEMENTS.find((s) => s.id === id)?.name ?? "";

export default function CloudIdentityPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const on = new Set(s.on), job = jobWorks(on), thief = thiefGets(on), seen = seenIn(s.days);
  const call = CALLS.find((c) => c.id === s.call)!, d = decide(on, call.action, call.resource), a = attempt(on, call);
  const deny = !d.ok && d.by !== null;
  const steps: [string, string, string][] = [
    ["Does a deny match?", deny ? `Yes: ${nameOf(d.by)}` : "No", deny ? "no" : ""],
    ["Does an allow match?", deny ? "Not asked any more" : d.ok ? `Yes: ${nameOf(d.by)}` : "No", d.ok ? "yes" : ""],
    ["Answer", d.ok ? "Allowed" : deny ? "Refused by the deny" : "Refused, because nothing matches", d.ok ? "yes" : "no"],
  ];
  const takeaway = a.via === "machine" || (s.on.includes("pass") && !s.on.includes("star"))
    ? "The deny holds for this role. The machine acts under another one. Name the roles that may be handed on, or do not give this right."
    : job === 3 && thief === 0 ? "The job does all its work, and taking it over is worth nothing. That is what a narrow role buys."
    : s.on.includes("star") ? "The star makes the job work, and it makes the thief work as well."
    : job < 3 ? "Something is missing. It will show up as an error, on the day the job needs it." : "The job works. Now look at what the thief can still do.";
  return (
    <PgFrame title="The job and the thief" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="One statement allows everything. You add a second one that denies deleting invoices. The job asks to delete an invoice. What happens?"
        options={[{ value: "yes", label: "Allowed, everything means everything" }, { value: "no", label: "Refused" }, { value: "last", label: "The newer statement decides" }]}
        value={guess} onChange={setGuess} revealed={s.sawBoth} answer="no"
        explain="A deny is looked for first, and one is enough. How wide the allow is and which came first plays no part. A thief can still walk around it, as the row for deleting shows."
      />
      <div className="pg-card">
        <span className="label">The policy of the report job</span>
        <div className="dcy-stmts">{STATEMENTS.map((x) => <label key={x.id} className={x.effect}><input type="checkbox" checked={s.on.includes(x.id)} onChange={() => dispatch({ type: "toggle", id: x.id })} /> {x.name}</label>)}</div>
      </div>
      <div className="pg-card">
        <span className="label">What the job really called</span>
        <PgChoice label="How far the log goes back" value={String(s.days)} options={[["7", "Last 7 days"], ["30", "30 days"], ["90", "90 days"]].map(([value, label]) => ({ value, label }))} onChange={(v) => dispatch({ type: "days", value: Number(v) })} />
        <p className="pg-note" aria-live="polite">{seen.map((c) => `${c.action} ${c.resource.split("/")[0]}`).join(", ")}. {seen.length < 3 ? "Is that everything? The log only knows what happened in this time." : "One of them happens once a month."}</p>
      </div>
      <div className="dcy-cols">
        {(["job", "thief"] as const).map((who) => (
          <div key={who}>
            <span className="label">{who === "job" ? "The job needs" : "A thief in the job tries"}</span>
            {CALLS.filter((c) => c.who === who).map((c) => {
              const r = attempt(on, c), good = r.ok === (who === "job");
              return <button key={c.id} aria-pressed={s.call === c.id} className={good ? "good" : "bad"} onClick={() => dispatch({ type: "call", id: c.id })}><b>{c.action}</b> {c.resource}<em>{r.ok ? (r.via === "machine" ? "allowed, through a machine" : "allowed") : "refused"}</em></button>;
            })}
          </div>
        ))}
      </div>
      <ol className="dcy-steps" aria-live="polite" aria-label={`Decision for ${call.action} ${call.resource}`}>
        {steps.map(([q, r, tone]) => <li key={q} className={tone}><span>{q}</span><b>{r}</b></li>)}
      </ol>
      {a.via === "machine" && <p className="pg-note">The job&apos;s own role is refused. So the thief starts a machine, hands it the role &quot;admin&quot;, and the machine does it.</p>}
      <div className="pg-result" aria-live="polite">
        <span className="label">Your policy</span>
        <p>The job can make <b>{job} of 3</b> calls that it needs. A thief who takes it over gets <b>{thief} of 4</b>.</p>
        <p className="pg-takeaway">{takeaway}</p>
      </div>
      <PgSources links={[{ title: "how AWS evaluates policies", href: "https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html" }, { title: "the page on passing a role", href: "https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html" }]} />
      <style>{`
        .dcy-stmts { display: grid; gap: 5px; font-size: .9rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); }
        .dcy-stmts label { display: flex; gap: 7px; align-items: baseline; border-left: 3px solid var(--good); background: var(--surface); padding: 4px 8px; }
        .dcy-stmts label.deny { border-left-color: var(--pain); }
        .dcy-cols { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); }
        .dcy-cols > div { display: grid; gap: 5px; align-content: start; }
        .dcy-cols button { text-align: left; border: 1px solid var(--line); border-left: 4px solid var(--good); background: var(--surface); padding: 5px 9px; font-size: .84rem; overflow-wrap: anywhere; }
        .dcy-cols button.bad { border-left-color: var(--pain); }
        .dcy-cols button[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: -1px; }
        .dcy-cols em { display: block; font-style: normal; color: var(--ink-2); font-size: .78rem; }
        .dcy-cols .bad em { color: var(--pain); }
        .dcy-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); }
        .dcy-steps li { border: 1px solid var(--line); border-top: 4px solid var(--line); background: var(--bg); padding: 6px 10px; display: grid; gap: 3px; font-size: .86rem; align-content: start; }
        .dcy-steps li.yes { border-top-color: var(--good); }
        .dcy-steps li.no { border-top-color: var(--pain); }
        .dcy-steps span { color: var(--ink-2); font-size: .8rem; }
      `}</style>
    </PgFrame>
  );
}
