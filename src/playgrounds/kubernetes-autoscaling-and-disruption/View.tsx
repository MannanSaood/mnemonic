"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BASE, END, MAX, POD_RPS, SPIKE_AT, SPIKE_END, ceiling, init, step, type Budget, type Run, type Settings } from "./model";

type Guess = "none" | "some" | "all";
type Guess2 = "slow" | "never" | "force";
const W = 580, X0 = 34, TOP = 8, CH = 120;

function Chart({ run }: { run: Run }) {
  const top = Math.max(...run.frames.map((f) => Math.max(f.load, Math.min(f.ready * POD_RPS, f.load * 1.6)))) * 1.08;
  const x = (t: number) => X0 + (t / (END + 5)) * (W - X0 - 6);
  const y = (v: number) => TOP + CH - (Math.min(v, top) / top) * CH;
  const w = x(5) - x(0) + 0.4;
  const line = run.frames.map((f) => `${x(f.t)},${y(f.load)} ${x(f.t + 5)},${y(f.load)}`).join(" ");
  const PH = 46, py = TOP + CH + 22, mp = Math.max(...run.frames.map((f) => f.pods));
  return (
    <svg viewBox={`0 0 ${W} ${py + PH + 16}`} className="kscale-svg" role="img" aria-label={`Load and capacity over 15 minutes. ${run.lost} payments lost. Pods rose from ${run.before} to ${run.peak}.`}>
      {run.frames.map((f) => (
        <g key={f.t}>
          <rect x={x(f.t)} width={w} y={y(f.ready * POD_RPS)} height={TOP + CH - y(f.ready * POD_RPS)} className="cap" />
          {f.lost > 0 && <rect x={x(f.t)} width={w} y={y(f.load)} height={y(f.ready * POD_RPS) - y(f.load)} className="lost" />}
          <rect x={x(f.t)} width={w} y={py + PH - (f.pods / mp) * PH} height={(f.pods / mp) * PH} className="wait" />
          <rect x={x(f.t)} width={w} y={py + PH - (f.ready / mp) * PH} height={(f.ready / mp) * PH} className="pod" />
        </g>
      ))}
      <polyline points={line} className="load" />
      <text x={X0} y={TOP + CH + 12}>above: payments per second</text>
      <text x={X0 - 4} y={y(BASE) + 3} textAnchor="end">{BASE}</text>
      <text x={X0 - 4} y={py + 8} textAnchor="end">{mp}</text>
      <text x={X0} y={py + PH + 12}>0</text>
      <text x={x(SPIKE_AT) + 4} y={py + PH + 12}>spike</text>
      <text x={x(SPIKE_END)} y={py + PH + 12} textAnchor="middle">spike ends</text>
      <text x={W - 6} y={py + PH + 12} textAnchor="end">15 min</text>
    </svg>
  );
}

function Slider({ label, shown, value, min, max, by = 1, onChange }: { label: string; shown: string; value: number; min: number; max: number; by?: number; onChange: (v: number) => void }) {
  return (
    <label className="kscale-slider"><span>{label} <b>{shown}</b></span>
      <input type="range" min={min} max={max} step={by} value={value} aria-valuetext={shown} onChange={(e) => onChange(Number(e.target.value))} /></label>
  );
}

export default function AutoscalingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const [guess2, setGuess2] = useState<Guess2 | null>(null);
  const s = st.settings, r = st.run, o = st.outcome, top = ceiling(s);
  const set = (patch: Partial<Settings>) => dispatch({ type: "set", patch });
  const blind = !!r && r.peak === r.before && r.lost > 0;
  const goals: [string, boolean][] = [
    ["Take a spike of 4 times the load, or more, without losing a payment", st.found.smooth],
    ["Set a request that keeps the autoscaler still while payments fail", st.found.blind],
    ["Block a node drain for ever", st.found.blocked],
    ["Lose pods although a budget is set", st.found.ignored],
  ];
  return (
    <PgFrame title="Survive the spike and the drain" onReset={() => { setGuess(null); setGuess2(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary disabled={!!r} onClick={() => dispatch({ type: "run" })}>Send the campaign</PgButton>}>
      <PgPredict<Guess>
        question={`3 pods serve 100 payments per second and could serve 300. A campaign brings 400 at once. The autoscaler may run up to ${MAX} pods. How many payments fail?`}
        options={[
          { value: "none", label: "None, it adds pods in time" },
          { value: "some", label: "Some, until new pods are ready" },
          { value: "all", label: "Some, for as long as the spike lasts" },
        ]}
        value={guess} onChange={setGuess} revealed={!!r} answer="some"
        explain={<>The autoscaler must first measure the load, then decide, and then the new pods must start. With the settings you began with, that took 45 s and cost 4500 payments.</>}
      />
      <div className="kscale-sliders">
        <Slider label="CPU request" shown={`${s.request}m`} value={s.request} min={250} max={1500} by={50} onChange={(request) => set({ request })} />
        <Slider label="Target, % of request" shown={`${s.target}%`} value={s.target} min={30} max={90} by={5} onChange={(target) => set({ target })} />
        <Slider label="minReplicas" shown={`${s.min}`} value={s.min} min={1} max={10} onChange={(min) => set({ min })} />
        <Slider label="Pod start time" shown={`${s.start} s`} value={s.start} min={5} max={120} by={5} onChange={(start) => set({ start })} />
        <Slider label="Size of the spike" shown={`${s.spike}×`} value={s.spike} min={2} max={8} onChange={(spike) => set({ spike })} />
      </div>
      <p className="pg-note">A pod working flat out uses one core, which is <b>{top}%</b> of this request. The target is {s.target}%{top <= s.target * 1.1 ? ", so the autoscaler can never see a reason to add a pod." : "."}</p>
      {r && (
        <>
          <div className="pg-card"><span className="label">Load, capacity and pods</span>
            <Chart run={r} />
            <p className="kscale-legend"><i className="load" />load <i className="cap" />capacity <i className="lost" />lost payments <i className="pod" />ready pods <i className="wait" />starting</p>
          </div>
          <div className="pg-result" aria-live="polite"><span className="label">Your spike, in your numbers</span>
            <p>You started with {r.before} pods, room for {r.before * POD_RPS} payments per second. The spike brought {BASE * s.spike}. {r.firstHelp === null ? "No pod was added." : <>The first new pod was ready after <b>{r.firstHelp} s</b>.</>} <b>{r.lost}</b> payments failed.</p>
            <p className="pg-takeaway">{blind ? "The process can use one core, and that is too small a share of the request to reach the target. The formula says all is well while payments fail. Set the request to what a pod really uses."
              : r.lost === 0 ? `The pods you already had carried the first ${r.firstHelp ?? 0} s. The autoscaler then made room, which is what it is good at.`
              : "The autoscaler follows load. It cannot help before the first new pod is ready, so that time belongs to the pods you already run. Raise minReplicas, lower the target, or start pods faster."}</p>
          </div>
        </>
      )}
      <PgPredict<Guess2>
        question={`It is night, and ${s.min} pods run on 3 nodes. The budget says minAvailable: ${s.min}. You drain node 1 for a kernel patch. How long does it take?`}
        options={[
          { value: "slow", label: "A few minutes, one pod at a time" },
          { value: "force", label: "Until a timeout, then the pods are forced off" },
          { value: "never", label: "It never finishes" },
        ]}
        value={guess2} onChange={setGuess2} revealed={!!o && o.event === "drain" && o.budget === "zero"} answer="never"
        explain={<>All {s.min} pods must stay, so no eviction is ever allowed. Kubernetes starts the replacement only after the old pod is gone, so waiting changes nothing.</>}
      />
      <div className="pg-card"><span className="label">Disruption budget</span>
        <PgChoice<Budget> label="Disruption budget" value={st.budget} onChange={(budget) => dispatch({ type: "budget", budget })}
          options={[{ value: "zero", label: `minAvailable: ${s.min}` }, { value: "one", label: "maxUnavailable: 1" }, { value: "none", label: "No budget" }]} />
        <div className="pg-actions kscale-gap">
          <PgButton onClick={() => dispatch({ type: "disrupt", event: "drain" })}>Drain node 1</PgButton>
          <PgButton onClick={() => dispatch({ type: "disrupt", event: "crash" })}>Crash node 1</PgButton>
        </div>
        <div aria-live="polite">
          {o && <>
            <ol className="kscale-steps">{o.lines.map((l, i) => <li key={i} className={l.ok ? "" : "bad"}>{l.text}</li>)}</ol>
            <p><b>{o.lowest}</b> of {o.pods} pods served at the lowest point. {o.event === "drain" ? (o.done ? <>The drain took about <b>{o.seconds} s</b>.</> : <>The drain <b>never ends</b>.</>) : null}</p>
            <p className="pg-takeaway">{o.event === "crash" ? "A budget is a rule for those who ask first. Only spare pods on other nodes help against a crash."
              : o.budget === "zero" ? "A budget of zero does not make the service safer. It stops the person who has to patch the node."
              : o.budget === "one" ? (o.lowest === 0 ? "With one pod, a budget of one means an outage while it moves. Run at least two." : "The budget turned one big gap into a series of small ones.")
              : "Without a budget, a drain takes every pod on the node at once."}</p>
          </>}
          {!o && <p className="pg-empty">Choose a budget, then drain or crash the node.</p>}
        </div>
      </div>
      <div className="pg-req"><span className="label">Challenges</span>
        <ul className="kscale-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul></div>
      <PgSources links={[
        { title: "hpademo, an autoscaler demo in the browser", href: "https://github.com/udhos/hpademo" },
        { title: "KWOK's autoscaling tutorial with fake pods", href: "https://kwok.sigs.k8s.io/docs/examples/scalability/scale-using-hpa/" },
      ]} />
      <style>{`
        .kscale-sliders { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 14px; }
        .kscale-slider { display: grid; gap: 2px; min-width: 0; }
        .kscale-slider span { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0 8px; font-family: var(--f-code); font-size: .7rem; }
        .kscale-slider input { width: 100%; accent-color: var(--accent); }
        .kscale-svg { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
        .kscale-svg text { font-family: var(--f-code); font-size: 10px; fill: var(--ink-2); }
        .kscale-svg .cap { fill: var(--accent); opacity: .3; }
        .kscale-svg .lost { fill: var(--pain); }
        .kscale-svg .pod { fill: var(--accent); }
        .kscale-svg .wait { fill: var(--hl); }
        .kscale-svg .load { fill: none; stroke: var(--ink); stroke-width: 1.5; }
        .kscale-legend { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); }
        .kscale-legend i { width: 12px; height: 12px; border: 1px solid var(--line); }
        .kscale-legend i.load { height: 2px; background: var(--ink); border: 0; }
        .kscale-legend i.cap { background: color-mix(in srgb, var(--accent) 30%, transparent); }
        .kscale-legend i.lost { background: var(--pain); }
        .kscale-legend i.pod { background: var(--accent); }
        .kscale-legend i.wait { background: var(--hl); }
        .kscale-gap { margin-top: 8px; }
        .kscale-steps { margin: 8px 0; padding-left: 1.4em; }
        .kscale-steps li.bad { color: var(--pain); }
        .kscale-goals { list-style: none; padding-left: 0 !important; }
        .kscale-goals li.done { color: var(--good); }
        @media (max-width: 700px) { .kscale-sliders { grid-template-columns: 1fr; } }
      `}</style>
    </PgFrame>
  );
}
