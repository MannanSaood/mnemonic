"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { NODES, init, step, totals, type State, type Strategy } from "./model";

type Guess = "yes" | "idle" | "no";
const cores = (m: number) => `${+(m / 1000).toFixed(2)}`;
const gib = (m: number) => `${+(m / 1024).toFixed(1)}`;

function NodeCard({ st, i, onGuess }: { st: State; i: number; onGuess: () => void }) {
  const n = NODES[i], v = st.views[i], verdict = st.last?.verdicts[i];
  const won = st.last !== null && st.last.node === i, out = verdict !== undefined && verdict.score === null;
  const free = n.cpu - v.reqCpu;
  return (
    <button className={"ksch-node" + (won ? " won" : out ? " out" : "") + (st.last?.guess === i ? " guess" : "")} onClick={onGuess}
      aria-label={`${n.name}${n.taint ? `, tainted ${n.taint}` : ""}. ${cores(free)} of ${cores(n.cpu)} CPUs not requested, ${cores(v.useCpu)} used. Guess that the pod lands here.`}>
      <span className="ksch-name"><b>{n.name}</b><small>{n.cpu / 1000} CPU · {n.mem / 1024} GiB{n.taint ? ` · taint ${n.taint}` : ""}</small></span>
      <span className="ksch-bar" aria-hidden="true">
        {v.pods.map((p, k) => <i key={k} className={p.name === "report" ? "new" : ""} style={{ width: `${(p.cpu / n.cpu) * 100}%` }} />)}
      </span>
      <small>requested {cores(v.reqCpu)} · <b>{cores(free)} left</b></small>
      <span className="ksch-bar use" aria-hidden="true"><i style={{ width: `${(v.useCpu / n.cpu) * 100}%` }} /></span>
      <small>used {cores(v.useCpu)} CPU · memory requested {gib(v.reqMem)}</small>
      {verdict && (
        <span className="ksch-verdict">
          {verdict.score === null ? <>Filtered: {verdict.reasons.join(", ")}</> : <>{won ? "Chosen, " : ""}score {verdict.score}<small> = room {verdict.room} + balance {verdict.balance}</small></>}
        </span>
      )}
    </button>
  );
}

function Slider({ label, shown, value, min, max, by, onChange }: { label: string; shown: string; value: number; min: number; max: number; by: number; onChange: (v: number) => void }) {
  return (
    <label className="ksch-slider">
      <span>{label} <b>{shown}</b></span>
      <input type="range" min={min} max={max} step={by} value={value} aria-valuetext={shown} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Result({ st }: { st: State }) {
  const l = st.last;
  if (!l) return null;
  const b = l.before, use = Math.round((b.use / b.cap) * 100), req = Math.round((b.req / b.cap) * 100);
  const guessed = l.guess === l.node;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">{guessed ? "You called it" : "Not where you expected"} · {st.right} of {st.calls} right</span>
      {l.node === null ? (
        <>
          <p className="ksch-event">{l.message}</p>
          <p>
            The nodes this pod may use were <b>{use}%</b> busy and <b>{req}%</b> requested. You asked for {cores(l.pod.cpu)} CPUs.
            {" "}{b.free >= l.pod.cpu ? <>They had {cores(b.free)} CPUs left in total, but the largest gap on one node was <b>{cores(b.largest)}</b>.</> : <>They had {cores(b.free)} CPUs left in total.</>}
          </p>
          <p className="pg-takeaway">Idle CPU does not count, and gaps on different nodes do not add up. Lower the requests that nobody uses, pack the nodes, or add one.</p>
        </>
      ) : (
        <>
          <p>
            {l.verdicts.filter((v) => v.score !== null).length} of {NODES.length} nodes passed the filter, and <b>{NODES[l.node].name}</b> had the best score. The nodes this pod may use were {use}% busy and {req}% requested.
          </p>
          <p className="pg-takeaway">{NODES[l.node].taint ? "The toleration only let the pod in. It went there because the empty node scored best." : "The scheduler compared requests on each node. How busy they were made no difference."}</p>
        </>
      )}
    </div>
  );
}

export default function SchedulerPlacementPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const t = totals(st.views, false);
  const goals: [string, boolean][] = [
    ["Get a pod refused while the nodes are less than half busy", st.found.idleRefusal],
    ["Get a pod refused although the CPUs left in total would cover it", st.found.sumEnough],
    ["Fit a 2 CPU pod by lowering the fleet's requests", st.found.rightsize],
    ["Fit it at 3× requests by packing the nodes", st.found.pack],
    ["Send a pod to the tainted node", st.found.taint],
  ];

  return (
    <PgFrame title="Be the scheduler" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question={`Three nodes run at 25% CPU. A new pod asks for 2 CPUs, half of one node. Does it start?`}
        options={[
          { value: "yes", label: "Yes, there is plenty of idle CPU" },
          { value: "idle", label: "Yes, on the least busy node" },
          { value: "no", label: "No, it stays Pending" },
        ]}
        value={guess} onChange={setGuess} revealed={st.calls > 0} answer="no"
        explain={<>The running pods requested 75% of the CPU and use a third of that. Each node has only 1 CPU that nobody requested, so no node can promise 2.</>}
      />

      <div className="ksch-controls">
        <div className="pg-card">
          <span className="label">The new pod</span>
          <Slider label="CPU request" shown={`${cores(st.ask.cpu)}`} value={st.ask.cpu} min={250} max={5000} by={250} onChange={(cpu) => dispatch({ type: "ask", patch: { cpu } })} />
          <Slider label="Memory request" shown={`${gib(st.ask.mem)} GiB`} value={st.ask.mem} min={1024} max={20480} by={1024} onChange={(mem) => dispatch({ type: "ask", patch: { mem } })} />
          <label className="ksch-check"><input type="checkbox" checked={st.ask.tolerates} onChange={(e) => dispatch({ type: "ask", patch: { tolerates: e.target.checked } })} /> tolerates the gpu taint</label>
        </div>
        <div className="pg-card">
          <span className="label">The running fleet, 9 pods</span>
          <Slider label="Requests, compared with real use" shown={`${st.settings.pad}×`} value={st.settings.pad} min={1} max={3} by={0.25} onChange={(pad) => dispatch({ type: "settings", patch: { pad } })} />
          <PgChoice<Strategy> label="Scoring strategy" value={st.settings.strategy} onChange={(strategy) => dispatch({ type: "settings", patch: { strategy } })}
            options={[{ value: "spread", label: "Prefer empty nodes" }, { value: "pack", label: "Prefer full nodes" }]} />
          <p className="pg-note">Changing these redeploys the fleet. Running pods never move by themselves.</p>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Click where the pod will land</span>
        <div className="ksch-nodes">{NODES.map((n, i) => <NodeCard key={n.name} st={st} i={i} onGuess={() => dispatch({ type: "launch", guess: i })} />)}</div>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "launch", guess: null })}>Nowhere, it stays Pending</PgButton>
          <PgButton onClick={() => dispatch({ type: "clear" })}>Remove the new pods</PgButton>
        </div>
      </div>

      <dl className="pg-stats">
        <div><dt>CPU used, a to c</dt><dd>{Math.round((t.use / t.cap) * 100)}%</dd></div>
        <div className={t.req / t.cap > 0.7 ? "bad" : ""}><dt>CPU requested</dt><dd>{Math.round((t.req / t.cap) * 100)}%</dd></div>
        <div><dt>Left in total</dt><dd>{cores(t.free)}</dd></div>
        <div><dt>Largest gap</dt><dd>{cores(t.largest)}</dd></div>
      </dl>
      <Result st={st} />

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="ksch-goals">{goals.map(([x, ok]) => <li key={x} className={ok ? "done" : ""}>{ok ? "✓" : "○"} {x}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "the kube-scheduler-simulator", href: "https://github.com/kubernetes-sigs/kube-scheduler-simulator" },
        { title: "Learnkube on the scheduler", href: "https://learnkube.com/kubernetes-scheduler-explained" },
      ]} />
      <style>{`
        .ksch-controls { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
        .ksch-slider { display: grid; gap: 2px; min-width: 0; }
        .ksch-slider span { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0 8px; font-family: var(--f-code); font-size: .7rem; }
        .ksch-slider input { width: 100%; accent-color: var(--accent); }
        .ksch-check { font-size: .92rem; }
        .ksch-check input { accent-color: var(--accent); }
        .ksch-nodes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
        .ksch-node { display: grid; gap: 4px; align-content: start; text-align: left; padding: 8px 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; min-width: 0; }
        .ksch-node:hover { border-color: var(--accent); }
        .ksch-node:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
        .ksch-node small { font-size: .76rem; color: var(--ink-2); }
        .ksch-node.out { border-style: dashed; }
        .ksch-node.won { border-color: var(--good); background: var(--good-bg); }
        .ksch-node.guess .ksch-name b::after { content: " · your guess"; font-weight: 400; font-size: .74rem; }
        .ksch-name { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0 8px; }
        .ksch-name b { font-family: var(--f-code); font-size: .8rem; }
        .ksch-bar { display: flex; height: 16px; border: 1px solid var(--line); background: var(--bg); }
        .ksch-bar i { display: block; background: var(--accent); border-right: 1px solid var(--surface); box-sizing: border-box; transition: width .25s var(--ease); }
        .ksch-bar i.new { background: var(--good); }
        .ksch-bar.use { height: 7px; }
        .ksch-bar.use i { background: var(--ink-2); }
        .ksch-verdict { font-family: var(--f-code); font-size: .74rem; border-top: 1px solid var(--line); padding-top: 4px; }
        .ksch-node.out .ksch-verdict { color: var(--pain); }
        .ksch-event { font-family: var(--f-code); font-size: .78rem !important; color: var(--pain); overflow-wrap: anywhere; }
        .ksch-goals { list-style: none; padding-left: 0 !important; }
        .ksch-goals li.done { color: var(--good); }
        @media (max-width: 560px) { .ksch-controls, .ksch-nodes { grid-template-columns: 1fr; } }
        @media (prefers-reduced-motion: reduce) { .ksch-bar i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
