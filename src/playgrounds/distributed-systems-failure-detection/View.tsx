"use client";
import { useMemo, useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  DOWN, PAUSE, PHI_MAX, PHI_MIN, T_MAX, T_MIN, WINDOW, curve, fastest, init, limit, score, step,
  type Alarm, type Beat, type Point,
} from "./model";

const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
const SPAN = 45_000;
const W = 340, X0 = 6;

function Timeline({ beats, fixed, adaptive }: { beats: Beat[]; fixed: Alarm[]; adaptive: Alarm[] }) {
  const end = beats[beats.length - 1].at + 500;
  const start = Math.max(0, end - SPAN);
  const x = (t: number) => X0 + (Math.max(start, t) - start) / SPAN * (W - 2 * X0);
  const lanes = [{ y: 78, name: "Fixed timeout says", alarms: fixed }, { y: 122, name: "Adaptive detector says", alarms: adaptive }];
  return (
    <svg className="dsfd-svg" viewBox={`0 0 ${W} 144`} role="img" aria-label={`The last ${SPAN / 1000} seconds of heartbeats, and when each detector called the node dead.`}>
      <text x={X0} y={12} className="dsfd-cap">Heartbeats that arrived</text>
      <line x1={X0} x2={W - X0} y1={40} y2={40} className="dsfd-axis" />
      {beats.map((b) => {
        const prev = beats[b.id - 1];
        if (b.at < start) return null;
        return (
          <g key={b.id}>
            {b.cause !== "run" && prev && <>
              <rect x={x(prev.at)} y={30} width={x(b.at) - x(prev.at)} height={20} className="dsfd-gap" />
              <text x={(x(prev.at) + x(b.at)) / 2} y={26} className="dsfd-mid">{b.cause === "pause" ? "frozen" : "dead"}</text>
            </>}
            <line x1={x(b.at)} x2={x(b.at)} y1={31} y2={49} className="dsfd-beat" />
          </g>
        );
      })}
      {lanes.map((l) => (
        <g key={l.name}>
          <text x={X0} y={l.y - 10} className="dsfd-cap">{l.name}</text>
          <rect x={X0} y={l.y - 5} width={W - 2 * X0} height={12} className="dsfd-up" />
          {l.alarms.filter((a) => a.to > start).map((a) => (
            <rect key={a.from} x={x(a.from)} y={l.y - 5} width={Math.max(1.5, x(a.to) - x(a.from))} height={12} className={a.cause === "crash" ? "dsfd-right" : "dsfd-wrong"} />
          ))}
        </g>
      ))}
    </svg>
  );
}

/** False alarms against detection time, for every threshold of both detectors. */
function Curves({ fixed, adaptive, f, a }: { fixed: Point[]; adaptive: Point[]; f: Point; a: Point }) {
  const top = Math.max(4, f.y, a.y) * 1.1;
  const px = (v: number) => 30 + (Math.min(T_MAX, v) - 1000) / (T_MAX - 1000) * 300;
  const py = (v: number) => 140 - Math.min(1, v / top) * 122;
  const line = (ps: Point[]) => [...ps].sort((p, q) => p.x - q.x).filter((p) => p.y <= top && p.x <= T_MAX).map((p) => `${px(p.x)},${py(p.y)}`).join(" ");
  return (
    <svg className="dsfd-svg" viewBox="0 0 340 170" role="img" aria-label={`False alarms against detection time. Fixed timeout: ${f.y} at ${sec(f.x)}. Adaptive: ${a.y} at ${sec(a.x)}.`}>
      <line x1={30} x2={334} y1={140} y2={140} className="dsfd-axis" />
      <line x1={30} x2={30} y1={14} y2={140} className="dsfd-axis" />
      {[1, 2, 3, 4, 5, 6].map((v) => <text key={v} x={px(v * 1000)} y={152} className="dsfd-mid">{v} s</text>)}
      <text x={26} y={143} className="dsfd-end">0</text>
      <text x={26} y={py(top / 1.1) + 3} className="dsfd-end">{Math.round(top / 1.1)}</text>
      <text x={182} y={166} className="dsfd-mid">average time to notice a crash</text>
      <text x={34} y={10} className="dsfd-cap">false alarms</text>
      <polyline points={line(fixed)} className="dsfd-cf" />
      <polyline points={line(adaptive)} className="dsfd-ca" />
      <circle cx={px(f.x)} cy={py(f.y)} r={5} className="dsfd-df" />
      <rect x={px(a.x) - 5} y={py(a.y) - 5} width={10} height={10} className="dsfd-da" />
    </svg>
  );
}

type Guess = "dead" | "wait" | "slow";

export default function FailureDetectionPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const f = useMemo(() => score(st.beats, { kind: "fixed", timeout: st.timeout }), [st.beats, st.timeout]);
  const a = useMemo(() => score(st.beats, { kind: "adaptive", phi: st.phi }), [st.beats, st.phi]);
  const fc = useMemo(() => curve(st.beats, "fixed"), [st.beats]);
  const ac = useMemo(() => curve(st.beats, "adaptive"), [st.beats]);
  const now = limit(st.beats, st.beats.length - 1, { kind: "adaptive", phi: st.phi });
  const lastSilence = [...st.beats].reverse().find((b) => b.cause !== "run");
  const verdict = (alarms: Alarm[]) => {
    const hit = lastSilence && alarms.find((x) => x.to === lastSilence.at);
    if (!hit) return "waited, and did nothing";
    return `declared it dead after ${sec(hit.after)}. ${hit.cause === "crash" ? "Right." : "Wrong. That is a failover nobody needed."}`;
  };
  const cheapest = fastest(fc, a.falseAlarms);
  const goals = [
    { got: st.seen.pause && st.timeout > PAUSE + 900 && f.falseAlarms === 0, text: "Freeze the node, then find a fixed timeout with no false alarm. Read what a real crash costs now." },
    { got: st.seen.load && a.falseAlarms < f.falseAlarms, text: "Load the node until the fixed timeout raises more false alarms than the adaptive one." },
    { got: st.seen.pause && a.falseAlarms > 0, text: "Catch the adaptive detector being wrong too." },
  ];

  return (
    <PgFrame title="Is the database dead?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="The primary database sends a heartbeat every second. The monitor fails over after 2 s of silence. The database freezes for 4 s, then carries on. What does the monitor do?"
        options={[{ value: "slow", label: "Sees that it is only slow" }, { value: "wait", label: "Waits, then hears it again" }, { value: "dead", label: "Declares it dead" }]}
        value={guess} onChange={setGuess} revealed={st.seen.pause} answer="dead"
        explain={<>With the starting timeout of 2 s, the monitor has the same evidence as after a crash: no heartbeat. The heartbeat that would have shown the difference had not arrived yet.</>}
      />

      <div className="pg-req">
        <span className="label">Do something to the node</span>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "pause" })}>Freeze it for {PAUSE / 1000} s</PgButton>
          <PgButton onClick={() => dispatch({ type: "crash" })}>Crash it</PgButton>
          <PgButton onClick={() => dispatch({ type: "run", load: "heavy" })}>Run it under load</PgButton>
          <PgButton onClick={() => dispatch({ type: "run", load: "light" })}>Run it normally</PgButton>
        </div>
        <Timeline beats={st.beats} fixed={f.alarms} adaptive={a.alarms} />
        <p className="dsfd-small muted">Each tick is a heartbeat. Orange means a detector called a live node dead. Green means it was right. A crashed node restarts after {DOWN / 1000} s. Under load, heartbeats fall behind until they come about every 2.4 s.</p>
        {lastSilence && (
          <p className="dsfd-small" aria-live="polite">Last silence: the node was {lastSilence.cause === "pause" ? "frozen" : "dead"}. The fixed timeout {verdict(f.alarms)} The adaptive detector {verdict(a.alarms)}</p>
        )}
      </div>

      <div className="pg-sides">
        <section className="pg-side" aria-label="Fixed timeout">
          <header><h4>● Fixed timeout</h4></header>
          <label className="dsfd-slider"><span className="pg-place">Give up after {sec(st.timeout)}</span>
            <input type="range" min={T_MIN} max={T_MAX} step={100} value={st.timeout} onChange={(e) => dispatch({ type: "timeout", ms: Number(e.target.value) })} /></label>
          <p className={"dsfd-small" + (f.falseAlarms ? " dsfd-pain" : "")}>{n(f.falseAlarms, "false alarm")} · notices a crash in {sec(f.detect)}</p>
        </section>
        <section className="pg-side" aria-label="Adaptive detector">
          <header><h4>■ Adaptive (phi)</h4></header>
          <label className="dsfd-slider"><span className="pg-place">Suspicion limit φ = {st.phi}</span>
            <input type="range" min={PHI_MIN} max={PHI_MAX} step={1} value={st.phi} onChange={(e) => dispatch({ type: "phi", value: Number(e.target.value) })} /></label>
          <p className={"dsfd-small" + (a.falseAlarms ? " dsfd-pain" : "")}>{n(a.falseAlarms, "false alarm")} · notices a crash in {sec(a.detect)} on average, {sec(now)} right now</p>
        </section>
      </div>

      <div className="pg-req">
        <span className="label">Every setting, on your heartbeats</span>
        <Curves fixed={fc} adaptive={ac} f={{ x: st.timeout, y: f.falseAlarms }} a={{ x: a.detect, y: a.falseAlarms }} />
        <p className="dsfd-small muted">Lower left is better. The circle and the grey line are the fixed timeout. The square and the teal line are the adaptive detector, which learns from the last {WINDOW} gaps. Moving a slider moves you along a line. It never takes you off it.</p>
      </div>

      <div className="pg-req">
        <span className="label">Try to: {goals.filter((g) => g.got).length} of {goals.length}</span>
        <ul className="dsfd-list">{goals.map((g) => <li key={g.text} className={g.got ? "got" : ""}><span aria-hidden="true">{g.got ? "■" : "□"}</span> {g.text}</li>)}</ul>
      </div>

      {(st.seen.pause || st.seen.load || st.seen.crash) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your settings bought</span>
          <p>A fixed {sec(st.timeout)} timeout caused {n(f.falseAlarms, "needless failover")} and would leave you without a database for {sec(st.timeout)} before anyone notices a crash. The adaptive detector caused {a.falseAlarms} and needs {sec(a.detect)} on average.{f.falseAlarms > a.falseAlarms && Number.isFinite(cheapest) && ` To get down to ${a.falseAlarms} with a fixed timeout, you would have to wait about ${sec(cheapest)}.`}</p>
          <p className="pg-takeaway">Silence does not say why. A timeout only chooses which mistake you make, noticing late or failing over for nothing. An adaptive detector gives a better trade when the rhythm changes gradually. It cannot see a sudden freeze coming.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the Akka documentation's phi-accrual charts", href: "https://doc.akka.io/libraries/akka-core/current/typed/failure-detector.html" },
        { title: "Arpit Bhayani, Phi Accrual Failure Detection", href: "https://dev.to/arpit_bhayani/phi-accrual-failure-detection-1aj1" },
      ]} />
      <style>{`
        .dsfd-small { font-size: .88rem; margin: 0; }
        .dsfd-pain { color: var(--pain); }
        .dsfd-slider { display: grid; gap: 4px; }
        .dsfd-slider input { width: 100%; accent-color: var(--accent); }
        .dsfd-svg { width: 100%; max-width: 640px; height: auto; display: block; border: 1px solid var(--line); background: var(--surface); }
        .dsfd-cap { font-family: var(--f-code); font-size: 8px; letter-spacing: .05em; text-transform: uppercase; fill: var(--ink-2); }
        .dsfd-mid { font-family: var(--f-code); font-size: 8px; text-anchor: middle; fill: var(--ink-2); }
        .dsfd-end { font-family: var(--f-code); font-size: 8px; text-anchor: end; fill: var(--ink-2); }
        .dsfd-axis { stroke: var(--line); }
        .dsfd-beat { stroke: var(--accent); stroke-width: 1.5; }
        .dsfd-gap { fill: var(--pain-bg); }
        .dsfd-up { fill: none; stroke: var(--line); }
        .dsfd-wrong { fill: var(--pain); }
        .dsfd-right { fill: var(--good); }
        .dsfd-cf { fill: none; stroke: var(--ink-2); stroke-width: 1.3; }
        .dsfd-ca { fill: none; stroke: var(--accent); stroke-width: 1.8; }
        .dsfd-df { fill: var(--ink-2); }
        .dsfd-da { fill: var(--accent); }
        .dsfd-list { list-style: none; padding-left: 0 !important; }
        .dsfd-list li.got { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
