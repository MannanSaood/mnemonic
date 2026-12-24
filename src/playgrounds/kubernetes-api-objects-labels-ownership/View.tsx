"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { HASH, WANT, hungPod, hungShare, init, served, short, step, type Key, type Pod, type State } from "./model";

type Guess = "deleted" | "restarted" | "runs";

function PodCard({ p, s, act }: { p: Pod; s: State; act: (key: Key) => void }) {
  const chip = (key: Key, on: boolean, text: string, does: string) => (
    <button className={"klab-chip" + (on ? " on" : "")} aria-label={`${short(p)}: ${text}. ${does}`} onClick={() => act(key)}>{text}</button>
  );
  return (
    <li className={"klab-pod" + (p.hung ? " hung" : "")}>
      <div className="klab-name"><b>…-{short(p)}</b><span>{p.hung ? "running, hangs on every payment" : "running, healthy"}</span></div>
      <div className="klab-chips">
        {chip("app", p.app === "payments", `app: ${p.app}`, "Press to change the value")}
        {chip("hash", p.hash !== null, p.hash ? `pod-template-hash: ${p.hash}` : "pod-template-hash: removed", "Press to add or remove")}
        {chip("note", p.note, p.note ? "oncall: priya" : "+ oncall: priya", "Press to add or remove")}
      </div>
      <div className="klab-links">
        <span className={served(p) ? "yes" : "no"}>{served(p) ? "✓ gets traffic" : "✕ no traffic"}</span>
        <span className={p.owned ? "yes" : "no"}>{p.owned ? "✓ owned by the ReplicaSet" : s.rs ? "✕ no owner" : "✕ no owner left"}</span>
      </div>
    </li>
  );
}

export default function LabelsPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const h = hungPod(s), share = hungShare(s);
  const inService = s.pods.filter(served), owned = s.pods.filter((p) => p.owned);
  const quarantined = !!h && !served(h);
  const goals: [string, boolean][] = [
    ["Keep the hung pod running with no customer on it, and 3 healthy pods serving", s.found.quarantine],
    ["Get a pod out of the ReplicaSet while the Service still uses it", s.found.half],
    ["Change a label that changes nothing", s.found.ignored],
    ["Delete the Deployment and have a pod survive", s.found.survivor],
  ];
  const take = !h ? "The hung pod is gone, and so is what it could have told you. Reset and try a label instead."
    : !s.rs ? "Deletion follows owner references. A pod without one is left alone, so remember to delete it yourself."
    : quarantined && h.owned === false ? "One label moved the pod out of two sets at once. Nothing touched the process, so you can take a heap dump now. When you are done, delete the pod by name."
    : !served(h) ? "The pod gets no traffic."
    : !h.owned ? "The Service and the ReplicaSet use different selectors. This label is only in the ReplicaSet's, so customers still reach the hung pod."
    : "The hung pod matches both selectors, so it is counted as a good replica and gets its share of payments.";

  return (
    <PgFrame title="Free the hung pod" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="One of 3 payments pods hangs, and you want a heap dump from it. You change its label app from payments to debug. What happens to that pod?"
        options={[
          { value: "deleted", label: "The ReplicaSet deletes it" },
          { value: "restarted", label: "It restarts with the new label" },
          { value: "runs", label: "It keeps running, on its own" },
        ]}
        value={guess} onChange={setGuess} revealed={s.edits > 0 && s.log.length > 0 && (quarantined || s.found.quarantine)} answer="runs"
        explain={<>A label is data about the pod, and the process never sees the change. Two selectors stop matching, so the Service drops the pod and the ReplicaSet lets go of it and starts another.</>}
      />
      <div className="klab-sel">
        <div className="pg-card"><span className="label">Service payments</span><code>selector: app=payments</code><p>{inService.length} pods match</p></div>
        <div className={"pg-card" + (s.rs ? "" : " klab-gone")}><span className="label">ReplicaSet {s.rs ? `payments-${HASH}` : "deleted"}</span><code>app=payments, pod-template-hash={HASH}</code><p>{s.rs ? `${owned.length} of ${WANT} pods owned` : "nothing keeps a count"}{s.rs && !s.deployment ? ", and it has no owner" : ""}</p></div>
      </div>
      <div className="pg-card">
        <span className="label">Pods: press a label to change it</span>
        <ul className="klab-pods">{s.pods.map((p) => <PodCard key={p.name} p={p} s={s} act={(key) => dispatch({ type: "label", pod: p.name, key })} />)}</ul>
        {s.pods.length === 0 && <p className="pg-empty">No pods left.</p>}
      </div>
      <div className="pg-actions">
        <PgButton disabled={!h} onClick={() => h && dispatch({ type: "delete", pod: h.name })}>Delete the hung pod</PgButton>
        <PgButton disabled={!s.deployment} onClick={() => dispatch({ type: "deleteDeployment", orphan: false })}>Delete the Deployment</PgButton>
        <PgButton disabled={!s.deployment} onClick={() => dispatch({ type: "deleteDeployment", orphan: true })}>Delete it with --cascade=orphan</PgButton>
      </div>
      <PgLog entries={s.log} empty="Nothing changed yet. Find the hung pod and press its app label." reduced={reduced} />
      <div className="pg-result" aria-live="polite">
        <span className="label">Your cluster now</span>
        <p>After <b>{s.edits}</b> label {s.edits === 1 ? "change" : "changes"}, {s.pods.length} pods run, {inService.length} get traffic and {owned.length} have an owner. {inService.length ? <>Of the next 100 payments, about <b>{share}</b> hang.</> : <>No pod serves payments, so all <b>100</b> of the next 100 fail.</>}</p>
        <p className="pg-takeaway">{take}</p>
      </div>
      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="klab-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "the Kubernetes docs on isolating pods from a ReplicaSet", href: "https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/#isolating-pods-from-a-replicaset" },
        { title: "Kubernetes in Action, chapter 14", href: "https://www.manning.com/preview/kubernetes-in-action-second-edition/chapter-14" },
      ]} />
      <style>{`
        .klab-sel { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
        .klab-sel code { font-size: .74rem; overflow-wrap: anywhere; }
        .klab-sel p { margin: 4px 0 0; }
        .klab-gone { opacity: .55; }
        .klab-pods { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 8px; }
        .klab-pod { border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 6px; margin: 0; }
        .klab-pod.hung { border-color: var(--pain); }
        .klab-name { display: flex; flex-wrap: wrap; gap: 2px 10px; font-family: var(--f-code); font-size: .76rem; }
        .klab-name span { color: var(--ink-2); }
        .klab-pod.hung .klab-name span { color: var(--pain); }
        .klab-chips, .klab-links { display: flex; flex-wrap: wrap; gap: 6px; }
        .klab-chip { font-family: var(--f-code); font-size: .7rem; padding: 6px 8px; border: 1px dashed var(--ink-2); background: transparent; color: var(--ink-2); cursor: pointer; border-radius: 0; }
        .klab-chip.on { border-style: solid; border-color: var(--accent); color: var(--ink); }
        .klab-links { font-family: var(--f-code); font-size: .7rem; gap: 4px 14px; }
        .klab-links .yes { color: var(--good); }
        .klab-links .no { color: var(--ink-2); }
        .klab-goals { list-style: none; padding-left: 0 !important; }
        .klab-goals li.done { color: var(--good); }
        @media (max-width: 560px) { .klab-sel { grid-template-columns: 1fr; } }
      `}</style>
    </PgFrame>
  );
}
