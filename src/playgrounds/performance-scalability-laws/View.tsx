"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, BUY, DESIGNS, MAX_N, NEED, SIZES, START_N, fit, init, peakOf, peakRange, pointsOf, split, step, testCost, truth, usl,
  type Design, type Fit, type Guess, type State,
} from "./model";

const num = (x: number) => (Math.round(x / 10) * 10).toLocaleString("en-US");
const pct = (x: number) => `${Math.round(x * 100)}%`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "23000", label: "About 23,000 a second" }, { value: "14000", label: "About 14,000" }, { value: "5700", label: "About 5,700" },
];

const W = 600, H = 270, L = 52, R = 10, T = 14, B = 30;

function Chart({ st, f }: { st: State; f: Fit | null }) {
  const top = DESIGNS[st.design].beta > 0 ? 12000 : 45000;
  const x = (n: number) => L + (n / MAX_N) * (W - L - R);
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const path = (fn: (n: number) => number) => Array.from({ length: MAX_N * 2 - 1 }, (_, i) => 1 + i / 2).map((n, i) => `${i ? "L" : "M"}${x(n).toFixed(1)} ${y(fn(n)).toFixed(1)}`).join("");
  const pts = pointsOf(st), bought = st.bought.filter((b) => b.design === st.design);
  const last = pts[pts.length - 1];
  const peak = f?.peak && f.peak <= MAX_N ? f.peak : null;
  const ticks = [0, top / 3, (2 * top) / 3, top];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="psl-chart" role="img"
      aria-label={`Throughput against nodes. ${pts.map((p) => `${p.n} nodes: ${num(p.x)}`).join(", ")}. ${f ? (f.peak ? `The fitted curve peaks near ${Math.round(f.peak)} nodes.` : "The fitted curve has no peak.") : "Not enough tests for a curve."}`}>
      <defs><clipPath id="psl-clip"><rect x={L} y={T} width={W - L - R} height={H - T - B} /></clipPath></defs>
      {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="psl-grid" /><text x={L - 5} y={y(t) + 4} textAnchor="end">{t / 1000}k</text></g>)}
      {[1, 8, 16, 24, 32, 48].map((n) => <text key={n} x={x(n)} y={H - 14} textAnchor="middle">{n}</text>)}
      <text x={W - R} y={H - 2} textAnchor="end">nodes</text>
      <line x1={L} x2={W - R} y1={y(NEED)} y2={y(NEED)} className="psl-need" />
      <text x={W - R} y={y(NEED) - 4} textAnchor="end">needed {num(NEED)}/s</text>
      <g clipPath="url(#psl-clip)">
        <line x1={x(0)} y1={y(0)} x2={x(MAX_N)} y2={y((last.x / last.n) * MAX_N)} className="psl-straight" />
        {f && <path d={path((n) => usl(n, f.lambda, f.alpha, f.beta))} className="psl-fit" />}
      </g>
      {peak && f && <g><line x1={x(peak)} x2={x(peak)} y1={y(usl(peak, f.lambda, f.alpha, f.beta))} y2={y(0)} className="psl-peak" /><text x={x(peak) + 4} y={y(0) - 6} className="strong">peak {Math.round(peak)}</text></g>}
      {pts.map((p) => <circle key={p.n} cx={x(p.n)} cy={y(p.x)} r={5} className="psl-dot" />)}
      {bought.map((b) => <rect key={b.n} x={x(b.n) - 5} y={y(truth(b.design, b.n)) - 5} width={10} height={10} className="psl-buy" />)}
    </svg>
  );
}

function Shares({ design, n }: { design: Design; n: number }) {
  const s = split(design, n);
  return (
    <div className="psl-share">
      <span>{n} nodes</span>
      <div className="psl-bar" role="img" aria-label={`${n} nodes: ${pct(s.work)} own work, ${pct(s.wait)} waiting for a turn, ${pct(s.agree)} telling peers`}>
        <i className="psl-work" style={{ width: pct(s.work) }} /><i className="psl-wait" style={{ width: pct(s.wait) }} /><i className="psl-agree" style={{ width: pct(s.agree) }} />
      </div>
      <span>{pct(s.work)} work</span>
    </div>
  );
}

export default function ScalabilityLaws() {
  const { state: st, dispatch } = useModel(step, init);
  const pts = pointsOf(st), f = fit(pts), range = peakRange(pts);
  const buy = st.bought[0] ?? null;
  const d = DESIGNS[st.design], realPeak = peakOf(d.alpha, d.beta);
  const best = buy ? Math.max(...BUY.map((n) => truth(buy.design, n))) : 0;
  const told = f && buy && buy.design === st.design ? usl(buy.n, f.lambda, f.alpha, f.beta) : null;

  return (
    <PgFrame title="Find the peak before you buy" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A quota service runs on <b>{START_N} nodes</b> and serves <b>{num(truth("asis", START_N))} requests a second</b>. To check a quota, a node takes a cluster-wide
        turn and, before giving it up, tells every other node the new count. The sale needs {num(NEED)} a second.
      </p>

      <PgPredict<Guess>
        question="Someone proposes 32 nodes, four times as many. How much will they serve?"
        options={GUESSES} value={st.guess} onChange={(v) => dispatch({ type: "guess", value: v })}
        revealed={st.bought.some((b) => b.n === 32 && b.design === "asis")} answer={ANSWER}
        explain="Each turn now includes telling 31 peers instead of 7, and up to 31 nodes queue for it. That cost grows with the square of the node count, so 32 nodes serve less than 8 did."
      />

      <div className="pg-card">
        <span className="label">1 · Load test some sizes (tap to add or remove)</span>
        <div className="pg-actions">
          {SIZES.map((n) => <button key={n} className={"pg-btn" + (st.tested.includes(n) ? " primary" : "")} aria-pressed={st.tested.includes(n)} onClick={() => dispatch({ type: "test", n })}>{n}</button>)}
        </div>
        <Chart st={st} f={f} />
        <div className="psl-legend"><i className="psl-dotk" />your test<i className="psl-fitk" />fitted curve<i className="psl-straightk" />straight line<i className="psl-buyk" />after buying</div>
        <p className="psl-small" aria-live="polite">
          {!f ? `${pts.length} of 3 sizes. The curve has three unknowns, so it needs three tests.`
            : `Forecast: ${f.peak ? `best near ${Math.round(f.peak)} nodes, ${num(usl(f.peak, f.lambda, f.alpha, f.beta))} a second` : `no peak found, ${num(usl(32, f.lambda, f.alpha, f.beta))} a second on 32 nodes`}. ${range && range.low < Infinity ? `If each test is off by 2%, the peak could be ${range.high === null ? `anywhere above ${Math.round(range.low)}` : `anywhere from ${Math.round(range.low)} to ${Math.round(range.high)}`}.` : "No peak shows up even if each test is off by 2%."} The tests used ${testCost(st)} nodes.`}
        </p>
      </div>

      <div className="pg-card">
        <span className="label">2 · Buy, and see what production does</span>
        <div className="pg-actions">{BUY.map((n) => <PgButton key={n} primary={buy?.n === n && buy.design === st.design} onClick={() => dispatch({ type: "buy", n })}>{n} nodes</PgButton>)}</div>
        {buy && <><p className="psl-verdict" aria-live="polite"><b>{buy.n} nodes, {DESIGNS[buy.design].label}: {num(truth(buy.design, buy.n))} a second.</b>{truth(buy.design, buy.n) >= NEED ? " Enough for the sale." : ` ${num(NEED - truth(buy.design, buy.n))} short.`}</p>
          <Shares design={buy.design} n={START_N} />{buy.n !== START_N && <Shares design={buy.design} n={buy.n} />}
          <div className="psl-legend"><i className="psl-work" />own work<i className="psl-wait" />waiting for a turn<i className="psl-agree" />telling peers</div></>}
      </div>

      {st.bought.length > 0 && (
        <div className="pg-card">
          <span className="label">3 · Change the design, then test and buy again</span>
          <PgChoice<Design> label="Design" value={st.design} onChange={(v) => dispatch({ type: "design", value: v })}
            options={(Object.keys(DESIGNS) as Design[]).map((k) => ({ value: k, label: DESIGNS[k].label }))} />
          <p className="psl-small" aria-live="polite">{st.design === "asis" ? "One turn at a time, and the turn includes a message to every peer."
            : st.design === "quick" ? "The queue moves faster and each turn still tells every peer. Look where the peak goes."
              : st.design === "silent" ? "Peers read the count when they need it. Nodes still take turns, so the curve flattens and never falls."
                : "A node reserves 500 requests in one turn and then answers alone. Little waiting, nothing to announce."}
            {` True peak: ${realPeak ? `${Math.round(realPeak)} nodes` : "none"}.`}</p>
        </div>
      )}

      <div className="pg-result" aria-live="polite">
        <span className="label">Your numbers</span>
        <p>{!buy ? `${pts.length} size${pts.length > 1 ? "s" : ""} tested, nothing bought yet.`
          : `${buy.n} nodes (${DESIGNS[buy.design].label}) serve ${num(truth(buy.design, buy.n))} a second, against ${num(truth(buy.design, START_N))} on ${START_N}.${told ? ` Your curve said ${num(told)}.` : ""}`}</p>
        <p className="pg-takeaway">{!buy ? "Test at least three sizes, then buy."
          : DESIGNS[buy.design].beta > 0
            ? `${truth(buy.design, buy.n) < truth(buy.design, START_N) ? "You paid more and got less. " : ""}This design never passes ${num(best)} a second, whatever you buy. Agreeing with every peer makes each extra node slow the others down, so change the design before the node count.`
            : "With nothing to announce, extra nodes no longer slow the others down. What is left is the wait for a turn, and that only limits the gain."}</p>
      </div>

      <PgSources links={[
        { title: "Neil Gunther, How to Quantify Scalability", href: "http://www.perfdynamics.com/Manifesto/USLscalability.html" },
        { title: "Coda Hale, usl-rs", href: "https://github.com/codahale/usl-rs" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.psl-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.psl-chart text { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); }
.psl-chart text.strong { fill: var(--ink); font-weight: 700; }
.psl-grid { stroke: var(--line); }
.psl-need { stroke: var(--good); stroke-dasharray: 6 4; }
.psl-straight { stroke: var(--ink-2); stroke-dasharray: 2 4; }
.psl-fit { fill: none; stroke: var(--accent); stroke-width: 2.5; }
.psl-peak { stroke: var(--accent); stroke-dasharray: 3 3; }
.psl-dot { fill: var(--accent); stroke: var(--surface); stroke-width: 1.5; }
.psl-buy { fill: var(--pain); stroke: var(--surface); stroke-width: 1.5; }
.psl-legend { display: flex; flex-wrap: wrap; gap: 4px 6px; align-items: center; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.psl-legend i { width: 12px; height: 10px; display: inline-block; margin-left: 8px; }
.psl-legend i:first-child { margin-left: 0; }
.psl-legend .psl-dotk { background: var(--accent); border-radius: 50%; width: 10px; }
.psl-legend .psl-fitk { height: 0; border-top: 3px solid var(--accent); }
.psl-legend .psl-straightk { height: 0; border-top: 2px dotted var(--ink-2); }
.psl-legend .psl-buyk { background: var(--pain); width: 10px; }
.psl-small, .psl-verdict { margin: 0; font-size: .92rem; }
.psl-small { color: var(--ink-2); }
.psl-share { display: grid; grid-template-columns: 5.4em minmax(0, 1fr) 5.4em; gap: 8px; align-items: center; font-family: var(--f-code); font-size: .74rem; }
.psl-bar { display: flex; height: 16px; border: 1px solid var(--line); }
.psl-bar i { display: block; height: 100%; }
.psl-work { background: var(--accent); }
.psl-wait { background: var(--ink-2); opacity: .55; }
.psl-agree { background: var(--pain); }
@media (max-width: 560px) { .psl-chart text { font-size: 15px; } .psl-share { grid-template-columns: 4.8em minmax(0, 1fr) 4.8em; } }
`;
