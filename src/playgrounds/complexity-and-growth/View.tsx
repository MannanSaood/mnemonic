"use client";
import { useEffect, useState } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CAP_FAST, CAP_QUADRATIC, CHALLENGES, GROWTH_LABEL, NS_PER_STEP, SIZES, START, VERSIONS, WINDOW_S,
  duration, fits, init, revealed, sizeOf, step, summary, table,
  type Cost, type Dedupe, type State, type Table, type Version,
} from "./model";

const n0 = (x: number) => Math.round(x).toLocaleString("en");
const big = (x: number) => (x < 1e6 ? n0(x) : x < 1e9 ? `${(x / 1e6).toPrecision(3)} million` : x < 1e12 ? `${(x / 1e9).toPrecision(3)} billion` : `${(x / 1e12).toPrecision(3)} trillion`);
const short = (n: number) => (n >= 1e6 ? `${n / 1e6}M` : n >= 1e3 ? `${n / 1e3}k` : String(n));
const TONE: Record<Version, string> = { scan: "cg-scan", sort: "cg-sort", index: "cg-index" };

const DEDUPE: { value: Dedupe; label: string; note: string }[] = [
  { value: "set", label: "a set: seen.add(id)", note: "one hash-table check per delivery" },
  { value: "list", label: "Break it: a list, id in seen", note: "compares against every id kept so far" },
];

/** Log-log chart: seconds against payments, one line per version, the batch window across. */
function Chart({ tab, st }: { tab: Table; st: State }) {
  const W = 340, H = 210, L = 40, R = 46, T = 8, B = 22;
  const x = (n: number) => L + ((Math.log10(n) - 2) / 5) * (W - L - R);
  const y = (s: number) => T + ((6 - Math.log10(Math.max(s, 1e-6))) / 12) * (H - T - B);
  const cur = sizeOf(st);
  const yTicks: [number, string][] = [[1e-6, "1µs"], [1e-3, "1ms"], [1, "1s"], [86400, "1d"]];
  const label = VERSIONS.map((v) => {
    const c = tab.rows[v.id][st.sizeIdx];
    return `${v.label} ${duration(c.seconds)}`;
  }).join(", ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="cg-chart" role="img"
      aria-label={`Run time against payments, both on log scales. At ${n0(cur)} payments: ${label}. The one-hour window is ${duration(WINDOW_S)}.`}>
      {[100, 1e3, 1e4, 1e5, 1e6, 1e7].map((n) => (
        <g key={n}>
          <line x1={x(n)} x2={x(n)} y1={T} y2={H - B} className="cg-grid" />
          <text x={x(n)} y={H - 8} textAnchor="middle" className="cg-ax">{short(n)}</text>
        </g>
      ))}
      {yTicks.map(([s, t]) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(s)} y2={y(s)} className="cg-grid" />
          <text x={L - 4} y={y(s) + 3} textAnchor="end" className="cg-ax">{t}</text>
        </g>
      ))}
      <line x1={L} x2={W - R} y1={y(WINDOW_S)} y2={y(WINDOW_S)} className="cg-window" />
      <text x={L + 2} y={y(WINDOW_S) - 4} className="cg-ax cg-wtext">1 h batch window</text>
      <line x1={x(cur)} x2={x(cur)} y1={T} y2={H - B} className="cg-now" />
      {VERSIONS.map((v) => {
        const pts = tab.rows[v.id];
        const d = pts.map((c, i) => `${i ? "L" : "M"}${x(c.n).toFixed(1)},${y(c.seconds).toFixed(1)}`).join(" ");
        const last = pts[pts.length - 1];
        return (
          <g key={v.id} className={TONE[v.id]}>
            <path d={d} className="cg-line" />
            {pts.map((c) => (
              <circle key={c.n} cx={x(c.n)} cy={y(c.seconds)} r={c.n === cur ? 4 : 2.4} className={c.measured ? "cg-pt" : "cg-pt proj"} />
            ))}
            <text x={W - R + 4} y={Math.min(H - B, Math.max(T + 6, y(last.seconds) + 3))} className="cg-ax cg-end">{GROWTH_LABEL[last.growth]}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Row({ c, label, how }: { c: Cost; label: string; how: string }) {
  const ok = fits(c);
  const share = c.steps ? c.passes[0].steps / c.steps : 0;
  return (
    <li className={`cg-row ${TONE[c.version]}`}>
      <header>
        <h4><i className="cg-key" aria-hidden="true" />{label} <span className="cg-class">{GROWTH_LABEL[c.growth]}</span></h4>
        <span className={"pg-status" + (ok ? " done" : "")}>{ok ? "inside the window" : "misses the window"}</span>
      </header>
      <p className="muted">{how}</p>
      <dl className="pg-stats cg-stats">
        <div><dt>Steps</dt><dd>{big(c.steps)}</dd></div>
        <div className={ok ? "" : "bad"}><dt>Time</dt><dd>{duration(c.seconds)}</dd></div>
        <div><dt>Counted</dt><dd>{c.measured ? "measured" : "projected"}</dd></div>
      </dl>
      <div className="cg-split" role="img" aria-label={`Dropping retries is ${(share * 100).toFixed(share < 0.01 ? 2 : 0)}% of the steps, matching ${(100 - share * 100).toFixed(0)}%.`}>
        <i className="cg-dd" style={{ width: `${share * 100}%` }} />
        <i className="cg-mt" style={{ width: `${(1 - share) * 100}%` }} />
      </div>
      <p className="cg-splitlabel">drop retries {pctOf(share)} · match {pctOf(1 - share)}</p>
    </li>
  );
}
const pctOf = (x: number) => (x > 0 && x < 0.001 ? "<0.1%" : x < 1 && x > 0.999 ? ">99.9%" : `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`);

export default function GrowthPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [tab, setTab] = useState<Table | null>(null);
  // Running the instrumented job at every measured size takes a few hundred milliseconds the
  // first time, so do it after the first paint. Later runs come from the model's cache.
  useEffect(() => {
    const id = setTimeout(() => setTab(table(st.dedupe)), 30);
    return () => clearTimeout(id);
  }, [st.dedupe]);

  const n = sizeOf(st);
  const k = n / SIZES[START];
  const ready = tab && tab.mode === st.dedupe ? tab : null;
  const show = ready ?? tab;

  return (
    <PgFrame title="Will the nightly reconciliation finish?" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict
        question="Tonight the scan version matches 10,000 payments to invoices in about half a second. A marketplace launch brings ten times as many. How long will the scan version take at 100,000?"
        options={[{ value: "10x", label: "About 5 seconds" }, { value: "100x", label: "About 50 seconds" }, { value: "1000x", label: "About 8 minutes" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={revealed(st)}
        answer="100x"
        explain={<>Ten times as many payments each scan a list of invoices ten times as long: 10 × 10 = 100 times the work. The index version does ten times the work and still takes a few milliseconds. Now keep going to 1 million.</>}
      />

      <div className="pg-req">
        <span className="label">The job · payment webhooks in, matched invoices out · {NS_PER_STEP} ns per step assumed</span>
        <label className="cg-slider">
          <span>Payments tonight: <b>{n0(n)}</b> <span className="muted">({k >= 1 ? `${n0(k)}x` : `1/${n0(1 / k)}`} today)</span></span>
          <input type="range" min={0} max={SIZES.length - 1} step={1} value={st.sizeIdx}
            aria-valuetext={`${n0(n)} payments`}
            onChange={(e) => dispatch({ type: "size", idx: Number(e.target.value) })} />
          <span className="cg-scale" aria-hidden="true"><span>100</span><span>10k today</span><span>10M</span></span>
        </label>
        <div className="cg-dedupe">
          <span className="pg-place">Drop retried webhook deliveries with</span>
          <PgChoice<Dedupe> label="How retries are dropped" value={st.dedupe} options={DEDUPE}
            onChange={(v) => dispatch({ type: "dedupe", value: v })} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Run time against payments · log scales · filled dots measured, hollow dots projected</span>
        {show ? <div className={"cg-wrap" + (ready ? "" : " busy") + (reduced ? "" : " anim")}><Chart tab={show} st={st} /></div>
          : <p className="muted" aria-live="polite">Running the job at 100 to {n0(CAP_FAST)} rows…</p>}
        <p className="muted">On log scales a growth class is a straight line, and its slope is the exponent: O(n²) climbs twice as steeply as O(n). Steps are counted on generated data up to {n0(CAP_QUADRATIC)} rows for quadratic passes and {n0(CAP_FAST)} for the rest, then projected along each pass&apos;s own curve.</p>
      </div>

      {show && (
        <ul className="cg-rows" aria-live="polite">
          {VERSIONS.map((v) => <Row key={v.id} c={show.rows[v.id][st.sizeIdx]} label={v.label} how={v.how} />)}
        </ul>
      )}

      <div className="pg-req">
        <span className="label">Challenges: {CHALLENGES.filter((c) => st.done[c.id]).length} of {CHALLENGES.length}</span>
        <ul className="cg-list">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done[c.id] ? "got" : ""}><span aria-hidden="true">{st.done[c.id] ? "■" : "□"}</span> {c.text}</li>)}
        </ul>
      </div>

      {ready && (st.sizeIdx !== START || st.broke) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your night cost</span>
          <p className="pg-takeaway">{summary(st)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Accidentally Quadratic, Nelson Elhage's collection of real quadratic bugs", href: "https://accidentallyquadratic.tumblr.com/" },
        { title: "Julia Evans, Hashmaps make things fast", href: "https://jvns.ca/blog/2021/09/10/hashmaps-make-things-fast/" },
        { title: "Sergiy Bondaryev's interactive Big O guide", href: "https://sbondaryev.dev/articles/big-o-notation" },
      ]} />

      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.cg-slider { display: grid; gap: 4px; }
.cg-slider input { width: 100%; accent-color: var(--accent); }
.cg-scale { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); text-transform: uppercase; letter-spacing: .06em; }
.cg-dedupe { display: grid; gap: 4px; }
.cg-wrap.busy { opacity: .55; }
.cg-wrap.anim { transition: opacity .2s var(--ease); }
.cg-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.cg-grid { stroke: var(--grid); stroke-width: 1; }
.cg-ax { font-family: var(--f-code); font-size: 8px; fill: var(--ink-2); }
.cg-window { stroke: var(--pain); stroke-width: 1.5; stroke-dasharray: 5 3; }
.cg-wtext { fill: var(--pain); text-transform: uppercase; letter-spacing: .06em; }
.cg-now { stroke: var(--ink); stroke-width: 1; stroke-dasharray: 2 2; opacity: .6; }
.cg-line { fill: none; stroke-width: 2; }
.cg-scan { --c: var(--pain); } .cg-sort { --c: var(--ink-2); } .cg-index { --c: var(--accent); }
.cg-scan .cg-line, .cg-sort .cg-line, .cg-index .cg-line { stroke: var(--c); }
.cg-sort .cg-line { stroke-dasharray: 6 3; }
.cg-pt { fill: var(--c); stroke: var(--c); stroke-width: 1.2; }
.cg-pt.proj { fill: var(--surface); }
.cg-end { fill: var(--c); font-weight: 700; }
.cg-rows { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.cg-row { border: 1px solid var(--line); border-top: 3px solid var(--c); background: var(--bg); padding: 8px 10px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.cg-row header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 8px; }
.cg-row h4 { margin: 0; font-family: var(--f-display); font-variation-settings: "wdth" 75; font-size: 1.05rem; text-transform: uppercase; }
.cg-class { font-family: var(--f-code); font-size: .72rem; color: var(--c); text-transform: none; }
.cg-key { display: inline-block; width: 10px; height: 10px; background: var(--c); margin-right: 6px; }
.cg-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.cg-split { display: flex; height: 8px; border: 1px solid var(--line); background: var(--surface); }
.cg-split i { display: block; height: 100%; }
.cg-dd { background: var(--pain); opacity: .8; }
.cg-mt { background: var(--c); opacity: .5; }
.cg-splitlabel { margin: 0; font-family: var(--f-code); font-size: .64rem; color: var(--ink-2); text-transform: uppercase; letter-spacing: .05em; }
.cg-list { list-style: none; padding-left: 0 !important; }
.cg-list li.got { color: var(--good); }
@media (max-width: 760px) { .cg-rows { grid-template-columns: 1fr; } .cg-stats { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; } }
@media (prefers-reduced-motion: reduce) { .cg-wrap.anim { transition: none; } }
`;
