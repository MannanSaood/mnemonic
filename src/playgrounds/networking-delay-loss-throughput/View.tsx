"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CASES, FIXES, LIMITS, QUEUES, RATES, SIZES, bdp, bestFix, init, largest, parts, saved, step, withFix,
  type Case, type Fix, type Path,
} from "./model";

const time = (ms: number) => ms >= 10_000 ? `${(ms / 1000).toFixed(1)} s` : ms >= 1_000 ? `${(ms / 1000).toFixed(2)} s` : ms >= 10 ? `${Math.round(ms)} ms` : ms >= 1 ? `${ms.toFixed(1)} ms` : ms === 0 ? "0 ms" : ms < 0.01 ? "under 0.01 ms" : `${ms.toFixed(2)} ms`;
const bytes = (b: number) => b >= 1e6 ? `${Math.round(b / 1e4) / 100} MB` : b >= 1e3 ? `${Math.round(b / 100) / 10} KB` : `${Math.round(b)} B`;
const rate = (r: number) => r >= 1000 ? `${r / 1000} Gbit/s` : `${r} Mbit/s`;
const share = (x: number) => x > 0 && x < 0.01 ? "under 1%" : x < 1 && x > 0.99 ? "over 99%" : `${Math.round(x * 100)}%`;

const FIX: Record<Fix, { label: string; did: string }> = {
  none: { label: "No change", did: "" },
  rate: { label: "10× faster link", did: "The faster link" },
  batch: { label: "One call for everything", did: "One call instead of many" },
  closer: { label: "Halve the distance", did: "Halving the distance" },
  queue: { label: "Empty the queue", did: "Emptying the queue" },
};
const PART = { distance: "distance", sending: "sending", queue: "the queue" } as const;

/**
 * Time runs to the right. The upper line is the client, the lower line the server. The slope of a
 * band is distance, its thickness is size divided by rate, the flat block is the wait in a queue.
 */
function Picture({ p, scale, label }: { p: Path; scale: number; label: string }) {
  const W = 480, H = 74, top = 8, bottom = H - 10;
  const x = (ms: number) => 2 + (ms / scale) * (W - 4);
  const one = parts({ ...p, calls: 1 });
  const t = parts(p);
  return (
    <figure className="ndt-fig">
      <figcaption><span className="label">{label}</span><b>{time(t.total)}</b></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${time(t.total)} in total. Distance ${time(t.distance)}, sending ${time(t.sending)}, queue ${time(t.queue)}.`}>
        <line x1={0} x2={W} y1={top} y2={top} className="ndt-host" />
        <line x1={0} x2={W} y1={bottom} y2={bottom} className="ndt-host" />
        {Array.from({ length: p.calls }, (_, i) => {
          const t0 = i * one.total, there = t0 + p.rtt / 2, out = there + one.queue, end = out + one.sending;
          return (
            <g key={i}>
              <line x1={x(t0)} y1={top} x2={x(there)} y2={bottom} className="ndt-ask" />
              {one.queue > 0 && <rect x={x(there)} y={bottom - 9} width={Math.max(1, x(out) - x(there))} height={9} className="ndt-q" />}
              <polygon points={`${x(out)},${bottom} ${x(end)},${bottom} ${x(end + p.rtt / 2)},${top} ${x(out + p.rtt / 2)},${top}`} className="ndt-reply" />
            </g>
          );
        })}
      </svg>
      <div className="ndt-bar" aria-hidden="true">
        {(["distance", "sending", "queue"] as const).map((k) => t[k] > 0 && <i key={k} className={k} style={{ width: `${(t[k] / scale) * 100}%` }} />)}
      </div>
    </figure>
  );
}

function Slider({ label, value, list, onChange }: { label: string; value: number; list: number[]; onChange: (v: number) => void }) {
  return (
    <label className="ndt-range">
      <span>{label}</span>
      <input type="range" min={0} max={list.length - 1} step={1} value={Math.max(0, list.indexOf(value))} aria-valuetext={label} onChange={(e) => onChange(list[Number(e.target.value)])} />
    </label>
  );
}

export default function DelayPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const { path: p, fix } = s;
  const now = parts(p), next = withFix(p, fix), after = parts(next);
  const big = largest(p), best = bestFix(p), won = saved(p, fix);

  return (
    <PgFrame title="Where the time goes" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="An order page makes 12 small calls, one after another, to a stock service. A round trip takes 80 ms and the link carries 100 Mbit/s. You buy a link that is ten times faster. How much faster is the page?"
        options={[{ value: "ten", label: "About ten times" }, { value: "two", label: "About twice" }, { value: "hardly", label: "You cannot notice" }]}
        value={s.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={s.revealed}
        answer="hardly"
        explain="The 12 replies need about 1 ms of sending in total. The other 960 ms are 12 trips there and back, and a faster link does not shorten the trip."
      />

      <div className="pg-card">
        <span className="label">Pick a slow request</span>
        <PgChoice<Case> label="Slow request" value={s.which}
          options={[{ value: "orders", label: "Order page, 12 calls" }, { value: "backup", label: "500 MB backup" }, { value: "shared", label: "Small call behind a backup" }, ...(s.which === "own" ? [{ value: "own" as const, label: "Your own" }] : [])]}
          onChange={(v) => v !== "own" && dispatch({ type: "case", which: v })} />
        <Picture p={p} scale={now.total} label="Now" />
        {fix !== "none" && <Picture p={next} scale={now.total} label={FIX[fix].label} />}
        <p className="ndt-key"><i className="distance" /> distance {time(now.distance)} <i className="sending" /> size ÷ rate {time(now.sending)} <i className="queue" /> queue {time(now.queue)}</p>
      </div>

      <div className="pg-card">
        <span className="label">Spend money on one fix</span>
        <div className="pg-actions">
          {FIXES.map((f) => <PgButton key={f} primary={fix === f} onClick={() => dispatch({ type: "fix", fix: fix === f ? "none" : f })}>{FIX[f].label}</PgButton>)}
        </div>
        <p className={"ndt-note" + (fix !== "none" && won / now.total < 0.1 ? " bad" : "")} aria-live="polite">
          {fix === "none" ? `Most of this time is ${PART[big]}. Which fix shortens that part?`
            : won <= 1e-6 ? `${FIX[fix].did} saves nothing here.`
            : `${FIX[fix].did} saves ${time(won)} of ${time(now.total)}, which is ${share(won / now.total)}.${fix === "rate" && p.queued > 0 ? " The bytes in the queue leave faster too." : ""}`}
        </p>
      </div>

      <details className="pg-card ndt-own">
        <summary>Use your own numbers</summary>
        <label className="ndt-range"><span>{p.calls} {p.calls === 1 ? "call" : "calls, one after another"}</span>
          <input type="range" min={LIMITS.calls[0]} max={LIMITS.calls[1]} value={p.calls} onChange={(e) => dispatch({ type: "set", key: "calls", value: Number(e.target.value) })} /></label>
        <label className="ndt-range"><span>{p.rtt} ms round trip</span>
          <input type="range" min={LIMITS.rtt[0]} max={LIMITS.rtt[1]} value={p.rtt} onChange={(e) => dispatch({ type: "set", key: "rtt", value: Number(e.target.value) })} /></label>
        <Slider label={`${bytes(p.size)} in each reply`} value={p.size} list={SIZES} onChange={(v) => dispatch({ type: "set", key: "size", value: v })} />
        <Slider label={`${rate(p.rate)} on the slowest link`} value={p.rate} list={RATES} onChange={(v) => dispatch({ type: "set", key: "rate", value: v })} />
        <Slider label={`${bytes(p.queued)} already queued there`} value={p.queued} list={QUEUES} onChange={(v) => dispatch({ type: "set", key: "queued", value: v })} />
      </details>

      {s.tried.length > 0 && (
        <div className="pg-result">
          <span className="label">What your money bought</span>
          <p>
            {p.calls === 1 ? "This request takes" : `These ${p.calls} calls take`} {time(now.total)}, and {share(now[big] / now.total)} of it is {PART[big]}.{" "}
            {fix !== "none" && `With "${FIX[fix].label}" it takes ${time(after.total)}. `}
            {s.tried.includes(best) ? `You found the best of the four: "${FIX[best].label}" saves ${time(saved(p, best))}.` : "One of the other fixes saves more. Try them."}
          </p>
          <p className="pg-takeaway">Find the largest part first. Bandwidth shortens the sending and drains queues. Only fewer or shorter trips shorten the distance.</p>
          {s.which !== "orders" && <p className="pg-note">This path holds {bytes(bdp(p))} in flight when it is full. A sender with a smaller window is slower than shown here.</p>}
        </div>
      )}

      <PgSources links={[
        { title: "the TU Berlin animation of transmission and propagation delay", href: "https://www.tkn.tu-berlin.de/teaching/rn/animations/propagation/" },
        { title: "Ilya Grigorik's primer on latency and bandwidth", href: "https://hpbn.co/primer-on-latency-and-bandwidth/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ndt-fig { margin: 0; display: grid; gap: 3px; }
.ndt-fig figcaption { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
.ndt-fig figcaption b { font-family: var(--f-code); font-size: .9rem; font-variant-numeric: tabular-nums; }
.ndt-fig svg { width: 100%; height: auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.ndt-host { stroke: var(--line); stroke-width: 2; }
.ndt-ask { stroke: var(--ink-2); stroke-width: 1.2; }
.ndt-reply { fill: var(--accent); stroke: var(--accent); stroke-width: 1.2; }
.ndt-q { fill: var(--pain); }
.ndt-bar { display: flex; height: 10px; border: 1px solid var(--line); background: var(--surface); }
.ndt-bar i { display: block; height: 100%; }
.ndt-bar .distance, .ndt-key .distance { background: var(--ink-2); }
.ndt-bar .sending, .ndt-key .sending { background: var(--accent); }
.ndt-bar .queue, .ndt-key .queue { background: var(--pain); }
.ndt-key { margin: 0; font-size: .85rem; color: var(--ink-2); }
.ndt-key i { display: inline-block; width: 12px; height: 9px; margin: 0 2px 0 8px; }
.ndt-key i:first-child { margin-left: 0; }
.ndt-note { margin: 0; padding: 6px 10px; border-left: 3px solid var(--accent); font-size: .95rem; min-height: 3em; }
.ndt-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.ndt-own summary { cursor: pointer; font-size: .95rem; }
.ndt-own[open] summary { margin-bottom: 8px; }
.ndt-range { display: grid; gap: 2px; font-size: .92rem; }
.ndt-range input { width: 100%; accent-color: var(--accent); }
`;
