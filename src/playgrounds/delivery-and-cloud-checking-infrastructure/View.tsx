"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DATA, allJudged, count, driftResult, init, losesData, plans, removes, ruleScore, score, step, stops, type Drift, type Rule } from "./model";

type Guess = "tags" | "image" | "rename";
const RULES: { value: Rule; label: string }[] = [
  { value: "none", label: "No rule" }, { value: "size", label: "Stop plans with more than 20 changes" }, { value: "delete", label: "Stop every delete" }, { value: "data", label: "Stop deletes of things with data" },
];
const DRIFT: { value: Drift; label: string }[] = [{ value: "apply", label: "Apply, the code is right" }, { value: "code", label: "Write 200 GB into the code" }, { value: "leave", label: "Leave it" }];

export default function CheckingInfrastructurePlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const done = allJudged(s), mine = score(s), r = s.rule ? ruleScore(s.rule) : null;
  return (
    <PgFrame title="Approve or stop" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="You see only the titles of three changes. Which one would you read first, because it could delete data?"
        options={[{ value: "tags", label: "Add cost labels to everything" }, { value: "image", label: "New system image for the workers" }, { value: "rename", label: "Follow the naming rule" }]}
        value={guess} onChange={setGuess} revealed={done} answer="rename"
        explain="A rename gives the database a new address. For the tool the old one is no longer wanted, so it is deleted, and an empty one is made."
      />
      <div className="dci-plans">
        {plans(s).map((p) => {
          const v = s.verdicts[p.id], halted = s.rule ? stops(s.rule, p) : false;
          return (
            <div key={p.id} className="dci-plan">
              <b>{p.title}</b><span className="dci-count">{count(p)} {count(p) === 1 ? "change" : "changes"}</span>
              <ul>
                {p.entries.map((e) => <li key={e.address} className={(done || s.rule) && removes(e) && DATA.includes(e.type) ? "danger" : ""}><code>{e.sign}</code><span>{e.address}<em>{e.note}</em></span></li>)}
                {!p.entries.length && <li><code>=</code><span>database.orders_db has moved to database.orders<em>Nothing to destroy, nothing to add.</em></span></li>}
              </ul>
              <div className="dci-verdict" role="group" aria-label={`Your decision for: ${p.title}`}>
                <button aria-pressed={v === "ok"} onClick={() => dispatch({ type: "judge", id: p.id, value: "ok" })}>Approve</button>
                <button aria-pressed={v === "stop"} onClick={() => dispatch({ type: "judge", id: p.id, value: "stop" })}>Stop</button>
              </div>
              {s.rule && s.rule !== "none" && <p className={halted ? (losesData(p) ? "right" : "wrong") : losesData(p) ? "wrong" : "right"}>{halted ? "The rule stops it." : "The rule lets it through."}</p>}
            </div>
          );
        })}
      </div>
      <div className="pg-card">
        <span className="label">A rule that reads every plan</span>
        <PgChoice<Rule | ""> label="Rule" value={s.rule ?? ""} options={RULES} onChange={(v) => v && dispatch({ type: "rule", value: v })} />
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "moved" })}>{s.moved ? "Take the moved block out of the rename" : "Add a moved block to the rename"}</PgButton></div>
      </div>
      <div className="pg-card">
        <span className="label">Last night, by hand</span>
        <p className="pg-note">The disk of the invoices was full. A colleague made it larger in the console, from 100 to 200 GB. The code still says 100. What do you do?</p>
        <PgChoice<Drift | ""> label="What to do with the manual change" value={s.drift ?? ""} options={DRIFT} onChange={(v) => v && dispatch({ type: "drift", value: v })} />
        {s.drift && <p className="pg-note" aria-live="polite">Real disk: <b>{driftResult[s.drift].disk} GB</b>, in the code: <b>{driftResult[s.drift].code} GB</b>. {driftResult[s.drift].next}</p>}
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your review</span>
        <p>{done ? <>{mine.lost ? <>You approved the plan that <b>deletes the orders database</b>.</> : <>You stopped the plan that deletes the orders database.</>} You also stopped <b>{mine.needless}</b> harmless {mine.needless === 1 ? "plan" : "plans"}.</> : "Decide for all four plans."}{r && s.rule !== "none" && <> The rule {r.lost ? <b>misses the lost database</b> : "finds the lost database"} and stops <b>{r.needless}</b> harmless {r.needless === 1 ? "plan" : "plans"}.</>}</p>
        <p className="pg-takeaway">{s.rule === "size" ? "Size says nothing about danger. The worst plan here has two entries." : s.rule === "delete" ? "It finds the bad one, and it cries wolf twice. After a month, people click it away." : s.rule === "data" ? "It asks the one question that matters, and it is as awake on the hundredth plan as on the first." : "Look for a minus sign next to something that holds data. All the rest can be repaired."}</p>
      </div>
      <PgSources links={[{ title: "how Terraform handles moved addresses", href: "https://developer.hashicorp.com/terraform/language/modules/develop/refactoring" }, { title: "the tutorial on drift", href: "https://developer.hashicorp.com/terraform/tutorials/state/resource-drift" }]} />
      <style>{`
        .dci-plans { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); }
        .dci-plan { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 6px; align-content: start; font-size: .88rem; }
        .dci-count { font-family: var(--f-code); font-size: .72rem; color: var(--ink-2); }
        .dci-plan ul { list-style: none; margin: 0; padding: 4px; background: var(--surface); border: 1px solid var(--line); display: grid; gap: 3px; }
        .dci-plan li { display: grid; grid-template-columns: 2.4em minmax(0, 1fr); font-family: var(--f-code); font-size: .72rem; overflow-wrap: anywhere; padding: 2px; }
        .dci-plan li code { background: none; padding: 0; font-weight: 700; }
        .dci-plan li em { display: block; font-style: normal; color: var(--ink-2); }
        .dci-plan li.danger { background: var(--pain-bg); }
        .dci-plan li.danger code { color: var(--pain); }
        .dci-verdict { display: flex; gap: 6px; }
        .dci-verdict button { border: 1px solid var(--line); background: var(--surface); padding: 4px 12px; font-size: .84rem; }
        .dci-verdict button[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
        .dci-plan p { margin: 0; }
        .dci-plan p.right { color: var(--good); }
        .dci-plan p.wrong { color: var(--pain); }
      `}</style>
    </PgFrame>
  );
}
