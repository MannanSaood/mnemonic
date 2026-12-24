"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { BATCH, connected, init, ip, looks, step, type Fate, type Owner, type State, type Where } from "./model";

type Guess = "all" | "none" | "some";
const FATE: Record<Fate, string> = { kept: "kept", new: "replaced", lost: "lost", broken: "cut off", empty: "empty" };

function PodPicture({ s }: { s: State }) {
  const ok = connected(s);
  return (
    <div className="kpod-pod" role="group" aria-label={`Pod payments-${s.pod}, address ${ip(s.apiNet)}`}>
      <p className="kpod-title"><b>pod payments-{s.pod}</b><span>IP {ip(s.apiNet)}</span></p>
      <div className="kpod-two">
        <div className="kpod-box"><b>api</b><small>restarts {s.apiRestarts}</small><small>/var/log/audit: {s.own} events</small></div>
        <div className={"kpod-box" + (ok ? "" : " cut")}><b>shipper</b><small>restarts {s.shipperRestarts}</small><small>{ok ? "answers on 127.0.0.1:9600" : `alone in the old network, ${ip(s.shipperNet)}`}</small></div>
      </div>
      <div className="kpod-box vol"><b>/audit</b><small>emptyDir volume, mounted in both: {s.volume} events</small></div>
      <div className={"kpod-box net" + (s.owner === "api" ? " none" : "")}>
        <b>{s.owner === "sandbox" ? "sandbox (pause)" : "no sandbox"}</b>
        <small>{s.owner === "sandbox" ? "holds the network and IPC namespaces" : "the api container holds the network and IPC namespaces"}</small>
      </div>
    </div>
  );
}

export default function PodsAndSandboxPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  return (
    <PgFrame title="What survives a crash" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary onClick={() => dispatch({ type: "crash", who: "api" })}>Crash the API</PgButton>}>
      <PgPredict<Guess>
        question="The API container runs out of memory and Kubernetes restarts it. What does the new API container find?"
        options={[
          { value: "all", label: "Everything as it was" },
          { value: "none", label: "Nothing: a new IP and empty disks" },
          { value: "some", label: "Same IP and shared volume, but its own files gone" },
        ]}
        value={guess} onChange={setGuess} revealed={s.crashed} answer="some"
        explain={<>The IP belongs to the sandbox and the volume belongs to the pod. Neither restarted. Only what belonged to the container went with it.</>}
      />

      <div className="pg-grid">
        <PodPicture s={s} />
        <div className="kpod-controls">
          <div className="pg-card">
            <span className="label">The API writes audit events to</span>
            <PgChoice<Where> label="Where the API writes" value={s.where} onChange={(to) => dispatch({ type: "where", to })}
              options={[{ value: "own", label: "/var/log/audit (its own)" }, { value: "volume", label: "/audit (shared volume)" }]} />
            <div className="pg-actions">
              <PgButton onClick={() => dispatch({ type: "record" })}>Record {BATCH} events</PgButton>
              <PgButton onClick={() => dispatch({ type: "ship" })}>Shipper: upload</PgButton>
            </div>
          </div>
          <div className="pg-card">
            <span className="label">Break it</span>
            <div className="pg-actions">
              <PgButton onClick={() => dispatch({ type: "crash", who: "shipper" })}>Crash the shipper</PgButton>
              <PgButton disabled={s.owner === "api"} onClick={() => dispatch({ type: "sandbox" })}>Kill the sandbox</PgButton>
              <PgButton onClick={() => dispatch({ type: "delete" })}>Delete the pod</PgButton>
            </div>
          </div>
          <div className="pg-card">
            <span className="label">What if there were no sandbox?</span>
            <PgChoice<Owner> label="Who holds the namespaces" value={s.owner} onChange={(to) => dispatch({ type: "owner", to })}
              options={[{ value: "sandbox", label: "Sandbox holds them" }, { value: "api", label: "API holds them" }]} />
            <PgChoice<"off" | "on"> label="Process namespace" value={s.sharePid ? "on" : "off"} onChange={(v) => dispatch({ type: "pid", on: v === "on" })}
              options={[{ value: "off", label: "Separate processes" }, { value: "on", label: "shareProcessNamespace" }]} />
          </div>
        </div>
      </div>

      {s.rows.length > 0 && (
        <div className="pg-card" aria-live="polite">
          <span className="label">What the last failure did</span>
          <ul className="kpod-rows">
            {s.rows.map((r) => (
              <li key={r.name}>
                <b>{r.name}</b><span className={"kpod-fate " + r.fate}>{FATE[r.fate]}</span>
                <small>belongs to: {r.belongs}. {r.note}</small>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="pg-card">
        <span className="label">The same command in each container</span>
        <div className="kpod-scroll" tabIndex={0} role="region" aria-label="Commands in each container">
          <table className="kpod-table">
            <thead><tr><th>Command</th><th>In api</th><th>In shipper</th><th>Shared</th></tr></thead>
            <tbody>{looks(s).map((l) => <tr key={l.cmd}><td>{l.cmd}</td><td>{l.api}</td><td>{l.shipper}</td><td className={l.shared ? "yes" : "no"}>{l.shared ? "yes" : "no"}</td></tr>)}</tbody>
          </table>
        </div>
      </div>

      <PgLog entries={s.log} empty="Predict first, then record some events and crash the API." reduced={reduced} />

      {s.recorded + s.apiRestarts + s.pod > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your pod, in your numbers</span>
          <p>
            You recorded <b>{s.recorded}</b> events: {s.shipped} shipped, <b>{s.lost}</b> lost, {s.own + s.volume} still on disk.
            {" "}This pod&apos;s API restarted {s.apiRestarts} {s.apiRestarts === 1 ? "time" : "times"}, and its address is {ip(s.apiNet)}{s.ipMoves > 0 ? `, after ${s.ipMoves} ${s.ipMoves === 1 ? "crash" : "crashes"} that moved it` : ""}.
          </p>
          <p className="pg-takeaway">
            {s.owner === "api"
              ? "With no sandbox, the pod's address and its localhost last only as long as one container. That is the problem the sandbox solves."
              : "The sandbox outlives the containers, so the IP and localhost stay when one restarts. Files are shared only through a volume, and only a volume outlives the container that wrote them."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "iximiuz: Containers vs. Pods", href: "https://iximiuz.com/en/posts/containers-vs-pods" },
        { title: "the Kubernetes docs on pods", href: "https://kubernetes.io/docs/concepts/workloads/pods/" },
      ]} />
      <style>{`
        .kpod-pod { border: 1px dashed var(--accent); background: var(--bg); padding: 10px 12px; display: grid; gap: 8px; align-content: start; min-width: 0; }
        .kpod-title { margin: 0; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px 8px; font-family: var(--f-code); font-size: .8rem; }
        .kpod-two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .kpod-box { border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 2px; min-width: 0; align-content: start; }
        .kpod-box b { font-family: var(--f-code); font-size: .8rem; }
        .kpod-box small { font-size: .78rem; color: var(--ink-2); overflow-wrap: anywhere; }
        .kpod-box.cut { border-color: var(--pain); background: var(--pain-bg); }
        .kpod-box.vol { border-left: 3px solid var(--good); }
        .kpod-box.net { border-left: 3px solid var(--accent); }
        .kpod-box.none { border-style: dashed; border-color: var(--pain); }
        .kpod-controls { display: grid; gap: 8px; align-content: start; min-width: 0; }
        .kpod-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
        .kpod-rows li { display: grid; grid-template-columns: minmax(0, 1.2fr) 5.5em minmax(0, 2fr); gap: 8px; align-items: baseline; }
        .kpod-rows small { color: var(--ink-2); }
        .kpod-fate { font-family: var(--f-code); font-size: .7rem; text-transform: uppercase; color: var(--ink-2); }
        .kpod-fate.kept { color: var(--good); }
        .kpod-fate.new, .kpod-fate.lost, .kpod-fate.broken { color: var(--pain); }
        .kpod-scroll { overflow-x: auto; }
        .kpod-table { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .72rem; }
        .kpod-table th, .kpod-table td { text-align: left; padding: 4px 6px; border-bottom: 1px solid var(--line); vertical-align: top; }
        .kpod-table .yes { color: var(--good); }
        .kpod-table .no { color: var(--ink-2); }
        @media (max-width: 700px) { .kpod-rows li { grid-template-columns: minmax(0, 1fr) auto; } .kpod-rows small { grid-column: 1 / -1; } }
      `}</style>
    </PgFrame>
  );
}
