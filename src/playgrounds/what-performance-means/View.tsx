"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BATCHES, CACHE_PER_HOUR, CHALLENGES, FIXED_MS, HIT_MS, HIT_RATIO, LIMIT_PER_WORKER, MAX_RATE, MAX_WORKERS, MIN_RATE,
  MIN_WORKERS, PER_IMAGE_MS, RATE_STEP, TARGET, WORKER_PER_HOUR,
  current, delta, fmtMs, fmtUsd, init, meets, pct, previous, revealed, step,
  type Config, type Guess, type Metric, type Result,
} from "./model";

const W = 600;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "both-better", label: "Capacity up, p99 down" },
  { value: "capacity-up-p99-up", label: "Capacity up, p99 up" },
  { value: "capacity-down", label: "Capacity down" },
  { value: "nothing", label: "Neither moves much" },
];

/** What changed between two configs, in words. */
function change(a: Config, b: Config): string {
  const parts: string[] = [];
  if (a.rate !== b.rate) parts.push(`traffic ${a.rate} → ${b.rate} req/s`);
  if (a.workers !== b.workers) parts.push(`workers ${a.workers} → ${b.workers}`);
  if (a.batch !== b.batch) parts.push(`batch ${a.batch} → ${b.batch}`);
  if (a.cache !== b.cache) parts.push(b.cache ? "cache on" : "cache off");
  if (a.limit !== b.limit) parts.push(b.limit ? "queue limit on" : "queue limit off");
  return parts.join(", ");
}

const METRICS: { m: Metric; label: string; show: (r: Result) => string; unit?: string }[] = [
  { m: "p50", label: "p50 latency", show: (r) => fmtMs(r.p50) },
  { m: "p99", label: "p99 latency", show: (r) => fmtMs(r.p99) },
  { m: "served", label: "Throughput", show: (r) => `${Math.round(r.served)}/s` },
  { m: "capacity", label: "Capacity", show: (r) => `${Math.round(r.capacity)}/s` },
  { m: "util", label: "GPU busy", show: (r) => pct(r.util) },
  { m: "perMillion", label: "$ per 1M req", show: (r) => fmtUsd(r.perMillion) },
  { m: "rejected", label: "Failed", show: (r) => (r.rejected < 1e-5 ? "0" : pct(r.rejected)) },
];

const ARROW = { better: "▲ better", worse: "▼ worse", same: "" } as const;

/** Mean response time of a miss, split into its parts, against the hit path and the target. */
function Breakdown({ run }: { run: Result }) {
  const { fill, queue, service } = run.parts;
  const total = fill + (Number.isFinite(queue) ? queue : 0) + service;
  const scale = Math.max(TARGET.p99, total, run.p99 ?? 0) * 1.08;
  const x = (ms: number) => 96 + (ms / scale) * (W - 104);
  const rows: { y: number; label: string }[] = [{ y: 10, label: "cache hit" }, { y: 40, label: "miss (mean)" }];
  return (
    <svg viewBox={`0 0 ${W} 92`} className="wpm-chart" role="img"
      aria-label={`A miss waits ${fmtMs(fill)} for its batch, ${fmtMs(queue)} for a worker, then works for ${fmtMs(service)}.`}>
      {rows.map((r) => <text key={r.label} x={4} y={r.y + 13} className="wpm-tiny">{r.label}</text>)}
      {run.config.cache
        ? <rect x={x(0)} y={10} width={Math.max(2, x(HIT_MS) - x(0))} height={18} className="wpm-hit" />
        : <text x={x(0) + 4} y={23} className="wpm-tiny">cache off</text>}
      <rect x={x(0)} y={40} width={x(fill) - x(0)} height={18} className="wpm-fill"><title>Batch fill {fmtMs(fill)}</title></rect>
      {Number.isFinite(queue)
        ? <rect x={x(fill)} y={40} width={x(fill + queue) - x(fill)} height={18} className="wpm-queue"><title>Queue {fmtMs(queue)}</title></rect>
        : <rect x={x(fill)} y={40} width={W - 8 - x(fill)} height={18} className="wpm-queue wpm-grow"><title>Queue grows without end</title></rect>}
      {Number.isFinite(queue) && <rect x={x(fill + queue)} y={40} width={x(total) - x(fill + queue)} height={18} className="wpm-svc"><title>Service {fmtMs(service)}</title></rect>}
      <line x1={x(TARGET.p99)} x2={x(TARGET.p99)} y1={4} y2={66} className="wpm-target" />
      <text x={x(TARGET.p99) - 3} y={78} textAnchor="end" className="wpm-tiny">target p99 {TARGET.p99} ms</text>
      {run.p99 !== null && <>
        <line x1={x(run.p99)} x2={x(run.p99)} y1={34} y2={66} className="wpm-p99" />
        <text x={Math.min(x(run.p99) + 3, W - 70)} y={90} className="wpm-tiny wpm-strong">your p99 {fmtMs(run.p99)}</text>
      </>}
    </svg>
  );
}

/** Every run so far: cost (x) against p99 (y, log). The target is the shaded corner. */
function TradeMap({ runs }: { runs: Result[] }) {
  const h = 170, l = 46, r = 10, t = 10, b = 22;
  const pts = runs.filter((x) => x.perMillion !== null);
  const maxCost = Math.max(14, ...pts.map((p) => p.perMillion!)) * 1.05;
  const x = (c: number) => l + (c / maxCost) * (W - l - r);
  const LO = 1, HI = 4; // 10 ms .. 10 s
  const y = (ms: number | null) => {
    const v = ms === null ? HI : Math.min(HI, Math.max(LO, Math.log10(ms)));
    return t + (1 - (v - LO) / (HI - LO)) * (h - t - b);
  };
  return (
    <svg viewBox={`0 0 ${W} ${h}`} className="wpm-chart" role="img"
      aria-label={`Your runs by cost and p99. ${runs.filter(meets).length} of ${runs.length} meet the target.`}>
      <rect x={l} y={y(TARGET.p99)} width={W - l - r} height={y(10) - y(TARGET.p99)} className="wpm-zone" />
      <text x={W - r - 4} y={y(TARGET.p99) + 12} textAnchor="end" className="wpm-tiny">p99 under {TARGET.p99} ms (at {TARGET.rate} req/s)</text>
      <g className="wpm-axis">
        <line x1={l} y1={h - b} x2={W - r} y2={h - b} />
        <line x1={l} y1={t} x2={l} y2={h - b} />
        {[10, 100, 1000, 10000].map((ms) => <text key={ms} x={l - 4} y={y(ms) + 3} textAnchor="end">{fmtMs(ms)}</text>)}
        {[0, 5, 10].filter((c) => c < maxCost).map((c) => <text key={c} x={x(c)} y={h - 8} textAnchor="middle">${c}</text>)}
        <text x={W - r} y={h - 8} textAnchor="end">$ per 1M requests →</text>
      </g>
      {pts.slice(1).map((p, i) => (
        <circle key={i} cx={x(p.perMillion!)} cy={y(p.p99)} r={4} className={"wpm-old" + (meets(p) ? " ok" : "")}>
          <title>{p.config.rate} req/s · {p.config.workers} workers · batch {p.config.batch}{p.config.cache ? " · cache" : ""}{p.config.limit ? " · limit" : ""}: p99 {fmtMs(p.p99)}, {fmtUsd(p.perMillion)}</title>
        </circle>
      ))}
      {pts[0] && pts[0] === runs[0] && <circle cx={x(pts[0].perMillion!)} cy={y(pts[0].p99)} r={7} className={"wpm-dot" + (meets(pts[0]) ? " ok" : "")} />}
    </svg>
  );
}

export default function WhatPerformanceMeansPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const run = current(st), prev = previous(st), c = run.config;
  const ok = meets(run);
  const checks = [
    { label: `${TARGET.rate} req/s`, pass: c.rate === TARGET.rate },
    { label: `p99 < ${TARGET.p99} ms`, pass: run.p99 !== null && run.p99 < TARGET.p99 },
    { label: "< 0.1% failed", pass: run.rejected < TARGET.maxRejected },
  ];
  const best = st.runs.filter(meets).sort((a, b) => a.perMillion! - b.perMillion!)[0];

  let takeaway: string;
  if (run.unbounded) takeaway = `Requests arrive faster than ${c.workers} worker${c.workers > 1 ? "s" : ""} can resize them, so the queue grows for as long as the traffic lasts. There is no p99 to report: every new request waits longer than the last.`;
  else if (prev && change(prev.config, c) && delta(prev, run, "capacity") === "better" && delta(prev, run, "p99") === "worse")
    takeaway = "Capacity went up and p99 got worse in the same move. Batching amortises the fixed cost per call, so each image costs less GPU time, but every request now waits for its batch to fill and for a longer batch to run.";
  else if (c.cache && prev && !prev.config.cache && run.p50 !== null && prev.p50 !== null)
    takeaway = `The cache cut p50 to ${fmtMs(run.p50)} because ${Math.round(HIT_RATIO * 100)}% of requests never reach a worker. p99 belongs to the misses, so it moved far less. A cache is a latency fix for the typical request and a load fix for the workers.`;
  else if (c.limit && run.rejected > TARGET.maxRejected)
    takeaway = `The queue limit kept p99 at ${fmtMs(run.p99)} by refusing ${pct(run.rejected)} of requests with a fast 503. Latency improved because the success rate got worse.`;
  else if (run.util < 0.35 && !ok)
    takeaway = `The GPUs are ${pct(run.util)} busy. You are paying for idle capacity: cost per request is high even though latency may look fine.`;
  else if (ok)
    takeaway = `This meets the target at ${fmtUsd(run.perMillion)} per million requests. "Fast" now has a definition: a percentile, a threshold, a workload and a price.`;
  else takeaway = "Without a workload and a target, every one of these numbers is just a number. Set the traffic to 200 req/s and make the target row turn green.";

  return (
    <PgFrame title="Thumbnail API" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        An API resizes product photos into thumbnails on GPU workers. Each call to a worker costs <b>{FIXED_MS} ms</b> of fixed overhead
        (fetch from storage, launch the kernel) plus <b>{PER_IMAGE_MS} ms per image</b> in the batch. Workers cost ${WORKER_PER_HOUR.toFixed(2)} an hour, the cache ${CACHE_PER_HOUR.toFixed(2)}.
        Change one knob at a time and watch which numbers turn green and which turn amber.
      </p>

      <PgPredict<Guess>
        question={`At ${TARGET.rate} req/s on 10 workers, you change the batch size from 1 to 8. What happens to capacity and to p99 latency?`}
        options={GUESSES}
        value={st.guess}
        onChange={(v) => dispatch({ type: "guess", value: v })}
        revealed={revealed(st)}
        answer="capacity-up-p99-up"
        explain={`Capacity more than triples, because the ${FIXED_MS} ms overhead is paid once per 8 images instead of once per image. p99 rises from about 80 ms to about 130 ms: each request waits for 7 others to arrive, then for a ${FIXED_MS + 8 * PER_IMAGE_MS} ms batch. One metric bought with another.`}
      />

      <div className={"pg-card wpm-target-card" + (ok ? " ok" : "")}>
        <span className="label">What the stakeholder asked for</span>
        <p className="wpm-ask">&ldquo;Thumbnails with p99 under {TARGET.p99} ms at our peak of {TARGET.rate} requests a second, almost no errors, and as cheap as possible.&rdquo;</p>
        <div className="wpm-checks">
          {checks.map((k) => <span key={k.label} className={k.pass ? "pass" : "fail"}>{k.pass ? "✓" : "✗"} {k.label}</span>)}
          <span className="cost">{fmtUsd(run.perMillion)} / 1M</span>
        </div>
        {best && <p className="wpm-best">Cheapest of your runs that meets it: {best.config.workers} worker{best.config.workers > 1 ? "s" : ""}, batch {best.config.batch}{best.config.cache ? ", cache" : ""}{best.config.limit ? ", limit" : ""}, {fmtUsd(best.perMillion)} per million.</p>}
      </div>

      <div className="pg-card">
        <span className="label">Knobs</span>
        <label className="wpm-slider">
          <span className="wpm-k">Traffic = <b>{c.rate} req/s</b></span>
          <input type="range" min={MIN_RATE} max={MAX_RATE} step={RATE_STEP} value={c.rate} aria-label="Traffic, requests per second"
            onChange={(e) => dispatch({ type: "rate", value: Number(e.target.value) })} />
        </label>
        <div className="wpm-controls">
          <span className="wpm-k">GPU workers</span>
          <div className="wpm-stepper">
            <PgButton onClick={() => dispatch({ type: "workers", value: c.workers - 1 })} disabled={c.workers <= MIN_WORKERS} title="One worker fewer">−</PgButton>
            <b aria-live="polite" aria-label={`${c.workers} workers`}>{c.workers}</b>
            <PgButton onClick={() => dispatch({ type: "workers", value: c.workers + 1 })} disabled={c.workers >= MAX_WORKERS} title="One worker more">+</PgButton>
          </div>
          <span className="wpm-k">Batch size</span>
          <PgChoice label="Batch size" value={String(c.batch)} onChange={(v) => dispatch({ type: "batch", value: Number(v) })}
            options={BATCHES.map((b) => ({ value: String(b), label: String(b) }))} />
          <span className="wpm-k">Cache</span>
          <PgChoice label="Cache" value={c.cache ? "on" : "off"} onChange={(v) => dispatch({ type: "cache", on: v === "on" })}
            options={[{ value: "off", label: "Off" }, { value: "on", label: `On (${Math.round(HIT_RATIO * 100)}% hits)` }]} />
          <span className="wpm-k bad">Queue limit</span>
          <PgChoice label="Queue limit" value={c.limit ? "on" : "off"} onChange={(v) => dispatch({ type: "limit", on: v === "on" })}
            options={[{ value: "off", label: "Unbounded" }, { value: "on", label: `${LIMIT_PER_WORKER} batches per worker, then 503` }]} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The numbers{prev ? ` · after ${change(prev.config, c) || "no change"}` : ""}</span>
        <dl className="wpm-metrics">
          {METRICS.map(({ m, label, show }) => {
            const d = delta(prev, run, m);
            return (
              <div key={m} className={d}>
                <dt>{label}</dt>
                <dd>{show(run)}<small>{prev && d !== "same" ? `${ARROW[d]} (was ${show(prev)})` : " "}</small></dd>
              </div>
            );
          })}
        </dl>
        <p className="wpm-note">Throughput is what you served; capacity is the most you could. GPU time per image: <b>{run.workPerImage.toFixed(1)} ms</b> (efficiency).</p>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Response time = wait + service</span>
          <Breakdown run={run} />
          <span className="wpm-legend"><i className="wpm-fill" />waiting for the batch <i className="wpm-queue" />waiting for a worker <i className="wpm-svc" />the work</span>
        </div>
        <div className="pg-card">
          <span className="label">Your trade-off map</span>
          <TradeMap runs={st.runs} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ol className="wpm-ch">
          {CHALLENGES.map((ch) => {
            const d = st.done.includes(ch.id);
            return <li key={ch.id} className={d ? "done" : ""}>{d ? "✓ " : ""}{ch.text}</li>;
          })}
        </ol>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your numbers</span>
        <p>
          {c.rate} req/s on {c.workers} worker{c.workers > 1 ? "s" : ""}, batch {c.batch}{c.cache ? ", cache on" : ""}{c.limit ? ", queue limit" : ""}:
          {" "}p50 {fmtMs(run.p50)}, p99 {fmtMs(run.p99)}, {Math.round(run.served)} req/s served, GPUs {pct(run.util)} busy, {fmtUsd(run.perMillion)} per million requests
          {ok ? ", which meets the target." : ", which misses the target."}
          {prev && change(prev.config, c) ? ` Your last change (${change(prev.config, c)}) moved p99 from ${fmtMs(prev.p99)} to ${fmtMs(run.p99)} and cost from ${fmtUsd(prev.perMillion)} to ${fmtUsd(run.perMillion)} per million.` : ""}
        </p>
        <p className="pg-takeaway">{takeaway}</p>
      </div>

      <p className="wpm-model">
        Model: a deterministic queueing approximation (Erlang C with an Allen-Cunneen correction for batching, M/M/c/K for the limit), not a
        request-by-request simulation. Random arrivals; batches fill without a timeout. Good for direction and rough size, not for capacity sign-off.
      </p>

      <PgSources links={[
        { title: "Colin Scott, Latency Numbers Every Programmer Should Know (interactive)", href: "https://colin-scott.github.io/personal_website/research/interactive_latency.html" },
        { title: "Cornell CS4787, Comparing latency and throughput for inference", href: "https://www.cs.cornell.edu/courses/cs4787/2020sp/notebooks/Notebook22.html" },
        { title: "Mark D. Hill, Three Other Models of Computer System Performance", href: "https://arxiv.org/abs/1901.02926" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.wpm-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.wpm-tiny, .wpm-axis text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.wpm-strong { fill: var(--ink); font-weight: 700; }
.wpm-axis line { stroke: var(--line); }
.wpm-hit { fill: var(--good); }
.wpm-fill { fill: var(--ink-2); opacity: .45; }
.wpm-queue { fill: var(--pain); }
.wpm-grow { opacity: .5; }
.wpm-svc { fill: var(--accent); }
.wpm-target { stroke: var(--ink); stroke-dasharray: 4 3; }
.wpm-p99 { stroke: var(--pain); stroke-width: 2; }
.wpm-zone { fill: var(--good-bg); }
.wpm-old { fill: var(--ink-2); opacity: .45; }
.wpm-old.ok { fill: var(--good); opacity: .8; }
.wpm-dot { fill: var(--pain); stroke: var(--surface); stroke-width: 2; transition: cx .2s, cy .2s; }
.wpm-dot.ok { fill: var(--good); }
.wpm-slider { display: grid; gap: 2px; }
.wpm-slider input { width: 100%; accent-color: var(--accent); }
.wpm-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); }
.wpm-k b { color: var(--ink); font-size: .8rem; }
.wpm-k.bad { color: var(--pain); }
.wpm-controls { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; }
.wpm-controls .pg-choice { justify-self: start; }
.wpm-stepper { display: flex; gap: 6px; align-items: center; }
.wpm-stepper b { font-family: var(--f-code); min-width: 2ch; text-align: center; }
.wpm-target-card { border-color: var(--pain); }
.wpm-target-card.ok { border-color: var(--good); background: var(--good-bg); }
.wpm-ask { margin: 0; font-style: italic; }
.wpm-checks { display: flex; flex-wrap: wrap; gap: 6px; }
.wpm-checks span { font-family: var(--f-code); font-size: .7rem; padding: 2px 6px; border: 1px solid var(--line); }
.wpm-checks .pass { color: var(--good); border-color: var(--good); }
.wpm-checks .fail { color: var(--pain); border-color: var(--pain); }
.wpm-checks .cost { margin-left: auto; color: var(--ink); }
.wpm-best { margin: 0; font-size: .85rem; color: var(--ink-2); }
.wpm-metrics { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 6px; margin: 0; }
.wpm-metrics > div { border: 1px solid var(--line); padding: 4px 8px; background: var(--surface); display: grid; }
.wpm-metrics dt { font-family: var(--f-code); font-size: .58rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.wpm-metrics dd { margin: 0; font-size: 1.1rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.wpm-metrics small { display: block; font-weight: 400; font-family: var(--f-code); font-size: .6rem; color: var(--ink-2); }
.wpm-metrics .better { border-color: var(--good); }
.wpm-metrics .better small { color: var(--good); }
.wpm-metrics .worse { border-color: var(--pain); background: var(--pain-bg); }
.wpm-metrics .worse small { color: var(--pain); }
.wpm-note, .wpm-model { margin: 0; font-size: .85rem; color: var(--ink-2); }
.wpm-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; font-family: var(--f-code); font-size: .62rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.wpm-legend i { display: inline-block; width: 10px; height: 10px; margin-right: 3px; vertical-align: -1px; }
.wpm-legend i.wpm-fill { background: var(--ink-2); opacity: .45; }
.wpm-legend i.wpm-queue { background: var(--pain); }
.wpm-legend i.wpm-svc { background: var(--accent); }
.wpm-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.wpm-ch li.done { color: var(--good); }
@media (max-width: 560px) { .wpm-controls { grid-template-columns: 1fr; } .wpm-checks .cost { margin-left: 0; } }
@media (prefers-reduced-motion: reduce) { .wpm-dot { transition: none; } }
`;
