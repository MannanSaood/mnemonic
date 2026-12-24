"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHALLENGES, LIMITS, NODE_CPUS, REFRESH_CPU, REQ_CPU, START, THREADS, WINDOW,
  init, quotaOf, step,
  type Config, type Guess, type Result,
} from "./model";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const limitName = (l: number) => (l === 0 ? "no limit" : `${l} CPU${l > 1 ? "s" : ""}`);
const GUESSES: { value: Guess; label: string }[] = [
  { value: "5", label: "5 ms, there is plenty of CPU" }, { value: "13", label: "About 13 ms" }, { value: "80", label: "About 80 ms" }, { value: "1000", label: "About a second" },
];
const W = 600, L = 58;

/** The refresh and what follows it: threads running, quota left, and how long each request took. */
function Timeline({ run }: { run: Result }) {
  const x = (t: number) => L + (t / WINDOW) * (W - L);
  const w = x(1) - x(0) + 0.3;
  const limited = run.config.limit !== 0;
  const a = { top: 16, h: 58 }, b = { top: 94, h: 46 }, c = { top: 160, h: 64 }, H = 244;
  const peak = Math.max(4, ...run.running), full = limited ? Math.max(...run.budget.slice(0, WINDOW)) : 1;
  const reqs = run.requests.filter((r) => r.at < WINDOW);
  const slow = Math.max(20, ...reqs.map((r) => r.ms));
  const bands: { from: number; to: number }[] = [];
  for (let t = 0; t < WINDOW; t++) if (run.stalled[t]) {
    const last = bands[bands.length - 1];
    if (last && last.to === t) last.to = t + 1; else bands.push({ from: t, to: t + 1 });
  }
  const wide = bands.find((s) => s.to - s.from >= 45);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="cqt-chart" role="img"
      aria-label={`First ${WINDOW} ms. ${bands.length} stalls. Slowest request in view ${Math.max(...reqs.map((r) => r.ms))} ms.`}>
      {bands.map((s) => <rect key={s.from} x={x(s.from)} y={a.top} width={x(s.to) - x(s.from)} height={c.top + c.h - a.top} className="cqt-band" />)}
      {limited && Array.from({ length: Math.floor(WINDOW / run.config.period) + 1 }, (_, i) => i * run.config.period).map((t) => (
        <line key={t} x1={x(t)} x2={x(t)} y1={a.top - 4} y2={c.top + c.h} className="cqt-period" />
      ))}
      <text x={0} y={a.top + 12}>running</text><text x={0} y={a.top + 26}>of {run.config.threads}</text>
      {run.running.slice(0, WINDOW).map((n, t) => n > 0 && <rect key={t} x={x(t)} y={a.top + a.h * (1 - n / peak)} width={w} height={(a.h * n) / peak} className="cqt-run" />)}
      {wide && <text x={(x(wide.from) + x(wide.to)) / 2} y={a.top + 34} textAnchor="middle" className="cqt-stop">all stopped</text>}
      <text x={0} y={b.top + 12}>quota</text><text x={0} y={b.top + 26}>left</text>
      {limited
        ? run.budget.slice(0, WINDOW).map((q, t) => q > 0 && <rect key={t} x={x(t)} y={b.top + b.h * (1 - q / full)} width={w} height={(b.h * q) / full} className="cqt-quota" />)
        : <text x={L + 8} y={b.top + 26}>no quota to spend</text>}
      <text x={0} y={c.top + 12}>request</text><text x={0} y={c.top + 26}>time</text>
      {reqs.map((r) => <rect key={r.at} x={x(r.at)} y={c.top + c.h * (1 - r.ms / slow)} width={Math.max(4, x(7) - x(0))} height={(c.h * r.ms) / slow} className={r.stalled ? "cqt-bad" : "cqt-ok"} />)}
      {[a, b, c].map((p) => <line key={p.top} x1={L} x2={W} y1={p.top + p.h} y2={p.top + p.h} className="cqt-axis" />)}
      <text x={L} y={H - 4}>0 ms</text><text x={W} y={H - 4} textAnchor="end">{WINDOW} ms</text>
    </svg>
  );
}

const describe = (c: Config) => `${limitName(c.limit)} · ${c.threads} thread${c.threads > 1 ? "s" : ""} · ${c.period} ms${c.burst && c.limit ? " · burst" : ""}`;

export default function QuotaPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = st.run, c = r.config, q = quotaOf(c);
  const base = st.seen.find((o) => o.config.limit === START.limit && o.config.threads === START.threads && o.config.period === START.period && !o.config.burst);
  const early = c.limit > 0 && c.threads > c.limit;

  return (
    <PgFrame title="A budget per period" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A container on an otherwise idle <b>{NODE_CPUS}-CPU node</b> serves 100 requests a second, <b>{REQ_CPU} ms</b> of CPU each. Once a second it rebuilds a
        price table: {REFRESH_CPU} ms of CPU, split over its threads. Average use is <b>0.74 CPU</b>.
      </p>

      <PgPredict<Guess>
        question="The limit is 2 CPUs and there are 8 threads, so average use is 37% of the limit. How long do the slowest 1% of requests take?"
        options={GUESSES} value={st.guess} onChange={(v) => dispatch({ type: "guess", value: v })}
        revealed={st.ran} answer="80"
        explain="A 2 CPU limit means 200 ms of CPU time in every 100 ms period. Eight threads spend that in 25 ms. Then the kernel stops all of them for the other 75 ms, and requests that arrive meanwhile wait for the next period."
      />

      {!st.ran ? (
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run 5 seconds</PgButton></div>
      ) : (
        <>
          <div className="pg-card">
            <div className="cqt-row">
              <span className="cqt-k">CPU limit</span>
              <PgChoice label="CPU limit" value={String(c.limit)} onChange={(v) => dispatch({ type: "limit", value: Number(v) as Config["limit"] })}
                options={LIMITS.map((l) => ({ value: String(l), label: l === 0 ? "None" : String(l) }))} />
              <span className="cqt-k">Threads</span>
              <PgChoice label="Threads" value={String(c.threads)} onChange={(v) => dispatch({ type: "threads", value: Number(v) as Config["threads"] })}
                options={THREADS.map((n) => ({ value: String(n), label: String(n) }))} />
              <span className="cqt-k">Period</span>
              <PgChoice label="Period" value={String(c.period)} onChange={(v) => dispatch({ type: "period", value: Number(v) as Config["period"] })}
                options={[{ value: "100", label: "100 ms (default)" }, { value: "10", label: "10 ms" }]} />
              <span className="cqt-k">Unused quota</span>
              <PgChoice label="Unused quota" value={c.burst ? "on" : "off"} onChange={(v) => dispatch({ type: "burst", value: v === "on" })}
                options={[{ value: "off", label: "Lost (default)" }, { value: "on", label: "Saved, up to one quota" }]} />
            </div>
            <Timeline run={r} />
            <div className="cqt-legend"><i className="cqt-run" />threads running<i className="cqt-quota" />quota left<i className="cqt-ok" />request<i className="cqt-bad" />request that was stopped</div>
          </div>

          <div className="pg-card">
            <dl className="pg-stats">
              <div><dt>Of the limit</dt><dd>{c.limit ? pct(r.used / c.limit) : "no limit"}</dd></div>
              <div><dt>Of the node</dt><dd>{pct(r.used / NODE_CPUS)}</dd></div>
              <div><dt>p50</dt><dd>{r.p50} ms</dd></div>
              <div className={r.p99 > 20 ? "bad" : ""}><dt>p99</dt><dd>{r.p99} ms</dd></div>
              <div><dt>nr_periods</dt><dd>{r.periods}</dd></div>
              <div className={r.throttled ? "bad" : ""}><dt>nr_throttled</dt><dd>{r.throttled}</dd></div>
              <div className={r.stallMs ? "bad" : ""}><dt>Time stopped</dt><dd>{r.stallMs} ms</dd></div>
              <div><dt>Rebuild takes</dt><dd>{r.refreshMs} ms</dd></div>
            </dl>
            {c.limit > 0 && <p className="cqt-small">cpu.max is <code>{q * 1000} {c.period * 1000}</code>: {q} ms of CPU time per {c.period} ms. {early ? `${c.threads} threads can spend it in ${Math.round((10 * q) / c.threads) / 10} ms.` : `${c.threads} thread${c.threads > 1 ? "s" : ""} cannot spend it early.`}</p>}
          </div>

          {st.seen.length > 1 && (
            <div className="pg-card">
              <span className="label">Your runs</span>
              <table className="cqt-runs">
                <thead><tr><th>Setup</th><th>Avg CPU</th><th>Throttled</th><th>p99</th></tr></thead>
                <tbody>{st.seen.slice(0, 6).map((o) => <tr key={describe(o.config) + o.config.burst} className={o === r ? "on" : ""}><td>{describe(o.config)}</td><td>{o.used.toFixed(2)}</td><td>{o.throttled}</td><td className={o.p99 > 20 ? "bad" : ""}>{o.p99} ms</td></tr>)}</tbody>
              </table>
            </div>
          )}

          <div className="pg-card">
            <span className="label">Challenges</span>
            <ol className="cqt-ch">
              {CHALLENGES.map((ch) => { const ok = st.seen.some(ch.met); return <li key={ch.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{ch.text}</li>; })}
            </ol>
          </div>
        </>
      )}

      <div className="pg-result" aria-live="polite">
        <span className="label">Your numbers</span>
        <p>
          {!st.ran ? "Nothing has run yet." : `${describe(c)}: ${r.used.toFixed(2)} CPU on average, p99 ${r.p99} ms, throttled in ${r.throttled} of ${r.periods} periods.${base && base !== r ? ` With 2 CPUs and 8 threads it was ${base.p99} ms, at the same average.` : ""}`}
        </p>
        <p className="pg-takeaway">
          {!st.ran
            ? "The average is low, the node is idle. Run it and see whether that protects the requests."
            : c.limit === 0
              ? "The same work on the same node, and nobody waits. The hardware was never short of CPU; the limit was the only thing stopping the threads."
              : r.throttled === 0 && !early
                ? `With ${c.threads} thread${c.threads > 1 ? "s" : ""} under a limit of ${limitName(c.limit)}, the quota lasts the whole period, so the kernel never stops anything. The rebuild takes ${r.refreshMs} ms${c.threads <= 2 ? ", longer than with more threads, and no request pays for it" : ""}.`
                : r.throttled === 0
                  ? "The quota covers the whole rebuild, so the threads finish before it runs out."
                  : `The average hid it: the quota is per ${c.period} ms, ${c.threads} threads spent it early, and every request that arrived afterwards waited for a refill.`}
        </p>
      </div>

      <PgSources links={[
        { title: "Dan Luu and David Mackey, The container throttling problem", href: "https://danluu.com/cgroup-throttling/" },
        { title: "Linux kernel documentation, CFS bandwidth control", href: "https://docs.kernel.org/scheduler/sched-bwc.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.cqt-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.cqt-chart text { font-family: var(--f-code); font-size: 10px; fill: var(--ink-2); }
.cqt-chart text.cqt-stop { fill: var(--pain); font-size: 12px; }
.cqt-band { fill: var(--pain-bg); }
.cqt-period { stroke: var(--line); stroke-dasharray: 3 3; }
.cqt-axis { stroke: var(--line); }
.cqt-run { fill: var(--accent); background: var(--accent); }
.cqt-quota { fill: var(--ink-2); background: var(--ink-2); opacity: .55; }
.cqt-ok { fill: var(--good); background: var(--good); }
.cqt-bad { fill: var(--pain); background: var(--pain); }
.cqt-row { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 6px 10px; align-items: center; }
.cqt-row .pg-choice { justify-self: start; }
.cqt-k, .cqt-legend { font-family: var(--f-code); font-size: .64rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); }
.cqt-legend { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.cqt-legend i { width: 10px; height: 10px; display: inline-block; margin-left: 8px; }
.cqt-legend i:first-child { margin-left: 0; }
.cqt-small { margin: 0; font-size: .88rem; color: var(--ink-2); }
.cqt-runs { width: 100%; border-collapse: collapse; font-size: .84rem; }
.cqt-runs th, .cqt-runs td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.cqt-runs th:first-child, .cqt-runs td:first-child { text-align: left; }
.cqt-runs th { font-family: var(--f-code); font-size: .58rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.cqt-runs tr.on td { background: var(--hl); }
.cqt-runs td.bad { color: var(--pain); font-weight: 700; }
.cqt-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.cqt-ch li.done { color: var(--good); }
@media (max-width: 560px) { .cqt-row { grid-template-columns: 1fr; } .cqt-runs { font-size: .72rem; } .cqt-chart text { font-size: 13px; } }
`;
