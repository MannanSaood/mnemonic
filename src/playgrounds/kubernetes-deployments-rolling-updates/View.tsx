"use client";
import { useEffect, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { LIVES, init, limits, rejected, step, type Health, type Run, type Settings, type State } from "./model";

type Guess = "down" | "partial" | "stall";
const W = 600, X0 = 30, TOP = 14, CH = 130;

function Chart({ run, s, cursor, undoAt }: { run: Run; s: Settings; cursor: number; undoAt: number | null }) {
  const n = run.frames.length;
  const px = (W - X0 - 6) / n;
  const max = Math.max(run.peak, s.replicas + run.surge);
  const y = (v: number) => TOP + CH - (v / max) * CH;
  const floor = s.replicas - run.unavailable, roof = s.replicas + run.surge;
  const demand = Math.max(1, run.total / n);
  return (
    <svg viewBox={`0 0 ${W} ${TOP + CH + 52}`} className="kroll-svg" role="img"
      aria-label={`Pods over ${n} seconds. Lowest available ${run.minAvailable}, most pods ${run.peak}.`}>
      {run.frames.slice(0, cursor + 1).map((f) => {
        const x = X0 + f.t * px;
        const bar = (from: number, h: number, cls: string) => h > 0 && <rect x={x} y={y(from + h)} width={px + 0.3} height={y(from) - y(from + h)} className={cls} />;
        return (
          <g key={f.t}>
            {bar(0, f.v1, "v1")}
            {bar(f.v1, f.v2, s.health === "lying" ? "bad" : "v2")}
            {bar(f.v1 + f.v2, f.v1Waiting + f.v2Waiting, "wait")}
            {f.failed > 0 && <rect x={x} y={TOP + CH + 32 - Math.min(1, f.failed / demand) * 22} width={px + 0.3} height={Math.min(1, f.failed / demand) * 22} className="bad" />}
          </g>
        );
      })}
      <line x1={X0} x2={W - 6} y1={y(floor)} y2={y(floor)} className="floor" />
      <line x1={X0} x2={W - 6} y1={y(roof)} y2={y(roof)} className="roof" />
      <text x={X0 - 4} y={y(floor) + 3} textAnchor="end">{floor}</text>
      {roof !== floor && <text x={X0 - 4} y={y(roof) + 3} textAnchor="end">{roof}</text>}
      {undoAt !== null && cursor >= undoAt && <><line x1={X0 + undoAt * px} x2={X0 + undoAt * px} y1={TOP} y2={TOP + CH + 32} className="undo" /><text x={X0 + undoAt * px + 3} y={TOP - 4}>undo</text></>}
      <line x1={X0} x2={W - 6} y1={TOP + CH + 32} y2={TOP + CH + 32} className="base" />
      <text x={X0} y={TOP + CH + 46}>0 s</text>
      <text x={X0 + 40} y={TOP + CH + 46}>below: share of requests failing</text>
      <text x={W - 6} y={TOP + CH + 46} textAnchor="end">{n - 1} s</text>
      <line x1={X0 + cursor * px} x2={X0 + cursor * px} y1={TOP} y2={TOP + CH + 32} className="cursor" />
    </svg>
  );
}

function Squares({ label, ok, waiting, cls }: { label: string; ok: number; waiting: number; cls: string }) {
  return (
    <div className="kroll-rs">
      <span>{label}</span>
      <div role="img" aria-label={`${label}: ${ok} available, ${waiting} not available`}>
        {Array.from({ length: ok }, (_, i) => <i key={`a${i}`} className={cls} />)}
        {Array.from({ length: waiting }, (_, i) => <i key={`w${i}`} className="wait" />)}
        {ok + waiting === 0 && <small>scaled to 0</small>}
      </div>
    </div>
  );
}

function Slider({ label, value, shown, min, max, by = 1, onChange }: { label: string; value: number; shown: string; min: number; max: number; by?: number; onChange: (v: number) => void }) {
  return (
    <label className="kroll-slider">
      <span>{label} <b>{shown}</b></span>
      <input type="range" min={min} max={max} step={by} value={value} aria-valuetext={shown} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Result({ st }: { st: State }) {
  const r = st.run!, s = st.settings;
  const failed = r.overload + r.broken;
  const pct = r.total ? Math.round((failed / r.total) * 100) : 0;
  const floor = s.replicas - r.unavailable;
  let take: string;
  if (st.undoAt !== null) take = "An undo is a rolling update in the other direction. It obeys the same two limits, so it takes time too.";
  else if (s.health === "lying") take = "Readiness said yes while every request failed, so Kubernetes counted the new pods and removed every one that worked. The limits protect a number of ready pods. They cannot check what ready means.";
  else if (s.health === "stuck" && floor === 0) take = "Readiness was honest, but maxUnavailable let the controller remove every old pod at once. There was nothing left to stall on.";
  else if (s.health === "stuck") take = `The new pods never became available, so the controller had no spare pod to remove and stopped with ${floor} old ones serving. After progressDeadlineSeconds, 600 by default, it reports the stall. Rolling back is up to you.`;
  else if (s.health === "dies") take = r.frames.every((f) => f.v2 === 0) ? `No new pod stayed ready for ${s.minReady} s, so none was ever counted. minReadySeconds turned a crash after start into a stall.` : `The new pods work for ${LIVES} s and then crash. That was long enough to be counted, so old pods were removed for them. Raise minReadySeconds above ${LIVES}.`;
  else take = r.overload > 0 ? "maxUnavailable gave capacity away while the load still needed it. Use surge instead, or roll out when traffic is lower." : `Surge paid for this rollout with up to ${r.peak - s.replicas} extra pods. More surge is faster and needs more room in the cluster.`;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your rollout, in your numbers</span>
      <p>
        With {s.replicas} replicas, up to {r.surge} extra and {r.unavailable} missing, the {st.undoAt !== null ? "rollback" : "rollout"} {r.doneAt === null ? <b>never finished</b> : <>finished at <b>{r.doneAt} s</b></>}.
        {" "}At worst {r.minServing} pods were really serving, and <b>{failed}</b> of {r.total} requests failed ({pct}%){failed > 0 ? `: ${r.overload} for lack of capacity, ${r.broken} answered by a broken pod` : ""}.
      </p>
      <p className="pg-takeaway">{take}</p>
    </div>
  );
}

export default function RollingUpdatePlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const [at, setAt] = useState(Infinity);
  const s = st.settings, r = st.run;
  const end = r ? r.frames.length - 1 : 0;
  const cursor = Math.min(at, end);
  const set = (patch: Partial<Settings>) => { setAt(Infinity); dispatch({ type: "set", patch }); };
  const go = (type: "run" | "undo") => { const from = type === "undo" ? end : 0; dispatch({ type }); setAt(reduced ? Infinity : from); };
  const playing = r !== null && at < end;
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!playing || paused) return;
    const h = window.setTimeout(() => setAt((c) => c + Math.max(1, Math.round(end / 60))), 45);
    return () => window.clearTimeout(h);
  }, [playing, paused, at, end]);
  const f = r?.frames[cursor];
  const lim = limits(s);
  const goals: [string, boolean][] = [
    ["Ship a version that never becomes ready without failing a request", st.found.stall],
    ["Take the whole service down while Kubernetes sees enough available pods", st.found.outage],
    ["At 100% load, finish a good rollout in under 60 s with no failures", st.found.fast],
    [`Stop a version that dies ${LIVES} s after it is ready`, st.found.caught],
  ];

  return (
    <PgFrame title="Roll out a bad version" onReset={() => { setGuess(null); setAt(Infinity); setPaused(false); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary disabled={rejected(s)} onClick={() => { setPaused(false); go("run"); }}>{r ? "Replay the rollout" : "Roll out v2"}</PgButton>}>
      <PgPredict<Guess>
        question="Ten pods run v1. You roll out a v2 that can never become ready, with the default limits of 25%. What do users see?"
        options={[
          { value: "down", label: "An outage: v2 replaces v1 and fails" },
          { value: "partial", label: "Some errors, from the broken pods" },
          { value: "stall", label: "No errors: the rollout stops early" },
        ]}
        value={guess} onChange={setGuess} revealed={r !== null && !playing} answer="stall"
        explain={<>Pods that are not ready get no traffic, and the controller removes an old pod only when enough others are available. It stops with 8 of 10 old pods, which can carry this load. Now choose the version that is broken but says it is ready.</>}
      />

      <div className="pg-card">
        <span className="label">What is wrong with v2?</span>
        <PgChoice<Health> label="How version 2 behaves" value={s.health} onChange={(health) => set({ health })}
          options={[
            { value: "good", label: "Nothing" },
            { value: "stuck", label: "Broken, readiness fails" },
            { value: "lying", label: "Broken, readiness says OK" },
            { value: "dies", label: `Crashes ${LIVES} s after ready` },
          ]} />
      </div>

      <div className="kroll-sliders">
        <Slider label="maxSurge" value={s.surge} shown={`${s.surge}% → ${lim.surge} extra`} min={0} max={100} by={5} onChange={(surge) => set({ surge })} />
        <Slider label="maxUnavailable" value={s.unavailable} shown={`${s.unavailable}% → ${lim.unavailable} missing`} min={0} max={100} by={5} onChange={(unavailable) => set({ unavailable })} />
        <Slider label="minReadySeconds" value={s.minReady} shown={`${s.minReady} s`} min={0} max={30} onChange={(minReady) => set({ minReady })} />
        <Slider label="Replicas" value={s.replicas} shown={`${s.replicas}`} min={3} max={20} onChange={(replicas) => set({ replicas })} />
        <Slider label="Pod start time" value={s.start} shown={`${s.start} s`} min={5} max={40} onChange={(start) => set({ start })} />
        <Slider label="Load, of full capacity" value={s.load} shown={`${s.load}%`} min={50} max={100} by={5} onChange={(load) => set({ load })} />
      </div>
      {rejected(s) && <p className="kroll-warn" role="status">Kubernetes rejects this Deployment. With both limits at 0 it could neither add a pod nor remove one.</p>}

      {r && f && (
        <>
          <div className="pg-card">
            <span className="label">Pods over time</span>
            <Chart run={r} s={s} cursor={cursor} undoAt={st.undoAt} />
            <p className="kroll-legend"><i className="v1" />v1 available <i className={s.health === "lying" ? "bad" : "v2"} />v2 available <i className="wait" />not available</p>
            <div className="kroll-scrub">
              {playing && <PgButton onClick={() => setPaused(!paused)}>{paused ? "Play" : "Pause"}</PgButton>}
              <label className="kroll-slider"><span>Time <b>{cursor} s</b></span>
                <input type="range" min={0} max={end} value={cursor} onChange={(e) => { setPaused(true); setAt(Number(e.target.value)); }} />
              </label>
            </div>
            <Squares label="ReplicaSet v1" ok={f.v1} waiting={f.v1Waiting} cls="v1" />
            <Squares label="ReplicaSet v2" ok={f.v2} waiting={f.v2Waiting} cls={s.health === "lying" ? "bad" : "v2"} />
            {!playing && st.undoAt === null && s.health !== "good" && (
              <div className="pg-actions"><PgButton onClick={() => { setPaused(false); go("undo"); }}>kubectl rollout undo</PgButton></div>
            )}
          </div>
          {!playing && (
            <>
              <dl className="pg-stats">
                <div className={r.doneAt === null ? "bad" : ""}><dt>Rollout</dt><dd>{r.doneAt === null ? "stalled" : `${r.doneAt} s`}</dd></div>
                <div><dt>Lowest available</dt><dd>{r.minAvailable}</dd></div>
                <div className={r.minServing < r.minAvailable ? "bad" : ""}><dt>Lowest really serving</dt><dd>{r.minServing}</dd></div>
                <div><dt>Most pods at once</dt><dd>{r.peak}</dd></div>
              </dl>
              <Result st={st} />
            </>
          )}
        </>
      )}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="kroll-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "Toolkit's K8s rollout simulator", href: "https://toolkit-v2.pages.dev/tools/simulators/k8s-rollout" },
        { title: "the Kubernetes docs on Deployments", href: "https://kubernetes.io/docs/concepts/workloads/controllers/deployment/" },
      ]} />
      <style>{`
        .kroll-sliders { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 14px; }
        .kroll-slider { display: grid; gap: 2px; width: 100%; min-width: 0; }
        .kroll-slider span { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0 8px; font-family: var(--f-code); font-size: .7rem; }
        .kroll-slider input { width: 100%; accent-color: var(--accent); }
        .kroll-warn { margin: 0; color: var(--pain); }
        .kroll-svg { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
        .kroll-svg text { font-family: var(--f-code); font-size: 10px; fill: var(--ink-2); }
        .kroll-svg .v1 { fill: var(--accent); }
        .kroll-svg .v2 { fill: var(--good); }
        .kroll-svg .bad { fill: var(--pain); }
        .kroll-svg .wait { fill: var(--hl); }
        .kroll-svg line { stroke: var(--line); }
        .kroll-svg .floor, .kroll-svg .roof { stroke: var(--ink); stroke-dasharray: 4 3; }
        .kroll-svg .undo { stroke: var(--ink-2); stroke-dasharray: 2 2; }
        .kroll-svg .cursor { stroke: var(--ink); }
        .kroll-legend { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); }
        .kroll-legend i, .kroll-rs i { display: inline-block; width: 12px; height: 12px; border: 1px solid var(--line); }
        .kroll-legend i.v1, .kroll-rs i.v1 { background: var(--accent); }
        .kroll-legend i.v2, .kroll-rs i.v2 { background: var(--good); }
        .kroll-legend i.bad, .kroll-rs i.bad { background: var(--pain); }
        .kroll-legend i.wait, .kroll-rs i.wait { background: var(--hl); border-style: dashed; border-color: var(--ink-2); }
        .kroll-scrub { display: flex; gap: 10px; align-items: end; }
        .kroll-rs { display: grid; grid-template-columns: 8.5em minmax(0, 1fr); gap: 8px; align-items: center; font-family: var(--f-code); font-size: .72rem; }
        .kroll-rs > div { display: flex; flex-wrap: wrap; gap: 3px; min-height: 14px; }
        .kroll-goals { list-style: none; padding-left: 0 !important; }
        .kroll-goals li.done { color: var(--good); }
        @media (max-width: 700px) { .kroll-sliders { grid-template-columns: 1fr; } }
      `}</style>
    </PgFrame>
  );
}
