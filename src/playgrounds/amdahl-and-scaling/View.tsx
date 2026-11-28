"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, APPEND_MS, BATCHES, COMPUTE_MS, FINISH_MS, GROW_PER_WORKER, HANDOFF_MS, LOCK_CEILING, MAX_WORKERS, PREDICT_N,
  SERIAL_OUTSIDE, START_MS, WORKER_STEPS, amdahl, baselineMs, best, init, pointsFor, revealed, seriesKey, step, waitShare,
  type Guess, type Job, type Mode, type SegKind, type Sim, type State,
} from "./model";

const CSS = `
.amd-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.amd-workers { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.amd-big { font-family: var(--f-code); font-size: 1.1rem; font-weight: 700; min-width: 4.5em; text-align: center; font-variant-numeric: tabular-nums; }
.amd-stage { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 12px; }
@media (max-width: 760px) { .amd-stage { grid-template-columns: 1fr; } }
.amd-panel { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.amd-panel svg { width: 100%; height: auto; display: block; }
.amd-panel text { font-family: var(--f-code); font-size: 10px; fill: var(--ink-2); }
.amd-panel text.strong { fill: var(--ink); font-weight: 700; }
.amd-grid line { stroke: var(--grid); stroke-width: 1; }
.amd-axis { stroke: var(--line); stroke-width: 1; }
.seg-compute { fill: var(--accent); }
.seg-lock { fill: var(--ink); }
.seg-wait { fill: var(--pain); opacity: .85; }
.seg-serial, .seg-merge { fill: var(--ink-2); }
.amd-ideal { stroke: var(--good); stroke-width: 1.5; stroke-dasharray: 4 3; }
.amd-fresh rect { animation: amd-in .3s var(--ease) both; transform-box: fill-box; transform-origin: left; }
@keyframes amd-in { from { transform: scaleX(0); } to { transform: none; } }
.amd-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 0; padding: 0; list-style: none; font-size: .8rem; color: var(--ink-2); }
.amd-legend li { display: inline-flex; align-items: center; gap: 5px; }
.amd-sw { width: 14px; height: 10px; display: inline-block; }
.amd-ln { width: 18px; height: 0; display: inline-block; border-top: 2px solid; }
.amd-ln.dash { border-top-style: dashed; }
.amd-ln.dot { border-top-style: dotted; border-top-width: 3px; }
.amd-curve { fill: none; stroke-width: 2.25; }
.amd-ref { fill: none; stroke-width: 1.25; stroke-dasharray: 5 4; }
.c-lock { stroke: var(--pain); }
.c-free { stroke: var(--ink-2); stroke-dasharray: 6 4; }
.c-local { stroke: var(--accent); }
.c-lockgrow { stroke: var(--pain); stroke-dasharray: 2 3; }
.c-localgrow { stroke: var(--good); }
.d-lock { fill: var(--pain); } .d-free { fill: var(--ink-2); } .d-local { fill: var(--accent); } .d-lockgrow { fill: var(--pain); } .d-localgrow { fill: var(--good); }
.amd-now { fill: none; stroke: var(--ink); stroke-width: 2; }
.amd-verdict { margin: 0; padding: 6px 8px; border: 1px solid var(--line); background: var(--surface); font-size: .95rem; }
.amd-verdict.bad { border-color: var(--pain); background: var(--pain-bg); }
.amd-verdict.good { border-color: var(--good); background: var(--good-bg); }
@media (prefers-reduced-motion: reduce) { .amd-fresh rect { animation: none; } }
`;

const MODES: { value: Mode; label: string; note: string }[] = [
  { value: "lock", label: "append under one lock", note: "The code as written: every batch appends to one shared buffer" },
  { value: "local", label: "own buffer, merge once", note: "Each worker formats into its own buffer; one merge at the end" },
];
const JOBS: { value: Job; label: string; note: string }[] = [
  { value: "fixed", label: `fixed: ${BATCHES} batches`, note: "Same report, more workers (Amdahl's question)" },
  { value: "grow", label: `grows: ${GROW_PER_WORKER} per worker`, note: "Bigger report for more workers (Gustafson's question)" },
];
const GUESSES: { value: Guess; label: string }[] = [
  { value: "near16", label: "Close to 16x" },
  { value: "about7", label: "About 7x" },
  { value: "under4", label: "About 4x or worse" },
];

const SERIES: { key: string; cls: string; label: string; line: "solid" | "dash" | "dot" }[] = [
  { key: seriesKey("lock", "fixed", true), cls: "lock", label: "one lock", line: "solid" },
  { key: seriesKey("lock", "fixed", false), cls: "free", label: "one lock, free handoff", line: "dash" },
  { key: seriesKey("local", "fixed", true), cls: "local", label: "own buffers", line: "solid" },
  { key: seriesKey("lock", "grow", true), cls: "lockgrow", label: "one lock, job grows", line: "dot" },
  { key: seriesKey("local", "grow", true), cls: "localgrow", label: "own buffers, job grows", line: "solid" },
];

const x1 = (v: number) => (v >= 10 ? v.toFixed(0) : v.toFixed(1));
const ms = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`);

/* ---------------- timeline: what every worker did ---------------- */

const SEG_NAME: Record<SegKind, string> = { serial: "serial step", compute: "pricing", wait: "waiting for the lock", lock: "holding the lock", merge: "merge" };

function Timeline({ sim, reduced }: { sim: Sim; reduced: boolean }) {
  const W = 600, left = 30, right = 8, top = 4;
  const laneH = sim.n <= 4 ? 18 : sim.n <= 8 ? 12 : sim.n <= 16 ? 8 : 5;
  const gap = sim.n <= 16 ? 2 : 1;
  const H = top + sim.n * (laneH + gap) + 30;
  const scale = (W - left - right) / sim.total;
  const ideal = sim.baseline / sim.n;
  const label = (w: number) => sim.n <= 16 || w % 4 === 0 || w === sim.n - 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`Timeline of ${sim.n} worker${sim.n === 1 ? "" : "s"}: the job took ${ms(sim.total)}; workers spent ${Math.round(waitShare(sim) * 100)}% of their time waiting for the lock`}>
      <g key={`${sim.n}-${sim.mode}-${sim.job}-${sim.handoff}`} className={reduced ? "" : "amd-fresh"}>
        {sim.segs.map((s, i) => (
          <rect key={i} className={`seg-${s.kind}`} x={left + s.t0 * scale} y={top + s.w * (laneH + gap)}
            width={Math.max(0.6, (s.t1 - s.t0) * scale)} height={laneH}>
            <title>{`worker ${s.w + 1}: ${SEG_NAME[s.kind]}, ${Math.round(s.t0)} to ${Math.round(s.t1)} ms`}</title>
          </rect>
        ))}
      </g>
      {Array.from({ length: sim.n }, (_, w) => label(w) && (
        <text key={w} x={left - 4} y={top + w * (laneH + gap) + laneH / 2 + 3} textAnchor="end">{w + 1}</text>
      ))}
      <line className="amd-axis" x1={left} x2={W - right} y1={H - 24} y2={H - 24} />
      {sim.n > 1 && ideal < sim.total * 0.97 && (
        <g>
          <line className="amd-ideal" x1={left + ideal * scale} x2={left + ideal * scale} y1={top} y2={H - 24} />
          <text x={left + ideal * scale + 3} y={H - 12} className="strong">perfect {sim.n}x</text>
        </g>
      )}
      <text x={left} y={H - 12}>0</text>
      <text x={W - right} y={H - 12} textAnchor="end" className="strong">{ms(sim.total)}</text>
    </svg>
  );
}

/* ---------------- chart: speed-up against workers ---------------- */

const CW = 320, CH = 220, PL = 26, PR = 8, PT = 8, PB = 24, YMAX = 24;
const cx = (n: number) => PL + ((n - 1) / (MAX_WORKERS - 1)) * (CW - PL - PR);
const cy = (s: number) => PT + (1 - Math.min(s, YMAX) / YMAX) * (CH - PT - PB);

function Chart({ st }: { st: State }) {
  const amdahlPath = Array.from({ length: MAX_WORKERS }, (_, i) => `${i ? "L" : "M"}${cx(i + 1).toFixed(1)} ${cy(amdahl(SERIAL_OUTSIDE, i + 1)).toFixed(1)}`).join(" ");
  const nowKey = seriesKey(st.mode, st.job, st.handoff);
  return (
    <svg viewBox={`0 0 ${CW} ${CH}`} role="img" aria-label={`Speed-up against workers. Current run: ${x1(st.last.speedup)}x on ${st.n} workers.`}>
      <g className="amd-grid">
        {[4, 8, 12, 16, 20, 24].map((v) => <line key={v} x1={PL} x2={CW - PR} y1={cy(v)} y2={cy(v)} />)}
      </g>
      {[0, 8, 16, 24].map((v) => <text key={v} x={PL - 4} y={cy(v) + 3} textAnchor="end">{v}x</text>)}
      {[1, 8, 16, 24, 32].map((n) => <text key={n} x={cx(n)} y={CH - 10} textAnchor="middle">{n}</text>)}
      <text x={CW - PR} y={CH - 1} textAnchor="end">workers</text>
      <line className="amd-axis" x1={PL} x2={CW - PR} y1={cy(0)} y2={cy(0)} />
      {/* perfect scaling */}
      <line className="amd-ideal" x1={cx(1)} y1={cy(1)} x2={cx(YMAX)} y2={cy(YMAX)} />
      <text x={cx(YMAX) - 4} y={cy(YMAX) + 12} textAnchor="end" className="strong">perfect</text>
      {/* what the team expected: Amdahl with only the code outside the loop counted as serial */}
      {st.job === "fixed" && (
        <g>
          <path d={amdahlPath} className="amd-ref" style={{ stroke: "var(--accent)" }} />
          <text x={cx(MAX_WORKERS)} y={cy(amdahl(SERIAL_OUTSIDE, MAX_WORKERS)) - 5} textAnchor="end">Amdahl, {(SERIAL_OUTSIDE * 100).toFixed(1)}% serial</text>
          <line className="amd-ref" style={{ stroke: "var(--pain)" }} x1={PL} x2={CW - PR} y1={cy(LOCK_CEILING)} y2={cy(LOCK_CEILING)} />
          <text x={cx(MAX_WORKERS)} y={cy(LOCK_CEILING) - 4} textAnchor="end">lock ceiling {LOCK_CEILING.toFixed(1)}x</text>
        </g>
      )}
      {SERIES.map((s) => {
        const pts = pointsFor(st, s.key);
        if (!pts.length) return null;
        const d = pts.map((p, i) => `${i ? "L" : "M"}${cx(p.n).toFixed(1)} ${cy(p.speedup).toFixed(1)}`).join(" ");
        return (
          <g key={s.key}>
            {pts.length > 1 && <path d={d} className={`amd-curve c-${s.cls}`} />}
            {pts.map((p) => <circle key={p.n} cx={cx(p.n)} cy={cy(p.speedup)} r={3} className={`d-${s.cls}`} />)}
          </g>
        );
      })}
      {pointsFor(st, nowKey).some((p) => p.n === st.n) && <circle cx={cx(st.n)} cy={cy(st.last.speedup)} r={6.5} className="amd-now" />}
    </svg>
  );
}

function Legend({ st }: { st: State }) {
  const shown = SERIES.filter((s) => pointsFor(st, s.key).length);
  return (
    <ul className="amd-legend">
      {shown.map((s) => (
        <li key={s.key}><span className={"amd-ln" + (s.line === "solid" ? "" : " " + s.line)} style={{ borderTopColor: `var(--${s.cls === "local" ? "accent" : s.cls === "localgrow" ? "good" : s.cls === "free" ? "ink-2" : "pain"})` }} />{s.label}</li>
      ))}
    </ul>
  );
}

/* ---------------- verdict and the reader's numbers ---------------- */

function verdict(st: State): { tone: "" | "bad" | "good"; text: string } {
  const sim = st.last;
  const share = waitShare(sim);
  if (sim.n === 1) return { tone: "", text: `One worker: ${ms(sim.total)} for ${sim.batches} batches. This is the time every speed-up is measured against. Add workers.` };
  const prev = pointsFor(st, seriesKey(st.mode, st.job, st.handoff)).filter((p) => p.n < sim.n).pop();
  if (prev && sim.speedup < prev.speedup - 0.05) {
    return { tone: "bad", text: `Slower than ${prev.n} workers (${x1(prev.speedup)}x). Workers spend ${Math.round(share * 100)}% of their time queued for the lock, and every one of them in the queue makes each handover slower.` };
  }
  if (sim.mode === "lock" && share > 0.25) {
    return { tone: "bad", text: `${x1(sim.speedup)}x on ${sim.n} workers. The lock is busy almost all the time, and workers spend ${Math.round(share * 100)}% of their time waiting for it. More workers only make the queue longer.` };
  }
  if (sim.speedup / sim.n > 0.7) {
    return { tone: "good", text: `${x1(sim.speedup)}x on ${sim.n} workers: ${Math.round((sim.speedup / sim.n) * 100)}% of perfect. The parallel part still dominates.` };
  }
  return { tone: "", text: `${x1(sim.speedup)}x on ${sim.n} workers, ${Math.round((sim.speedup / sim.n) * 100)}% of perfect. The grey serial steps take a bigger share of the shorter run.` };
}

function Result({ st }: { st: State }) {
  const lock = pointsFor(st, seriesKey("lock", "fixed", true));
  const lockBest = best(lock);
  const lockMax = lock.length ? lock[lock.length - 1] : null;
  const local = best(pointsFor(st, seriesKey("local", "fixed", true)));
  const lockGrow = best(pointsFor(st, seriesKey("lock", "grow", true)));
  const localGrow = best(pointsFor(st, seriesKey("local", "grow", true)));
  if (!lockBest || !lockMax || lockMax.n < 8 || (!local && !localGrow)) {
    return <p className="muted">Push the lock version to {PREDICT_N} workers or more, then switch the code to own buffers and compare.</p>;
  }
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        With one lock, your best was {x1(lockBest.speedup)}x on {lockBest.n} workers
        {lockMax.n > lockBest.n && lockMax.speedup < lockBest.speedup - 0.05 ? <>, and {lockMax.n} workers fell back to {x1(lockMax.speedup)}x</> : null}.
        {local && <> With each worker formatting into its own buffer: {x1(local.speedup)}x on {local.n} workers.</>}
        {localGrow && <> Growing the report with the workers: {x1(localGrow.speedup)}x on {localGrow.n}{lockGrow ? <>, but only {x1(lockGrow.speedup)}x with the lock still in the loop</> : null}.</>}
      </p>
      <p className="pg-takeaway">
        Speed-up stops at the part that runs one at a time, and code under a shared lock is part of it. Past that point an extra
        worker only joins the queue, and the queue can make each handover slower. Shrink the serial part first; then more cores,
        or more data per core, pay off.
      </p>
    </div>
  );
}

export default function AmdahlAndScaling() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const sim = st.last;
  const v = verdict(st);
  return (
    <PgFrame title="Add workers to a nightly report" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A billing report prices {BATCHES} batches of usage. Each batch takes {COMPUTE_MS} ms of pricing that can run in parallel,
        then {APPEND_MS} ms to format and append its lines to the report, under one lock. Start-up and the summary page take
        {" "}{START_MS + FINISH_MS} ms and run alone. <b>Add workers and watch the timeline: teal is pricing, black is holding the
        lock, orange is waiting for it.</b>
      </p>

      <PgPredict<Guess>
        question={`On one worker the report takes ${ms(baselineMs(BATCHES))}, and only ${(SERIAL_OUTSIDE * 100).toFixed(1)}% of that is outside the parallel loop. How much faster is it on ${PREDICT_N} workers?`}
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain={`Counting only the start-up and summary as serial, Amdahl promises about ${x1(amdahl(SERIAL_OUTSIDE, PREDICT_N))}x. But the appends run one at a time too: ${BATCHES * APPEND_MS} ms that no number of workers can overlap, which caps the job near ${LOCK_CEILING.toFixed(1)}x. With ${PREDICT_N} workers most of them queue for the lock, and each handover gets slower with the queue, so it lands around 4x.`}
      />

      <div className="amd-row">
        <span className="label">Workers</span>
        <div className="amd-workers">
          <PgButton onClick={() => dispatch({ type: "fewer" })} disabled={st.n <= 1} title="Fewer workers">−</PgButton>
          <span className="amd-big" aria-live="polite">{st.n}</span>
          <PgButton primary onClick={() => dispatch({ type: "more" })} disabled={st.n >= MAX_WORKERS} title="More workers">+</PgButton>
          <PgChoice<string> label="Worker count" value={String(st.n)}
            options={WORKER_STEPS.map((n) => ({ value: String(n), label: String(n) }))}
            onChange={(n) => dispatch({ type: "workers", n: Number(n) })} />
        </div>
      </div>
      <div className="amd-row">
        <span className="label">Code</span>
        <PgChoice<Mode> label="Code" value={st.mode} options={MODES} onChange={(m) => dispatch({ type: "mode", mode: m })} />
        <span className="label">Job</span>
        <PgChoice<Job> label="Job size" value={st.job} options={JOBS} onChange={(j) => dispatch({ type: "job", job: j })} />
        {st.mode === "lock" && (
          <>
            <span className="label">Handover</span>
            <PgChoice<string> label="Lock handover cost" value={st.handoff ? "on" : "off"}
              options={[{ value: "on", label: `+${HANDOFF_MS} ms per waiter`, note: "Cache lines move and sleepers wake: a handover costs more when many wait" }, { value: "off", label: "free", note: "An ideal lock: handovers cost nothing" }]}
              onChange={(o) => dispatch({ type: "handoff", on: o === "on" })} />
          </>
        )}
      </div>

      <p className={"amd-verdict" + (v.tone ? " " + v.tone : "")} role="status">{v.text}</p>

      <div className="amd-stage">
        <div className="amd-panel">
          <span className="label">What each worker did · {sim.n} worker{sim.n === 1 ? "" : "s"} · {sim.batches} batches</span>
          <Timeline sim={sim} reduced={reduced} />
          <ul className="amd-legend">
            <li><span className="amd-sw seg-compute" style={{ background: "var(--accent)" }} />pricing</li>
            {sim.mode === "lock" && <li><span className="amd-sw" style={{ background: "var(--ink)" }} />holding the lock</li>}
            {sim.mode === "lock" && <li><span className="amd-sw" style={{ background: "var(--pain)" }} />waiting for it</li>}
            <li><span className="amd-sw" style={{ background: "var(--ink-2)" }} />serial{sim.mode === "local" ? " + merge" : ""}</li>
          </ul>
        </div>
        <div className="amd-panel">
          <span className="label">Speed-up against workers</span>
          <Chart st={st} />
          <Legend st={st} />
          <PgButton onClick={() => dispatch({ type: "sweep" })} title="Run this code and job at every worker count">Fill this curve: run 1 to {MAX_WORKERS}</PgButton>
        </div>
      </div>

      <dl className="pg-stats">
        <div><dt>Job time</dt><dd>{ms(sim.total)}</dd></div>
        <div className={sim.speedup < sim.n / 3 ? "bad" : ""}><dt>Speed-up</dt><dd>{x1(sim.speedup)}x</dd></div>
        <div><dt>Of perfect</dt><dd>{Math.round((sim.speedup / sim.n) * 100)}%</dd></div>
        <div className={waitShare(sim) > 0.25 ? "bad" : ""}><dt>Time queued</dt><dd>{Math.round(waitShare(sim) * 100)}%</dd></div>
      </dl>

      <Result st={st} />
      <p className="pg-note">
        A model, in milliseconds: workers take batches in turn, the lock is first come, first served, and with the handover cost
        on, every worker still queued when the lock changes hands adds {HANDOFF_MS} ms to the hold. Speed-up is against one
        worker running the original code on the same job.
      </p>

      <PgSources links={[
        { title: "Neil Gunther's Universal Scalability Law", href: "https://www.perfdynamics.com/Manifesto/USLscalability.html" },
        { title: "Cornell Virtual Workshop's Amdahl exercise", href: "https://cvw.cac.cornell.edu/scalability/scalability-speedup/exercise" },
        { title: "Amdahl's Law & Gustafson's Law (akcube)", href: "https://akcube.github.io/blog/amdahl-s-law-gustafson-s-law" },
      ]} />
    </PgFrame>
  );
}
