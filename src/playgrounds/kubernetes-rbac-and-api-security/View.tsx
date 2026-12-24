"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BINDINGS, allowedBy, extras, init, needs, reaches, step, works, type Ns, type Resource, type Rule, type Settings, type Verb } from "./model";

type Guess = "no" | "binding" | "both";
const ruleText = (r: Rule, s: Settings, binding: string) =>
  `${r.verbs.join(", ")} on ${r.resources.join(", ")}${binding === "deployer" && s.named && r.resources[0] === "deployments" ? " named payments" : ""}`;

function takeaway(s: Settings, left: number, ok: boolean): string {
  if (!ok) return "The deploy job is broken: no rule allows one of its three steps. Give back exactly that rule.";
  if (left === 0) return "The job still works, and a stolen token can do little else. RBAC decided which object it may touch. The admission policy decided what it may change in it.";
  if (left === 1 && !s.guard) return "This is as far as RBAC goes. Changing a Deployment includes changing what its pods mount, and no rule can split the two. An admission policy can.";
  if (left === 6) return "Every rule helps to add up to this. Switch rules off and see which powers go, and which have a second source.";
  return `${left} ${left === 1 ? "power is" : "powers are"} left that the job does not need. Each line shows where it comes from.`;
}

export default function RbacPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const s = st.settings, left = extras(s), ok = works(s), a = st.ask, hits = allowedBy(a, s);
  const removed = s.off.includes("secrets");
  const goals: [string, boolean][] = [
    ["Close every direct road to the payments Secrets, and find the one that is left", st.found.direct],
    ["Break the deploy, and repair it with one rule", st.found.broke && ok],
    ["Get down to one extra power with RBAC alone", st.found.limit],
    ["Keep the deploy working with no extra power", st.found.clean],
  ];
  return (
    <PgFrame title="Trim the deploy job" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary disabled={removed} onClick={() => dispatch({ type: "toggle", id: "secrets" })}>Remove its Secrets rule</PgButton>}>
      <PgPredict<Guess>
        question="The deploy job's token leaked. You remove the rule for Secrets from its role. Can the token still get at the Secrets of payments?"
        options={[
          { value: "no", label: "No, that was the rule" },
          { value: "binding", label: "Yes, through another binding" },
          { value: "both", label: "Yes, through other bindings and through a pod" },
        ]}
        value={guess} onChange={setGuess} revealed={removed || guess !== null && s.off.length > 0} answer="both"
        explain={<>Two other bindings give the same right, one of them through a group. And an account that can start or change a pod can let that pod mount any Secret in the namespace.</>}
      />
      <div className="pg-grid">
        <div className="krbac-col">
          {BINDINGS.map((b) => (
            <div key={b.name} className="pg-card">
              <span className="label">{b.kind} {b.name}</span>
              <p className="krbac-who">For {b.subject}, in {b.ns === "*" ? "every namespace" : b.ns}</p>
              {b.rules.map((r) => {
                const on = !s.off.includes(r.id);
                return (
                  <label key={r.id} className={"krbac-rule" + (on ? "" : " off")}>
                    <input type="checkbox" checked={on} onChange={() => dispatch({ type: "toggle", id: r.id })} /> <code>{ruleText(r, s, b.name)}</code>
                  </label>
                );
              })}
            </div>
          ))}
          <div className="pg-card">
            <span className="label">Finer limits</span>
            <label className="krbac-rule"><input type="checkbox" checked={s.named} onChange={(e) => dispatch({ type: "set", patch: { named: e.target.checked } })} /> <span>deployer may touch only the Deployment named payments</span></label>
            <label className="krbac-rule"><input type="checkbox" checked={s.guard} onChange={(e) => dispatch({ type: "set", patch: { guard: e.target.checked } })} /> <span>Admission policy: this account may change only the image, and only on payments</span></label>
          </div>
        </div>
        <div className="krbac-col" aria-live="polite">
          <div className="pg-card">
            <span className="label">What the job needs</span>
            <ul className="krbac-list">{needs(s).map((n) => (
              <li key={n.id} className={n.by.length ? "good" : "bad"}><b>{n.text}</b><small>{n.by.length ? `allowed by ${[...new Set(n.by.map((h) => h.binding))].join(" and ")}` : "403 Forbidden: no rule allows it"}</small></li>))}</ul>
          </div>
          <div className="pg-card">
            <span className="label">What a stolen token could do as well</span>
            <ul className="krbac-list">{reaches(s).map((r) => (
              <li key={r.id} className={r.via.length ? "bad" : "good"}><b>{r.text}</b>{r.via.length ? r.via.map((v) => <small key={v}>{v}</small>) : <small>no longer possible</small>}</li>))}</ul>
          </div>
        </div>
      </div>
      <div className="pg-card">
        <span className="label">Ask the API server: may deployer do this?</span>
        <PgChoice<Verb> label="Verb" value={a.verb} onChange={(verb) => dispatch({ type: "ask", patch: { verb } })} options={(["get", "list", "watch", "create", "patch"] as Verb[]).map((v) => ({ value: v, label: v }))} />
        <PgChoice<Resource> label="Resource" value={a.resource} onChange={(resource) => dispatch({ type: "ask", patch: { resource } })} options={(["deployments", "pods", "pods/exec", "secrets", "configmaps"] as Resource[]).map((v) => ({ value: v, label: v }))} />
        <PgChoice<Ns> label="Namespace" value={a.ns} onChange={(ns) => dispatch({ type: "ask", patch: { ns } })} options={[{ value: "payments", label: "in payments" }, { value: "refunds", label: "in refunds" }]} />
        <p className="krbac-answer" aria-live="polite"><b className={hits.length ? "yes" : "no"}>{hits.length ? "yes" : "no"}</b> {hits.length ? `${hits.length === 1 ? "One rule allows" : `${hits.length} rules allow`} it, from ${[...new Set(hits.map((h) => h.binding))].join(" and ")}. One is enough.` : `No rule allows it${a.resource === "deployments" && s.named ? " for Deployments in general" : ""}. That is the only way RBAC says no.`}</p>
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your role, in your numbers</span>
        <p>You switched off <b>{s.off.length}</b> of 8 rules. The deploy <b>{ok ? "works" : "fails"}</b>, and <b>{left.length}</b> of 6 extra powers are left.</p>
        <p className="pg-takeaway">{takeaway(s, left.length, ok)}</p>
      </div>
      <div className="pg-req"><span className="label">Challenges</span>
        <ul className="krbac-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul></div>
      <PgSources links={[
        { title: "rbac-tool", href: "https://github.com/alcideio/rbac-tool" },
        { title: "the RBAC good practices of the Kubernetes docs", href: "https://kubernetes.io/docs/concepts/security/rbac-good-practices/" },
      ]} />
      <style>{`
        .krbac-col { display: grid; gap: 12px; align-content: start; min-width: 0; }
        .krbac-who { margin: 0; font-size: .84rem; color: var(--ink-2); }
        .krbac-rule { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px; align-items: baseline; font-size: .9rem; }
        .krbac-rule input { accent-color: var(--accent); }
        .krbac-rule code { font-size: .74rem; overflow-wrap: anywhere; }
        .krbac-rule.off code { text-decoration: line-through; opacity: .65; }
        .krbac-list { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 6px; }
        .krbac-list li { margin: 0; padding: 5px 8px; border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--surface); display: grid; gap: 2px; }
        .krbac-list li.bad { border-left-color: var(--pain); }
        .krbac-list b { font-size: .92rem; }
        .krbac-list small { font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
        .krbac-list li.bad small { color: var(--pain); }
        .krbac-answer { margin: 0; }
        .krbac-answer .yes { color: var(--accent); }
        .krbac-answer .no { color: var(--ink-2); }
        .krbac-goals { list-style: none; padding-left: 0 !important; }
        .krbac-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
