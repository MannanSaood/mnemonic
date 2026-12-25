"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CODE, PLANS, empty, init, step, type Plan, type State } from "./model";

type Guess = "ok" | "slow" | "worse";

function takeaway(s: State): string {
  const bad = s.reports.some((r) => r.failed > 0), last = s.at === PLANS[s.plan].length - 1;
  if (s.rolled && bad && s.plan === "small") return last ? "Dropping is the one step without a way back. That is why it comes last, days after everything else has settled." : "The older version met rows or columns that it does not know. Look at what it reads and writes.";
  if (s.rolled && bad) return "You rolled back the code. The table stayed as it was, and the old code does not fit it any more.";
  if (s.rolled) return "The old version works with the table as it is now. This step can be undone, and you have time to look for the fault.";
  if (s.reports.some((r) => r.why.includes("customers"))) return "The new column is there and partly empty. Copy the old values, and do it while every running version writes both.";
  if (s.plan === "one" && s.at > 0 && !last) return "Two versions run, and the table fits only one of them. No order of migration and deploy avoids this.";
  if (s.plan === "one" && last) return "It looks fine now. Press roll back and see what way out you have.";
  if (s.plan === "small" && last) return "Four small releases, and at each moment both running versions could work with the table.";
  return "Two versions always run side by side for a while. The table has to fit both.";
}

export default function OldAndNewPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const stages = PLANS[s.plan], end = s.at === stages.length - 1, failed = s.reports.reduce((a, r) => a + r.failed, 0);
  const goals: [string, boolean][] = [
    ["Roll back and make things worse", s.seen.backFails],
    ["Rename the column without one failed request", s.seen.doneClean],
    ["Find an empty address that a new version trips over", s.seen.emptyRead],
  ];
  return (
    <PgFrame title="Rename mail to email" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="One release renames the column and brings the code that uses the new name. It is live everywhere, and then a fault turns up. You roll the code back. What happens?"
        options={[{ value: "ok", label: "All is as before" }, { value: "slow", label: "It works, but slowly" }, { value: "worse", label: "Every request fails" }]}
        value={guess} onChange={setGuess} revealed={s.seen.backFails} answer="worse"
        explain="A rollback brings back the old code and not the old table. The old code asks for mail, and there is no such column any more."
      />
      <PgChoice<Plan> label="How to rename" value={s.plan} options={[{ value: "one", label: "In one release" }, { value: "small", label: "In small steps" }]} onChange={(value) => dispatch({ type: "plan", value })} />
      <ol className="don-steps">{stages.map((x, i) => <li key={x.label} className={i === s.at ? "now" : i < s.at ? "past" : ""} aria-current={i === s.at ? "step" : undefined}>{x.label}</li>)}</ol>
      <div className="pg-actions">
        <PgButton primary disabled={end && !s.rolled} onClick={() => dispatch({ type: "next" })}>{s.rolled ? "Deploy it again" : "Next step"}</PgButton>
        <PgButton disabled={s.at === 0 || s.rolled} onClick={() => dispatch({ type: "back" })}>Roll back the code</PgButton>
        {s.plan === "small" && <PgButton disabled={s.cols.length < 2 || empty(s, "email") === 0} onClick={() => dispatch({ type: "copy" })}>Copy missing addresses now</PgButton>}
      </div>
      {s.plan === "small" && <label className="don-forget"><input type="checkbox" checked={s.forget} onChange={() => dispatch({ type: "forget" })} /> Forget to copy the old addresses</label>}
      <div className="pg-grid">
        <div className="pg-card" aria-live="polite">
          <span className="label">Running now{s.rolled ? ", after the rollback" : ""}</span>
          {s.running.map((v) => {
            const r = s.reports.find((x) => x.ver === v);
            return <div key={v} className={"don-ver" + (r?.failed ? " bad" : "")}><b>{v === "new" ? "new version" : v === "v1" ? "v1, the old version" : v}</b><span>{CODE[v].says}</span><small>{!r ? "no traffic yet" : r.failed ? `${r.failed} of 100 requests fail: ${r.why}` : "100 of 100 requests work"}</small></div>;
          })}
        </div>
        <div className="pg-card">
          <span className="label">The table, {s.rows.length} customers</span>
          {(["mail", "email"] as const).map((c) => {
            const there = s.cols.includes(c), full = s.rows.length - empty(s, c);
            return <div key={c} className={"don-col" + (there ? "" : " gone")}><code>{c}</code>{there ? <><span className="don-bar"><i style={{ width: `${(full / s.rows.length) * 100}%` }} /></span><small>{full} filled, {s.rows.length - full} empty</small></> : <small>does not exist</small>}</div>;
          })}
        </div>
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your rename</span>
        <p>{failed ? <><b>{failed}</b> requests fail right now. </> : null}So far <b>{s.failed.one}</b> requests failed in one release and <b>{s.failed.small}</b> in small steps.</p>
        <p className="pg-takeaway">{takeaway(s)}</p>
      </div>
      <div className="pg-req"><span className="label">Challenges</span><ul className="don-goals">{goals.map(([t, ok]) => <li key={t} className={ok ? "ok" : ""}>{ok ? "✓" : "○"} {t}</li>)}</ul></div>
      <PgSources links={[
        { title: "Parallel Change by Danilo Sato", href: "https://martinfowler.com/bliki/ParallelChange.html" },
        { title: "DORA on database change management", href: "https://dora.dev/capabilities/database-change-management/" },
      ]} />
      <style>{`
        .don-steps { margin: 0; padding: 0 !important; list-style: none; display: grid; gap: 3px; counter-reset: don; }
        .don-steps li { margin: 0; padding: 3px 9px; border-left: 3px solid var(--line); font-size: .9rem; color: var(--ink-2); counter-increment: don; }
        .don-steps li::before { content: counter(don) ". "; font-family: var(--f-code); font-size: .78rem; }
        .don-steps li.past { border-left-color: var(--good); }
        .don-steps li.now { border-left-color: var(--accent); background: var(--hl); color: var(--ink); font-weight: 600; }
        .don-forget { font-size: .9rem; display: flex; gap: 6px; align-items: baseline; }
        .don-ver { display: grid; gap: 2px; border: 1px solid var(--line); border-left: 4px solid var(--good); background: var(--surface); padding: 6px 10px; font-size: .88rem; }
        .don-ver.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .don-ver.bad small { color: var(--pain); }
        .don-col { display: grid; grid-template-columns: 4em minmax(0, 1fr); gap: 2px 10px; align-items: center; }
        .don-col small { grid-column: 2; color: var(--ink-2); }
        .don-col.gone code { text-decoration: line-through; opacity: .6; }
        .don-bar { height: 14px; background: var(--pain-bg); border: 1px solid var(--line); }
        .don-bar i { display: block; height: 100%; background: var(--accent); }
        .don-goals { list-style: none; padding-left: 0 !important; }
        .don-goals li.ok { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
