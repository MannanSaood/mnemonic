"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { LOG_GB, canDecide, init, nodeStatus, step, verdict, type Phase, type Pod, type State, type Verdict } from "./model";

type Guess = "disk" | "empty" | "none";
const PHASE: Record<Phase, string> = {
  running: "running", starting: "starting", copying: "copying the log", queued: "waits for a lower broker", unreachable: "unreachable",
  terminating: "Terminating", attaching: "waits for the disk", deleted: "deleted",
};
const mins = (n: number) => `${n} ${n === 1 ? "minute" : "minutes"}`;

function PodCard({ p, stable, i, onDelete, twin }: { p: Pod; stable: boolean; i: number; onDelete: (i: number) => void; twin?: boolean }) {
  const tone = twin ? "bad" : p.phase === "running" ? "ok" : p.phase === "copying" || p.phase === "starting" ? "warm" : "bad";
  return (
    <li className={`ksts-pod ${tone}`}>
      <p className="ksts-name"><b>{p.name}</b><span>node {p.node}</span></p>
      <p className="ksts-phase">{twin ? "still running, cut off" : PHASE[p.phase]}</p>
      <div className="ksts-disk" aria-hidden="true"><i style={{ width: `${(p.gb / LOG_GB) * 100}%` }} /></div>
      <small>{stable ? `data-${p.name}` : "emptyDir"}: {p.gb} GB</small>
      {!twin && <PgButton disabled={p.phase !== "running"} onClick={() => onDelete(i)} title={`Delete ${p.name}`}>Delete pod</PgButton>}
    </li>
  );
}

function takeaway(v: Verdict, s: State): string {
  switch (v) {
    case "double": return `Two brokers called broker-1 ran for ${mins(s.totals.double)}, both with a claim to the same disk. You said that the old one was gone, and Kubernetes believed you. That statement is the step to be sure about.`;
    case "waiting": return s.incident!.age < 6 ? "Nothing has been replaced yet. Unreachable is a guess about the network, and Kubernetes gives it five minutes to turn out wrong."
      : "broker-1 is missing, and that is the design. Kubernetes cannot tell a dead node from a cut cable, so it keeps the name taken until the node, or a person, settles the question.";
    case "lucky": return "broker-1 is back, and it was luck. You freed its name without knowing whether the old one still ran. Try the same on the next silent node.";
    case "sure": return "broker-1 is back with its own disk, and only once. You made sure that the old one had stopped, and then you gave its name free.";
    case "working": return "The name is free, and the new broker-1 is on its way. Let some time pass.";
    default: return s.found.sameDisk ? `The StatefulSet gave the name and the ${LOG_GB} GB back. The Deployment gave a new name and an empty disk, and copied ${s.totals.copied} GB so far.` : "Delete a pod in either cluster to see what a replacement keeps.";
  }
}

export default function StatefulSetPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const v = verdict(s), inc = s.incident;
  const del = (i: number) => dispatch({ type: "delete", i });
  const goals: [string, boolean][] = [
    ["Delete a broker and get it back with its log", s.found.sameDisk],
    ["Leave a silent node alone for 10 minutes", s.found.waited],
    ["Bring broker-1 back safely while its node stays down", s.found.safe],
    ["Cause two copies of broker-1", s.found.double],
    ["Keep broker-2 from starting because broker-1 is stuck", s.found.blocked],
  ];
  return (
    <PgFrame title="The silent node" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary disabled={!!inc || s.set[1].phase !== "running" || s.dep[1].phase !== "running"} onClick={() => dispatch({ type: "lose", truth: Math.random() < 0.5 ? "cut" : "off" })}>Silence broker-1&apos;s node</PgButton>}>
      <PgPredict<Guess>
        question="The node that runs broker-1 stops answering. Ten minutes later, what has the StatefulSet done?"
        options={[
          { value: "disk", label: "Started broker-1 elsewhere, with its disk" },
          { value: "empty", label: "Started broker-1 elsewhere, with an empty disk" },
          { value: "none", label: "Started nothing" },
        ]}
        value={guess} onChange={setGuess} revealed={s.found.waited} answer="none"
        explain={<>The old broker-1 may still be running on that node. A StatefulSet allows one pod per name, so it waits for proof that the old one is gone. The Deployment has no names to protect and replaced its pod after about six minutes.</>}
      />
      <div className="pg-actions ksts-time">
        <span className="label">Minute {s.now}</span>
        <PgButton onClick={() => dispatch({ type: "wait", minutes: 1 })}>Wait 1 minute</PgButton>
        <PgButton onClick={() => dispatch({ type: "wait", minutes: 10 })}>Wait 10 minutes</PgButton>
      </div>
      <div className="ksts-lanes">
        <section className="pg-card" aria-label="StatefulSet with one claim per pod">
          <span className="label">StatefulSet, a claim per pod</span>
          <ul className="ksts-pods">
            {s.set.map((p, i) => <PodCard key={i} p={p} stable i={i} onDelete={del} />)}
            {s.ghost && <PodCard p={{ ...s.set[1], node: s.set[1].node === 4 ? 2 : 4, phase: "running" }} stable i={1} onDelete={del} twin />}
          </ul>
        </section>
        <section className="pg-card" aria-label="Deployment with emptyDir volumes">
          <span className="label">Deployment, emptyDir</span>
          <ul className="ksts-pods">
            {s.dep.map((p, i) => <PodCard key={i} p={p} stable={false} i={i} onDelete={del} />)}
            {s.depOld && <PodCard p={s.depOld} stable={false} i={1} onDelete={del} />}
          </ul>
        </section>
      </div>
      <p className="pg-note">Both clusters get the same trouble at the same time.</p>
      {inc && (
        <div className="pg-card">
          <span className="label">The silent node, down for {mins(inc.age)}</span>
          <p className="ksts-seen">Kubernetes sees: <b>{nodeStatus(s)}</b><br />What really happened: <b>{inc.known ? (inc.truth === "cut" ? "network cut, machine running" : "no power, nothing runs") : "unknown"}</b></p>
          <div className="pg-actions">
            <PgButton disabled={inc.known} onClick={() => dispatch({ type: "look" })}>Look at the machine</PgButton>
            <PgButton disabled={inc.known && inc.truth === "off"} onClick={() => dispatch({ type: "powerOff" })}>Switch it off</PgButton>
            <PgButton onClick={() => dispatch({ type: "back" })}>Bring the node back</PgButton>
          </div>
          <div className="pg-actions">
            <PgButton disabled={!canDecide(s)} onClick={() => dispatch({ type: "free", how: "force" })}>Force delete broker-1</PgButton>
            <PgButton disabled={!canDecide(s)} onClick={() => dispatch({ type: "free", how: "taint" })}>Taint node out-of-service</PgButton>
          </div>
        </div>
      )}
      <PgLog entries={s.log} empty="Predict first. Then silence the node, or delete a pod." reduced={reduced} />
      <div className="pg-result" aria-live="polite">
        <span className="label">Your cluster, in your numbers</span>
        <p>broker-1 was missing for <b>{mins(s.totals.missing)}</b> and ran twice for <b>{mins(s.totals.double)}</b>. The StatefulSet copied <b>0 GB</b>, the Deployment <b>{s.totals.copied} GB</b>.</p>
        <p className="pg-takeaway">{takeaway(v, s)}</p>
      </div>
      <div className="pg-req"><span className="label">Challenges</span>
        <ul className="ksts-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul></div>
      <PgSources links={[
        { title: "Kubernetes StatefulSet in Action", href: "https://www.redhat.com/en/blog/kubernetes-statefulset-in-action" },
        { title: "the Kubernetes tutorial StatefulSet Basics", href: "https://kubernetes.io/docs/tutorials/stateful-application/basic-stateful-set/" },
      ]} />
      <style>{`
        .ksts-time { align-items: center; }
        .ksts-lanes { display: grid; gap: 12px; }
        .ksts-pods { list-style: none; margin: 0; padding: 0 !important; display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; }
        .ksts-pod { margin: 0; padding: 7px 9px; border: 1px solid var(--line); border-top: 3px solid var(--good); background: var(--surface); display: grid; gap: 4px; justify-items: start; align-content: start; min-width: 0; }
        .ksts-pod.warm { border-top-color: var(--accent); }
        .ksts-pod.bad { border-top-color: var(--pain); }
        .ksts-pod p { margin: 0; }
        .ksts-name { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; width: 100%; font-family: var(--f-code); font-size: .74rem; }
        .ksts-name span, .ksts-pod small { color: var(--ink-2); font-family: var(--f-code); font-size: .68rem; overflow-wrap: anywhere; }
        .ksts-phase { font-size: .84rem; }
        .ksts-pod.bad .ksts-phase { color: var(--pain); }
        .ksts-disk { width: 100%; height: 8px; border: 1px solid var(--line); background: var(--bg); }
        .ksts-disk i { display: block; height: 100%; background: var(--accent); transition: width .3s var(--ease); }
        .ksts-seen { margin: 0; font-size: .95rem; }
        .ksts-goals { list-style: none; padding-left: 0 !important; }
        .ksts-goals li.done { color: var(--good); }
        @media (prefers-reduced-motion: reduce) { .ksts-disk i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
