"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CAPACITY, MAX_AGE, MAX_PODS, TOTAL, VIP, busiest, connsOn, even, init, loads, newPods, overloaded, podIp, step, type Mode, type State } from "./model";

type Guess = "share" | "slow" | "none";

function Result({ st }: { st: State }) {
  if (!st.scaled || st.t === st.scaled.at) return null;
  const n = newPods(st), waited = st.t - st.scaled.at;
  if (n.count === 0) return null;
  const share = Math.round((n.load / TOTAL) * 100);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your scale-up, in your numbers</span>
      <p>
        You went from {st.scaled.from} to {st.scaled.to} pods. After {waited} s the {n.count} new one{n.count === 1 ? "" : "s"} get{n.count === 1 ? "s" : ""} <b>{share}%</b> of the traffic. The busiest pod handles <b>{Math.round(busiest(st))}</b> requests a second. An even share would be {Math.round(even(st))}.
      </p>
      <p className="pg-takeaway">
        {st.mode === "keep" ? "The node chose a pod when each connection started, and an open connection keeps its pod. More pods help only new connections."
          : st.mode === "age" ? "Closing old connections makes the node choose again. The choice is random, so the load gets better and is never exactly even."
          : "The client knows every pod and picks one per request, so a new pod gets its share at once. The Service address is not involved."}
      </p>
    </div>
  );
}

export default function ServicesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const [pick, setPick] = useState(0);
  const l = loads(st), top = Math.max(CAPACITY * 1.2, busiest(st));
  const c = st.table[Math.min(pick, st.table.length - 1)];
  const direct = st.mode === "client";
  const goals: [string, boolean][] = [
    [`Scale up, wait ${MAX_AGE} s, and leave the new pods with nothing to do`, st.found.newIdle],
    ["Keep a pod busy after it stops being ready", st.found.unready],
    ["Get traffic to new pods by closing old connections", st.found.aged],
    ["Bring every pod under its limit right after scaling up", st.found.perRequest],
  ];

  return (
    <PgFrame title="Double the replicas" onReset={() => { setGuess(null); setPick(0); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="Three pods are overloaded. Their clients keep connections open all day. You scale to six pods. What reaches the three new ones?"
        options={[
          { value: "share", label: "Half of the traffic, at once" },
          { value: "slow", label: "A share that grows over a minute" },
          { value: "none", label: "Nothing" },
        ]}
        value={guess} onChange={setGuess} revealed={st.found.newIdle} answer="none"
        explain={<>Each open connection was sent to a pod when it started, and the node remembers that. The new pods are ready and in the rules, but no new connection has come along. Now try the other two clients.</>}
      />

      <div className="pg-card">
        <span className="label">How checkout connects to pricing</span>
        <PgChoice<Mode> label="How checkout connects" value={st.mode} onChange={(mode) => dispatch({ type: "mode", mode })}
          options={[
            { value: "keep", label: "Keeps its connections" },
            { value: "age", label: `Server closes them after ${MAX_AGE} s` },
            { value: "client", label: "Picks a pod per request" },
          ]} />
        <label className="ksvc-slider"><span>Open connections <b>{st.conns}</b></span>
          <input type="range" min={3} max={24} value={st.conns} disabled={direct} onChange={(e) => dispatch({ type: "conns", n: Number(e.target.value) })} />
        </label>
        <div className="pg-actions">
          <PgButton primary disabled={st.pods.length >= MAX_PODS} onClick={() => dispatch({ type: "scale", by: 3 })}>+3 pods</PgButton>
          <PgButton disabled={st.pods.length >= MAX_PODS} onClick={() => dispatch({ type: "scale", by: 1 })}>+1</PgButton>
          <PgButton disabled={st.pods.length <= 1} onClick={() => dispatch({ type: "scale", by: -1 })}>−1</PgButton>
          <PgButton onClick={() => dispatch({ type: "wait", seconds: 10 })}>Wait 10 s</PgButton>
          <PgButton onClick={() => dispatch({ type: "wait", seconds: 60 })}>Wait 60 s</PgButton>
        </div>
        <p className="ksvc-note" role="status">t = {st.t} s. {st.note}</p>
      </div>

      <ul className="ksvc-pods" aria-label="Pricing pods">
        {st.pods.map((p) => {
          const v = Math.round(l.get(p.id) ?? 0), n = connsOn(st, p.id);
          return (
            <li key={p.id} className={(v > CAPACITY ? "hot" : "") + (p.ready ? "" : " unready") + (!direct && c?.pod === p.id ? " picked" : "")}>
              <div className="ksvc-head"><b>{podIp(p.id)}</b><small>{p.ready ? (v === 0 ? "ready, idle" : v > CAPACITY ? "overloaded" : "ready") : "not ready"}</small></div>
              <div className="ksvc-bar" role="img" aria-label={`${v} requests per second, limit ${CAPACITY}`}>
                <i style={{ width: `${(v / top) * 100}%` }} /><em style={{ left: `${(CAPACITY / top) * 100}%` }} />
              </div>
              <small><b>{v}</b> requests/s{direct ? "" : ` · ${n} connection${n === 1 ? "" : "s"}`}</small>
              <div className="pg-actions">
                <button className="pg-btn" onClick={() => dispatch({ type: "ready", pod: p.id })} aria-label={`Make ${podIp(p.id)} ${p.ready ? "not ready" : "ready"}`}>{p.ready ? "Not ready" : "Ready"}</button>
                <button className="pg-btn" onClick={() => dispatch({ type: "delete", pod: p.id })} aria-label={`Delete ${podIp(p.id)}`}>Delete</button>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="pg-card">
        <span className="label">What the node does with one connection</span>
        {direct ? (
          <p className="ksvc-wire">DNS answers <code>pricing-pods</code> with {st.pods.filter((p) => p.ready).length} pod addresses. The client connects to them directly, and nothing is rewritten.</p>
        ) : c ? (
          <>
            <label className="ksvc-slider"><span>Connection <b>{c.id + 1} of {st.table.length}</b></span>
              <input type="range" min={0} max={st.table.length - 1} value={Math.min(pick, st.table.length - 1)} onChange={(e) => setPick(Number(e.target.value))} />
            </label>
            <p className="ksvc-wire">checkout sends to <code>{VIP}</code>, the node rewrites it to <code>{podIp(c.pod)}:50051</code>. Decided {st.t - c.opened} s ago, when the connection opened.</p>
          </>
        ) : <p className="ksvc-wire">No pod is ready, so no connection can be opened.</p>}
      </div>

      <dl className="pg-stats">
        <div><dt>Ready pods</dt><dd>{st.pods.filter((p) => p.ready).length}</dd></div>
        <div className={overloaded(st) ? "bad" : ""}><dt>Overloaded</dt><dd>{overloaded(st)}</dd></div>
        <div className={busiest(st) > CAPACITY ? "bad" : ""}><dt>Busiest pod</dt><dd>{Math.round(busiest(st))}/s</dd></div>
        <div><dt>Even share</dt><dd>{Math.round(even(st))}/s</dd></div>
      </dl>
      <Result st={st} />

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="ksvc-goals">{goals.map(([x, ok]) => <li key={x} className={ok ? "done" : ""}>{ok ? "✓" : "○"} {x}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "Learnkube on long-lived connections in Kubernetes", href: "https://learnkube.com/kubernetes-long-lived-connections" },
        { title: "gRPC load balancing on Kubernetes without tears", href: "https://kubernetes.io/blog/2018/11/07/grpc-load-balancing-on-kubernetes-without-tears/" },
      ]} />
      <style>{`
        .ksvc-slider { display: grid; gap: 2px; min-width: 0; }
        .ksvc-slider span { display: flex; justify-content: space-between; gap: 8px; font-family: var(--f-code); font-size: .7rem; }
        .ksvc-slider input { width: 100%; accent-color: var(--accent); }
        .ksvc-note { margin: 0; }
        .ksvc-pods { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
        .ksvc-pods li { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 5px; min-width: 0; }
        .ksvc-pods li.hot { border-color: var(--pain); background: var(--pain-bg); }
        .ksvc-pods li.unready { border-style: dashed; }
        .ksvc-pods li.picked { box-shadow: inset 3px 0 0 var(--accent); }
        .ksvc-pods small { font-size: .78rem; color: var(--ink-2); }
        .ksvc-pods li.hot .ksvc-head small { color: var(--pain); }
        .ksvc-head { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0 8px; }
        .ksvc-head b { font-family: var(--f-code); font-size: .8rem; }
        .ksvc-bar { position: relative; height: 14px; border: 1px solid var(--line); background: var(--surface); }
        .ksvc-bar i { display: block; height: 100%; background: var(--accent); transition: width .3s var(--ease); }
        .hot .ksvc-bar i { background: var(--pain); }
        .ksvc-bar em { position: absolute; top: -2px; bottom: -2px; width: 2px; background: var(--ink); }
        .ksvc-wire { margin: 0; overflow-wrap: anywhere; }
        .ksvc-wire code { font-size: .76rem; }
        .ksvc-goals { list-style: none; padding-left: 0 !important; }
        .ksvc-goals li.done { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .ksvc-bar i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
