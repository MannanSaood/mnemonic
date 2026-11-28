"use client";
import { useState } from "react";
import { usePrefs } from "@/components/Prefs";
import type { Lang } from "@/lib/types";
import { PgButton, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import {
  ACTOR_INFO, CHALLENGES, EVICT_AFTER, MAX_REPLICAS, NODES, NOT_READY_AFTER, RS_NAME,
  init, live, podStatus, serving, step,
  type Actor, type Breakable, type Pick, type State,
} from "./model";

const HOW: Record<Lang, string> = {
  go: "Go: every built-in component is this code. client-go's SharedInformerFactory lists each kind once, keeps one watch per kind, caches the objects, and calls your AddFunc and UpdateFunc. The scheduler, the kubelet and every controller in kube-controller-manager are informers plus a work queue.",
  python: "Python: watch.Watch().stream(list_fn, resource_version=rv) yields ADDED, MODIFIED and DELETED events from one long HTTP response. Keep the last resourceVersion, reconnect when the stream ends, and list again when the server answers 410 Gone.",
  typescript: "TypeScript: makeInformer from @kubernetes/client-node lists, then watches, and emits add, update and delete. Restart it from its error event; a restart lists again, so nothing that changed in between is missed.",
  rust: "Rust: kube-rs's watcher(api, Config) is a Stream of events that lists first, re-lists after 410 Gone, and with .default_backoff() survives an API server that goes away. Controller builds a full reconcile loop on top of it.",
};

const SUB: Record<Actor, string> = {
  deployment: "Deployment → ReplicaSet",
  replicaset: "ReplicaSet → Pods",
  endpointslice: "ready Pods → Service",
  nodelifecycle: "heartbeats → taints",
  scheduler: "Pod → node",
  "kubelet-a": "node-a: containers, status",
  "kubelet-b": "node-b: containers, status",
  "kube-proxy": "Service → rules",
};

type Guess = "kubectl" | "scheduler" | "replicaset" | "kubelet";

function Comp({ st, who, onPick, title, sub, stopped }: { st: State; who: Pick; onPick: (p: Pick) => void; title: string; sub: string; stopped?: boolean }) {
  const last = st.last === who;
  return (
    <button className={"cpc-comp" + (stopped ? " stopped" : "") + (last ? " last" : "")} onClick={() => onPick(who)}
      aria-label={`${title}${stopped ? ", stopped" : ""}. Guess that it acts next.`}>
      <b>{title}</b>
      <span>{stopped ? "stopped" : sub}</span>
    </button>
  );
}

function Objects({ st }: { st: State }) {
  if (!st.applied) return <p className="muted">No objects yet. The cluster has nothing to do until someone writes a desired state.</p>;
  return (
    <ul className="cpc-objs">
      <li><code>deployment/web</code> spec {st.replicas} · status {st.statusReady}/{st.replicas} available</li>
      <li><code>replicaset/{RS_NAME}</code> {st.rs ? `replicas ${st.rs.replicas}` : "not created yet"}</li>
      <li><code>endpointslice/web</code> {st.endpoints.length ? st.endpoints.map((n) => n.replace(`${RS_NAME}-`, "pod-")).join(", ") : "empty"}</li>
      <li><code>kube-proxy rules</code> {st.rules.length} backend{st.rules.length === 1 ? "" : "s"} · {serving(st)} answering</li>
    </ul>
  );
}

function Result({ st }: { st: State }) {
  const f = st.found;
  if (!f.rollout && !f.pending && !f.cmScale && !f.evict && !f.quorum) return null;
  const calls = st.right + st.wrong;
  const parts: string[] = [];
  if (f.pending) parts.push("With the scheduler stopped, new pods existed but sat Pending with no node.");
  if (f.cmScale) parts.push(`With the controller-manager stopped, your scale changed the spec and nothing else.`);
  if (f.evict && st.evictedAt !== null) parts.push(`With node-b's kubelet dead, its pod left the Service after ${NOT_READY_AFTER} s and was replaced at ${st.evictedAt} s, while its containers kept running on node-b.`);
  if (f.quorum) parts.push(`Without etcd quorum, ${st.failed} write${st.failed === 1 ? "" : "s"} failed and the Service still answered from ${serving(st)} pods.`);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your cluster, in your numbers</span>
      <p>
        You saw {st.writes} writes in {st.steps} steps. Every write went to kube-apiserver and on to etcd, and the components called each other directly 0 times: each one learned of its work from a watch.
        {calls > 0 ? ` You named the next component right ${st.right} of ${calls} times.` : ""}
        {parts.length ? ` ${parts.join(" ")}` : ""}
      </p>
      <p className="pg-takeaway">Components only talk through the API server, each watching for the objects it owns and writing back its one change. Stop a part of the control plane and the chain stops at that link, but the pods, the kubelets and the kube-proxy rules keep serving: a control-plane outage freezes change, not traffic.</p>
    </div>
  );
}

export default function ControlPlanePlayground() {
  const { lang } = usePrefs();
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const pick = (who: Pick) => dispatch({ type: "guess", who });
  const toggle = (what: Breakable) => dispatch({ type: "toggle", what });
  const f = st.found;
  const cmDown = !st.up.cm;

  const BREAKS: { what: Breakable; on: boolean; off: string; back: string }[] = [
    { what: "scheduler", on: st.up.scheduler, off: "Stop the scheduler", back: "Start the scheduler" },
    { what: "cm", on: st.up.cm, off: "Stop the controller-manager", back: "Start the controller-manager" },
    { what: "kubelet-b", on: st.nodes[1].kubelet, off: "Kill node-b's kubelet", back: "Restart node-b's kubelet" },
    { what: "quorum", on: st.up.quorum, off: "Lose etcd quorum", back: "Restore etcd quorum" },
  ];

  return (
    <PgFrame title="One Deployment, eight components" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="You run kubectl apply on a Deployment with 3 replicas. Which component creates the three Pod objects?"
        options={[
          { value: "kubectl", label: "kubectl" },
          { value: "scheduler", label: "kube-scheduler" },
          { value: "replicaset", label: "the ReplicaSet controller" },
          { value: "kubelet", label: "the kubelet" },
        ]}
        value={guess} onChange={setGuess} revealed={st.pods.length > 0 || f.rollout} answer="replicaset"
        explain={<>kubectl wrote one Deployment and stopped. The deployment controller saw it and wrote a ReplicaSet; the ReplicaSet controller saw that and wrote the Pods, with no node. The scheduler only fills in a node name, and the kubelet only starts what is bound to its node.</>}
      />

      <div className="pg-card">
        <span className="label">Drive it · then click the component you think acts next</span>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "apply" })} disabled={st.applied}>kubectl apply</PgButton>
          <PgButton onClick={() => dispatch({ type: "step" })}>Show next step</PgButton>
          <PgButton onClick={() => dispatch({ type: "settle" })}>Run to the end</PgButton>
        </div>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "scale", delta: -1 })} disabled={!st.applied || st.replicas <= 0}>scale −1</PgButton>
          <PgButton onClick={() => dispatch({ type: "scale", delta: 1 })} disabled={!st.applied || st.replicas >= MAX_REPLICAS}>scale +1</PgButton>
          <PgButton onClick={() => dispatch({ type: "wait", seconds: 10 })}>wait 10 s</PgButton>
          <PgButton onClick={() => dispatch({ type: "wait", seconds: 60 })}>wait 60 s</PgButton>
          <PgButton onClick={() => dispatch({ type: "wait", seconds: 300 })}>wait 5 min</PgButton>
        </div>
        <p className="cpc-score" aria-live="polite">t = {st.t} s · your calls: {st.right} right, {st.wrong} wrong</p>
      </div>

      <div className={"cpc-map" + (reduced ? " still" : "")}>
        <section className="pg-card cpc-cp" aria-label="Control plane">
          <span className="label">Control plane</span>
          <div className="cpc-row">
            <Comp st={st} who="kube-apiserver" onPick={pick} title="kube-apiserver" sub="the only door to etcd" />
            <Comp st={st} who="etcd" onPick={pick} title="etcd" sub={st.up.quorum ? "3 members · quorum" : "1 of 3 up · no quorum"} stopped={!st.up.quorum} />
          </div>
          <Comp st={st} who="scheduler" onPick={pick} title="kube-scheduler" sub={SUB.scheduler} stopped={!st.up.scheduler} />
          <div className={"cpc-cm" + (cmDown ? " stopped" : "")}>
            <span className="cpc-cm-label">kube-controller-manager{cmDown ? " · stopped" : ""}</span>
            <div className="cpc-row">
              {(["deployment", "replicaset", "endpointslice", "nodelifecycle"] as Actor[]).map((a) => (
                <Comp key={a} st={st} who={a} onPick={pick} title={ACTOR_INFO[a].name.replace(" controller", "")} sub={SUB[a]} stopped={cmDown} />
              ))}
            </div>
          </div>
        </section>

        <div className="cpc-nodes">
          {NODES.map((n, i) => {
            const node = st.nodes[i];
            const silent = node.silentSince === null ? 0 : st.t - node.silentSince;
            const kub: Actor = i === 0 ? "kubelet-a" : "kubelet-b";
            return (
              <section key={n} className={"pg-card cpc-node" + (node.status === "Ready" ? "" : " bad")} aria-label={n}>
                <header>
                  <span className="label">{n}</span>
                  <span className={"cpc-ns" + (node.status === "Ready" ? "" : " bad")}>
                    {node.status}{node.taintedAt !== null ? " · tainted" : ""}{!node.kubelet ? ` · silent ${silent} s` : ""}
                  </span>
                </header>
                <Comp st={st} who={kub} onPick={pick} title="kubelet" sub="runs pods · reports" stopped={!node.kubelet} />
                <Comp st={st} who="kube-proxy" onPick={pick} title="kube-proxy" sub={`${st.rules.length} backends`} />
                <ul className="cpc-pods" aria-label={`Pods on ${n}`}>
                  {st.pods.filter((p) => p.node === i).map((p) => {
                    const status = podStatus(st, p);
                    return (
                      <li key={p.name} className={status.toLowerCase()}>
                        <b>{p.name.replace(`${RS_NAME}-`, "pod-")}</b>
                        <span>{status}{p.deleting && p.running ? " · still running" : ""}{!p.deleting && p.running && !st.rules.includes(p.name) ? " · no traffic" : ""}</span>
                      </li>
                    );
                  })}
                  {st.pods.every((p) => p.node !== i) && <li className="none">no pods</li>}
                </ul>
              </section>
            );
          })}
        </div>
        {st.pods.some((p) => p.node === null) && (
          <p className="cpc-unbound">No node yet: {st.pods.filter((p) => p.node === null).map((p) => p.name.replace(`${RS_NAME}-`, "pod-")).join(", ")} (Pending)</p>
        )}
        <button className="pg-btn cpc-nobody" onClick={() => pick("nobody")}>Nobody acts next</button>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Break it · the chain stops at the broken link</span>
          <div className="pg-actions">
            {BREAKS.map((b) => (
              <button key={b.what} className={"pg-btn" + (b.on ? "" : " cpc-broken")} aria-pressed={!b.on} onClick={() => toggle(b.what)}>
                {b.on ? b.off : b.back}
              </button>
            ))}
          </div>
          <p className="muted">A silent node turns Unknown after {NOT_READY_AFTER} s; its pods are evicted {EVICT_AFTER} s later. Time only moves when you wait.</p>
        </div>
        <div className="pg-card">
          <span className="label">What the API server stores</span>
          <Objects st={st} />
        </div>
      </div>

      <dl className="pg-stats">
        <div><dt>Writes via API</dt><dd>{st.writes}</dd></div>
        <div><dt>Direct calls</dt><dd>0</dd></div>
        <div className={st.failed ? "bad" : ""}><dt>Failed writes</dt><dd>{st.failed}</dd></div>
        <div><dt>Pods serving</dt><dd>{serving(st)}/{live(st).length}</dd></div>
      </dl>

      <PgLog entries={st.log} reduced={reduced} empty="Press kubectl apply, then click the component you think reacts first." />

      <Result st={st} />

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="cpc-goals">
          {CHALLENGES.map((c) => <li key={c.id} className={f[c.id] ? "done" : ""}>{f[c.id] ? "✓" : "○"} {c.text}</li>)}
        </ul>
      </div>

      <p className="cpc-lang"><span className="label">In your language</span> {HOW[lang]}</p>

      <PgSources links={[
        { title: "Jamie Hannaford's What happens when I type kubectl run", href: "https://github.com/jamiehannaford/what-happens-when-k8s" },
        { title: "Julia Evans on how the Kubernetes components cooperate", href: "https://jvns.ca/blog/2017/06/04/learning-about-kubernetes/" },
        { title: "the Kubernetes components diagram", href: "https://kubernetes.io/docs/concepts/overview/components/" },
      ]} />

      <style>{`
        .cpc-score { margin: 0; font-family: var(--f-code); font-size: .72rem; text-transform: uppercase; letter-spacing: .05em; color: var(--ink-2); }
        .cpc-map { display: grid; gap: 8px; }
        .cpc-cp { background: repeating-linear-gradient(0deg, var(--bg) 0 15px, var(--grid) 15px 16px); }
        .cpc-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 6px; }
        .cpc-comp { display: grid; gap: 1px; text-align: left; padding: 6px 8px; border: 1px solid var(--accent); background: var(--surface); color: var(--ink); min-width: 0; cursor: pointer; transition: background .25s var(--ease), box-shadow .25s var(--ease); }
        .cpc-comp b { font-family: var(--f-code); font-size: .7rem; text-transform: uppercase; letter-spacing: .04em; overflow-wrap: anywhere; }
        .cpc-comp span { font-size: .78rem; color: var(--ink-2); }
        .cpc-comp:hover { background: var(--hl); }
        .cpc-comp:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
        .cpc-comp.stopped { border-style: dashed; border-color: var(--pain); background: var(--pain-bg); }
        .cpc-comp.stopped span { color: var(--pain); }
        .cpc-comp.last { background: var(--accent); color: var(--accent-ink); }
        .cpc-comp.last span { color: var(--accent-ink); }
        .cpc-cm { border: 1px dashed var(--line); padding: 6px; display: grid; gap: 6px; }
        .cpc-cm.stopped { border-color: var(--pain); }
        .cpc-cm-label { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); }
        .cpc-cm.stopped .cpc-cm-label { color: var(--pain); }
        .cpc-nodes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
        .cpc-node { background: repeating-linear-gradient(0deg, var(--bg) 0 15px, var(--grid) 15px 16px); }
        .cpc-node.bad { border-color: var(--pain); border-style: dashed; }
        .cpc-node header { display: flex; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
        .cpc-ns { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; color: var(--good); }
        .cpc-ns.bad { color: var(--pain); }
        .cpc-pods { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
        .cpc-pods li { display: flex; justify-content: space-between; gap: 6px; flex-wrap: wrap; padding: 2px 6px; border: 1px solid var(--accent); background: var(--accent); color: var(--accent-ink); font-family: var(--f-code); font-size: .66rem; }
        .cpc-pods li span { text-transform: uppercase; font-size: .56rem; align-self: center; }
        .cpc-pods li.containercreating { background: var(--surface); color: var(--ink); border-style: dashed; }
        .cpc-pods li.unknown { background: var(--hl); color: var(--ink); border-color: var(--pain); }
        .cpc-pods li.terminating { background: var(--surface-2); color: var(--ink-2); border-color: var(--line); text-decoration: line-through; }
        .cpc-pods li.none { background: transparent; color: var(--ink-2); border-style: dashed; border-color: var(--line); }
        .cpc-unbound { margin: 0; font-size: .85rem; color: var(--pain); }
        .cpc-nobody { justify-self: start; }
        .cpc-broken { border-color: var(--pain); color: var(--pain); background: var(--pain-bg); }
        .cpc-objs { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .84rem; }
        .cpc-objs code { font-size: .7rem; margin-right: 4px; }
        .cpc-goals { list-style: none; padding-left: 0 !important; }
        .cpc-goals li.done { color: var(--good); }
        .cpc-lang { margin: 0; font-size: .92rem; }
        .cpc-map.still .cpc-comp { transition: none; }
        @media (max-width: 420px) { .cpc-nodes { grid-template-columns: 1fr; } }
        @media (prefers-reduced-motion: reduce) { .cpc-comp { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
