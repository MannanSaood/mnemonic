"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, CPUS, HOG, IDLE, RATE, SIZES, WINDOW, WORK,
  init, periodOf, revealed, step,
  type Batch, type Guess, type Result, type Size,
} from "./model";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "0", label: "0 ms, CPUs are 60% idle" }, { value: "4", label: "About 4 ms" }, { value: "28", label: "About 28 ms" }, { value: "80", label: "About 80 ms" },
];
const W = 600, LANE = 22, GAP = 5, L = 46;

/** Four CPU lanes over one 80 ms cycle, and under them how many threads are ready but not running. */
function Timeline({ run, at }: { run: Result; at: number }) {
  const x = (ms: number) => L + (ms / WINDOW) * (W - L);
  const top = 4, qTop = top + CPUS * (LANE + GAP) + 8, qH = 62, H = qTop + qH + 18;
  const waiting = run.queues.slice(0, WINDOW).map((q) => q.reduce((a, c) => a + c.length, 0));
  const max = Math.max(4, run.maxQueue);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="crq-chart" role="img"
      aria-label={`One 80 ms cycle on ${CPUS} CPUs. CPU use ${pct(run.util)}. At most ${run.maxQueue} threads waiting.`}>
      {run.lanes.map((lane, c) => {
        const y = top + c * (LANE + GAP);
        const blocks: { id: number; from: number; to: number }[] = [];
        for (let t = 0; t < WINDOW; t++) {
          const last = blocks[blocks.length - 1];
          if (last && last.id === lane[t]) last.to = t + 1; else blocks.push({ id: lane[t], from: t, to: t + 1 });
        }
        return (
          <g key={c}>
            <text x={0} y={y + 15}>CPU {c}</text>
            <rect x={L} y={y} width={W - L} height={LANE} className="crq-idle" />
            {blocks.filter((b) => b.id !== IDLE).map((b) => (
              <rect key={b.from} x={x(b.from) + 0.5} y={y} width={x(b.to) - x(b.from) - 1} height={LANE}
                className={b.id === HOG ? "crq-hog" : run.deliveries[b.id - 1]?.wait ? "crq-late" : "crq-run"} />
            ))}
          </g>
        );
      })}
      <text x={0} y={qTop + 12}>waiting</text>
      <text x={L - 4} y={qTop + 26} textAnchor="end">{max}</text>
      {waiting.map((n, t) => n > 0 && (
        <rect key={t} x={x(t)} y={qTop + qH * (1 - n / max)} width={x(1) - x(0) + 0.3} height={(qH * n) / max} className="crq-wait" />
      ))}
      <line x1={L} x2={W} y1={qTop + qH} y2={qTop + qH} className="crq-axis" />
      <line x1={x(at + 0.5)} x2={x(at + 0.5)} y1={0} y2={qTop + qH} className="crq-now" />
      <text x={L} y={H - 4}>0 ms</text><text x={W} y={H - 4} textAnchor="end">{WINDOW} ms, then it repeats</text>
    </svg>
  );
}

function Instant({ run, at }: { run: Result; at: number }) {
  return (
    <div className="crq-now-row">
      {run.lanes.map((lane, c) => {
        const id = lane[at], q = run.queues[at][c];
        return (
          <div key={c} className="crq-cpu" aria-label={`CPU ${c}: ${id === IDLE ? "idle" : id === HOG ? "batch job" : `delivery ${id}`}, ${q.length} waiting`}>
            <span className="label">CPU {c}</span>
            <b className={id === IDLE ? "" : id === HOG ? "hog" : "busy"}>{id === IDLE ? "idle" : id === HOG ? "batch" : `#${id}`}</b>
            <span className="crq-q">{q.length ? q.map((w) => <i key={w}>#{w}</i>) : <em>queue empty</em>}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function RunQueuePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = st.run, c = r.config;
  const most = Math.max(...r.hist.map((h) => h.count));
  const twins = st.seen.filter((o) => pct(o.util) === pct(r.util));
  const best = twins.reduce((a, b) => (b.p99 < a.p99 ? b : a), r), worst = twins.reduce((a, b) => (b.p99 > a.p99 ? b : a), r);

  return (
    <PgFrame title="Ready, but not running" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A host with <b>{CPUS} CPUs</b> delivers <b>{RATE} webhooks a second</b>. Each is a thread that needs {WORK} ms of CPU. That is always
        40% of the host. You choose how many wake at the same moment.
      </p>

      <PgPredict<Guess>
        question={`Threads wake 32 at a time, every 80 ms, and need ${WORK} ms each. The CPU graph says 40%. How long does the unluckiest thread wait before it runs?`}
        options={GUESSES} value={st.guess} onChange={(v) => dispatch({ type: "guess", value: v })}
        revealed={revealed(st)} answer="28"
        explain="Four run at once, so 32 threads take 8 rounds of 4 ms. The last four wait 7 rounds, 28 ms. Then all CPUs sit idle for 48 ms, and that idle time pulls the average down to 40%."
      />

      <div className="pg-card">
        <span className="label">Threads that wake together</span>
        <PgChoice label="Threads that wake together" value={String(c.size)} onChange={(v) => dispatch({ type: "size", value: Number(v) as Size })}
          options={SIZES.map((n) => ({ value: String(n), label: `${n} every ${periodOf(n)} ms` }))} />
        <div className="crq-row">
          <span className="crq-k">CPUs they may use</span>
          <PgChoice label="CPUs they may use" value={String(c.cpus)} onChange={(v) => dispatch({ type: "cpus", value: v === "2" ? 2 : 4 })}
            options={[{ value: "4", label: "All four" }, { value: "2", label: "Pinned to 0 and 1" }]} />
          <span className="crq-k">Batch job</span>
          <PgChoice<Batch> label="Batch job" value={c.batch} onChange={(v) => dispatch({ type: "batch", value: v })}
            options={[{ value: "off", label: "None" }, { value: "nice", label: "Endless, at nice 19" }]} />
        </div>
        <div className="crq-legend"><i className="crq-run" />ran at once<i className="crq-late" />ran after waiting<i className="crq-hog" />batch job<i className="crq-wait" />ready, not running</div>
        <Timeline run={r} at={st.at} />
        <label className="crq-scrub">
          <span className="crq-k">Look at {st.at} ms</span>
          <input type="range" min={0} max={WINDOW - 1} value={st.at} aria-label="Moment to look at, in milliseconds" onChange={(e) => dispatch({ type: "at", value: Number(e.target.value) })} />
        </label>
        <Instant run={r} at={st.at} />
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">What each graph shows</span>
          <dl className="pg-stats crq-stats">
            <div><dt>CPU used</dt><dd>{pct(r.util)}</dd></div>
            <div className={r.p99 > 0 ? "bad" : ""}><dt>p99 wait</dt><dd>{r.p99} ms</dd></div>
            <div><dt>p50 wait</dt><dd>{r.p50} ms</dd></div>
            <div className={r.maxQueue > 0 ? "bad" : ""}><dt>Most waiting</dt><dd>{r.maxQueue}</dd></div>
          </dl>
          <p className="crq-small">Per CPU: {r.perCpu.map(pct).join(" · ")}. A delivery takes {r.p99Total} ms at p99, for {WORK} ms of work.</p>
        </div>
        <div className="pg-card">
          <span className="label">Run-queue wait, as runqlat would group it</span>
          <ul className="crq-hist">
            {r.hist.filter((h, i) => h.count > 0 || i < 6).map((h) => (
              <li key={h.label}><code>{h.label} ms</code><span><i style={{ width: `${(100 * h.count) / most}%` }} /></span><b>{h.count}</b></li>
            ))}
          </ul>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="crq-ch">
          {CHALLENGES.map((ch) => { const ok = st.seen.some(ch.met); return <li key={ch.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{ch.text}</li>; })}
        </ol>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your numbers</span>
        <p>
          {c.size} threads at a time on {c.cpus} CPUs{c.batch === "nice" ? " beside a batch job" : ""}: CPU {pct(r.util)}, p99 wait {r.p99} ms.
          {worst.p99 > best.p99 ? ` Your runs at ${pct(r.util)} CPU had p99 waits from ${best.p99} ms to ${worst.p99} ms.` : ""}
        </p>
        <p className="pg-takeaway">
          {c.batch === "nice" && r.worst === 0
            ? "The CPU graph says 100% and no delivery waits. A full CPU is a problem only when something you care about is queued behind it."
            : c.cpus === 2
              ? `The host reads ${pct(r.util)}, while CPUs 0 and 1 carry all the deliveries. An average over CPUs hides where the queue is.`
              : r.p99 > 0
                ? `The CPU graph did not move. ${r.maxQueue} threads were ready and waiting, and the only number that says so is the time they spent in the run queue.`
                : "Every thread found a free CPU. Wake more of them together and watch which numbers change."}
        </p>
      </div>

      <PgSources links={[
        { title: "Brendan Gregg, Linux bcc/BPF run queue latency", href: "https://www.brendangregg.com/blog/2016-10-08/linux-bcc-runqlat.html" },
        { title: "Brendan Gregg, perf sched for Linux CPU scheduler analysis", href: "https://www.brendangregg.com/blog/2017-03-16/perf-sched.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.crq-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.crq-chart text { font-family: var(--f-code); font-size: 10px; fill: var(--ink-2); }
.crq-idle { fill: var(--bg); stroke: var(--line); }
.crq-run { fill: var(--accent); background: var(--accent); }
.crq-late { fill: var(--accent); background: var(--accent); opacity: .5; }
.crq-hog { fill: var(--line); background: var(--line); }
.crq-wait { fill: var(--pain); background: var(--pain); }
.crq-axis { stroke: var(--line); }
.crq-now { stroke: var(--ink); stroke-width: 1.5; }
.crq-row { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; }
.crq-row .pg-choice { justify-self: start; }
.crq-k, .crq-legend { font-family: var(--f-code); font-size: .64rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.crq-legend { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.crq-legend i { width: 10px; height: 10px; display: inline-block; margin-left: 8px; }
.crq-legend i:first-child { margin-left: 0; }
.crq-scrub { display: grid; gap: 2px; }
.crq-scrub input { width: 100%; accent-color: var(--accent); }
.crq-now-row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.crq-cpu { border: 1px solid var(--line); background: var(--surface); padding: 6px; display: grid; gap: 4px; align-content: start; min-height: 96px; }
.crq-cpu b { font-family: var(--f-code); font-size: .74rem; border: 1px solid var(--line); padding: 2px 6px; color: var(--ink-2); }
.crq-cpu b.busy { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
.crq-cpu b.hog { background: var(--line); }
.crq-q { display: flex; flex-wrap: wrap; gap: 3px; align-content: start; }
.crq-q i { font-style: normal; font-family: var(--f-code); font-size: .62rem; border: 1px solid var(--pain); color: var(--pain); padding: 0 3px; }
.crq-q em { font-style: normal; font-size: .76rem; color: var(--ink-2); }
.crq-stats { grid-template-columns: 1fr 1fr; }
.crq-small { margin: 0; font-size: .86rem; color: var(--ink-2); }
.crq-hist { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.crq-hist li { display: grid; grid-template-columns: 6.4em minmax(0, 1fr) 2.6em; gap: 8px; align-items: center; }
.crq-hist code { font-size: .7rem; }
.crq-hist span { height: 12px; background: var(--surface); border: 1px solid var(--line); }
.crq-hist span i { display: block; height: 100%; background: var(--accent); }
.crq-hist b { font-family: var(--f-code); font-size: .72rem; text-align: right; }
.crq-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.crq-ch li.done { color: var(--good); }
@media (max-width: 560px) { .crq-row { grid-template-columns: 1fr; } .crq-now-row { grid-template-columns: 1fr 1fr; } .crq-chart text { font-size: 14px; } }
`;
