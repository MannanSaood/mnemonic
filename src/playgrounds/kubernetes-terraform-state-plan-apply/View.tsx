"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { KINDS, NAMES, changes, init, step, untracked, type State, type Verb } from "./model";

type Guess = "none" | "adopt" | "create";
const SIGN: Record<Verb, string> = { create: "+", update: "~", replace: "-/+", destroy: "-", none: "=" };
const WORD: Record<Verb, string> = { create: "create", update: "change in place", replace: "destroy and create again", destroy: "destroy", none: "no change" };

function takeaway(s: State): string {
  if (s.dataLost) return "The database is new and empty. The plan said so before: one line, marked as destroy and create again. Read every plan for that word.";
  if (s.found.doubled) return "Terraform built a second worker, because no line of the state led it to the first. The first one still runs and costs money, and no plan will ever mention it.";
  if (s.found.adopted) return "You repaired the state and touched nothing in the cloud. The whole damage was a missing list of ids.";
  if (s.lost && NAMES.some((n) => s.state[n] === null)) return "The cloud did not change. Only the list of ids is gone, and without it Terraform finds nothing it could compare with.";
  if (untracked(s).length) return "The plan looks only at objects in the state. Silence about an object can mean that all is well, or that nobody told Terraform about it.";
  return "The three lists agree. Change one of them and plan again.";
}

export default function TerraformPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const extra = untracked(s), todo = s.plan ? changes(s.plan) : [];
  const goals: [string, boolean][] = [
    ["Make Terraform build a second worker", s.found.doubled],
    ["Lose the state and get back to no changes, without an apply", s.found.adopted],
    ["Edit the firewall by hand, and keep the edit through a plan with no changes", s.found.kept],
    ["Put something into the cloud that no plan mentions", s.found.silent],
  ];
  return (
    <PgFrame title="Three lists and a plan" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary disabled={s.lost} onClick={() => dispatch({ type: "loseAndPlan" })}>Lose the state, then plan</PgButton>}>
      <PgPredict<Guess>
        question="Three resources are in the configuration, and exactly these three run in the cloud. The state file is lost. What does the next plan say?"
        options={[
          { value: "none", label: "No changes, everything matches" },
          { value: "adopt", label: "It finds the three and adds them to the state" },
          { value: "create", label: "Create all three" },
        ]}
        value={guess} onChange={setGuess} revealed={s.lost && (s.plan !== null || s.applies > 0)} answer="create"
        explain={<>Terraform does not search your cloud. It looks up the ids in its state, and there are none. So all three count as missing.</>}
      />
      <div className="ktf-rows">
        {NAMES.map((n) => {
          const k = KINDS[n], id = s.state[n], want = s.config[n], here = s.cloud.filter((o) => o.name === n);
          const values = [...k.values, ...(k.values.includes(k.hand) ? [] : [k.hand])];
          return (
            <section key={n} className="ktf-row" aria-label={k.address}>
              <h4 className="ktf-name">{k.address}</h4>
              <div className="ktf-cell">
                <span className="label">Configuration: wanted</span>
                <PgChoice label={`${k.address}, ${k.attr}`} value={want ?? "-"} onChange={(v) => dispatch({ type: "config", name: n, value: v === "-" ? null : v })}
                  options={[...values.map((v) => ({ value: v, label: `${k.attr} ${v}` })), { value: "-", label: "no block" }]} />
              </div>
              <div className={"ktf-cell" + (id ? "" : " gap")}>
                <span className="label">State: which one is mine</span>
                {id ? <code>{n} = {id}</code> : <><span className="ktf-none">no entry</span>{here.length > 0 && <PgButton onClick={() => dispatch({ type: "import", name: n })}>Import {here[0].id}</PgButton>}</>}
              </div>
              <div className="ktf-cell">
                <span className="label">Cloud: what exists</span>
                {here.length === 0 && <span className="ktf-none">nothing</span>}
                {here.map((o) => <span key={o.id} className={"ktf-obj" + (o.id === id ? "" : " loose")}><code>{o.id}</code> {k.attr} {o.value}{n === "ledger" ? (o.data ? ", with data" : ", empty") : ""}{o.id === id ? "" : ", not tracked"}</span>)}
                {here.length > 0 && !k.values.includes(k.hand) && <PgButton onClick={() => dispatch({ type: "hand", name: n })}>By hand: {k.attr} {k.hand}</PgButton>}
              </div>
            </section>
          );
        })}
        {s.cloud.filter((o) => o.name === "reports").map((o) => (
          <section key={o.id} className="ktf-row" aria-label="An object made by hand"><h4 className="ktf-name">made by hand</h4>
            <div className="ktf-cell gap"><span className="label">Cloud: what exists</span><span className="ktf-obj loose"><code>{o.id}</code> database reports, not tracked</span></div></section>
        ))}
      </div>
      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "plan" })}>terraform plan</PgButton>
        <PgButton onClick={() => dispatch({ type: "apply" })}>terraform apply</PgButton>
        <PgButton disabled={s.cloud.some((o) => o.name === "reports")} onClick={() => dispatch({ type: "extra" })}>Create a database by hand</PgButton>
      </div>
      <div className="pg-card" aria-live="polite">
        <span className="label">{s.plan ? "The plan" : s.log.length ? "The last apply" : "The plan"}</span>
        {s.plan ? (
          <>
            <ul className="ktf-plan">{s.plan.map((c) => <li key={c.name} className={c.verb}><code>{SIGN[c.verb]} {KINDS[c.name].address}</code><span>{WORD[c.verb]}{c.from && c.to ? `, ${c.from} to ${c.to}` : ""}</span><small>{c.why}</small></li>)}</ul>
            <p className="pg-note">{todo.length ? `${todo.length} of ${s.plan.length} would change. Nothing has happened yet.` : "No changes."}</p>
          </>
        ) : s.log.length ? <ul className="ktf-plan">{s.log.map((l) => <li key={l.text} className={l.ok ? "none" : "destroy"}><code>{l.text}</code></li>)}</ul>
          : <p className="pg-empty">No plan yet. Change a list, or press plan.</p>}
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your cloud, in numbers</span>
        <p><b>{s.cloud.length}</b> objects exist. Terraform knows <b>{s.cloud.length - extra.length}</b> of them, and <b>{extra.length}</b> {extra.length === 1 ? "is" : "are"} invisible to every plan.</p>
        <p className="pg-takeaway">{takeaway(s)}</p>
      </div>
      <div className="pg-req"><span className="label">Challenges</span>
        <ul className="ktf-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul></div>
      <PgSources links={[
        { title: "Rover, a plan and state visualiser", href: "https://github.com/im2nguyen/rover" },
        { title: "the Terraform docs on the purpose of state", href: "https://developer.hashicorp.com/terraform/language/state/purpose" },
      ]} />
      <style>{`
        .ktf-rows { display: grid; gap: 10px; }
        .ktf-row { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); }
        .ktf-name { grid-column: 1 / -1; margin: 0; font-family: var(--f-code); font-size: .82rem; overflow-wrap: anywhere; }
        .ktf-cell { display: grid; gap: 6px; align-content: start; justify-items: start; min-width: 0; padding: 6px 8px; border: 1px solid var(--line); border-top: 3px solid var(--accent); background: var(--surface); font-size: .88rem; }
        .ktf-cell.gap { border-top-color: var(--pain); }
        .ktf-none { color: var(--pain); }
        .ktf-obj.loose { color: var(--pain); }
        .ktf-plan { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 6px; }
        .ktf-plan li { margin: 0; padding: 5px 8px; border-left: 3px solid var(--line); background: var(--surface); display: flex; flex-wrap: wrap; gap: 2px 12px; font-size: .88rem; }
        .ktf-plan code { overflow-wrap: anywhere; }
        .ktf-plan small { color: var(--ink-2); }
        .ktf-plan li.create, .ktf-plan li.update { border-left-color: var(--accent); }
        .ktf-plan li.replace, .ktf-plan li.destroy { border-left-color: var(--pain); }
        .ktf-plan li.replace span, .ktf-plan li.destroy span { color: var(--pain); }
        .ktf-goals { list-style: none; padding-left: 0 !important; }
        .ktf-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
