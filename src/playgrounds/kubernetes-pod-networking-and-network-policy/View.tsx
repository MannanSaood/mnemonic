"use client";
import { useState } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CONNS, POLICIES, init, score, step, verdicts, type State } from "./model";

type Guess = "no" | "yes" | "order";

function Result({ st }: { st: State }) {
  if (st.clicks === 0) return null;
  const r = score(st);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your namespace, in your numbers</span>
      <p>
        With <b>{st.on.length}</b> {st.on.length === 1 ? "policy" : "policies"}{st.enforced ? "" : " that nobody enforces"}, {r.works} of {r.needed} needed connections work, and <b>{r.exposed} of {r.attacks}</b> that a break-in would use are open.
      </p>
      <p className="pg-takeaway">A pod is open until a policy selects it. After that it accepts what any of its policies allows, and nothing else. To close a path to a pod that is already selected, remove the policy that allows it. Adding another one cannot do it.</p>
    </div>
  );
}

export default function NetworkPolicyPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const v = verdicts(st), r = score(st);
  const goals: [string, boolean][] = [
    ["Add vault-from-api and still let the resizer in", st.found.union],
    ["Break the api's allowed path to the vault by forgetting DNS", st.found.dns],
    [`Have all ${r.needed} needed connections and none of the other ${r.attacks}`, st.found.solved],
    ["Make three or more policies do nothing", st.found.ignored],
  ];
  const group = (need: boolean) => (
    <ul className="knet-conns">
      {CONNS.map((c, i) => c.need === need && (
        <li key={c.from + c.to} className={v[i].open === need ? "good" : "bad"}>
          <span className="knet-pair"><code>{c.from} → {c.to}</code><small>{c.what}</small><b>{v[i].open ? "open" : "blocked"}</b></span>
          <span className="knet-why">{v[i].why}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <PgFrame title="Close the vault" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="One policy lets every payments pod call every other. You add a second one that lets only the api into the vault. Can the resizer still reach the vault?"
        options={[
          { value: "no", label: "No, the narrower one wins" },
          { value: "yes", label: "Yes" },
          { value: "order", label: "It depends on which was created first" },
        ]}
        value={guess} onChange={setGuess} revealed={st.found.union} answer="yes"
        explain={<>The vault is selected by both, and it accepts what either allows. There is no ranking and no order. Now find out how to close it.</>}
      />

      <div className="pg-card">
        <span className="label">Policies in the payments namespace</span>
        <ul className="knet-pols">
          {POLICIES.map((p) => {
            const on = st.on.includes(p.id);
            return (
              <li key={p.id}>
                <button className={"knet-pol" + (on ? " on" : "")} aria-pressed={on} onClick={() => dispatch({ type: "toggle", id: p.id })}>
                  <span><i aria-hidden="true">{on ? "■" : "□"}</i> <code>{p.name}</code></span>
                  <small>{p.says}</small>
                </button>
              </li>
            );
          })}
        </ul>
        <span className="label">The network plugin of this cluster</span>
        <PgChoice<"yes" | "no"> label="The network plugin" value={st.enforced ? "yes" : "no"} onChange={(x) => { if ((x === "yes") !== st.enforced) dispatch({ type: "plugin" }); }}
          options={[{ value: "yes", label: "Enforces policies" }, { value: "no", label: "Does not support them" }]} />
      </div>

      <p className="knet-msg" role="status">
        {st.last ? `${st.last.text}. Of the seven connections below, it opened ${st.last.opened} and closed ${st.last.closed}.` : "payments has three pods: api, vault and resizer. The resizer handles uploaded pictures, and somebody has broken into it."}
      </p>

      <div className="pg-sides">
        <div className="pg-side"><header><h4>Needed</h4><span className={"pg-status" + (r.works === r.needed ? " done" : "")}>{r.works} of {r.needed} work</span></header>{group(true)}</div>
        <div className="pg-side"><header><h4>Not wanted</h4><span className={"pg-status" + (r.exposed === 0 ? " done" : "")}>{r.exposed} of {r.attacks} open</span></header>{group(false)}</div>
      </div>

      <Result st={st} />

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="knet-goals">{goals.map(([x, ok]) => <li key={x} className={ok ? "done" : ""}>{ok ? "✓" : "○"} {x}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "the Network Policy Editor", href: "https://editor.networkpolicy.io" },
        { title: "Kubernetes Network Policy Recipes", href: "https://github.com/ahmetb/kubernetes-network-policy-recipes" },
      ]} />
      <style>{`
        .knet-pols, .knet-conns { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
        .knet-pols { grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr)); }
        .knet-pol { width: 100%; height: 100%; text-align: left; display: grid; gap: 2px; align-content: start; border: 1px solid var(--line); background: var(--surface); padding: 7px 10px; }
        .knet-pol.on { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
        .knet-pol i { font-style: normal; color: var(--accent); }
        .knet-pol code { font-size: .8rem; }
        .knet-pol small { color: var(--ink-2); font-size: .82rem; }
        .knet-msg { margin: 0; border-left: 3px solid var(--line); padding-left: 10px; }
        .knet-conns li { border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--surface); padding: 6px 9px; display: grid; gap: 2px; min-width: 0; }
        .knet-conns li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
        .knet-pair { display: flex; flex-wrap: wrap; gap: 0 8px; align-items: baseline; }
        .knet-pair code { font-size: .78rem; }
        .knet-pair small { color: var(--ink-2); flex: 1 1 auto; }
        .knet-pair b { font-family: var(--f-code); font-size: .7rem; text-transform: uppercase; color: var(--good); }
        .bad .knet-pair b { color: var(--pain); }
        .knet-why { font-size: .86rem; overflow-wrap: anywhere; }
        .knet-goals { list-style: none; padding-left: 0 !important; }
        .knet-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
