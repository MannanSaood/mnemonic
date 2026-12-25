"use client";
import { useMemo } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { PODS, RUNS, allWarm, average, enough, firstHits, harmonic, init, logFactorial, manyRuns, step, stirling } from "./model";

const int = (n: number) => Math.round(n).toLocaleString("en-US");
/** e to the power x, written as a power of ten. */
const power = (x: number) => { const t = x / Math.LN10, e = Math.floor(t); return `${(10 ** (t - e)).toFixed(2)} · 10^${e}`; };

export default function ColdPodsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const n = st.pods, hits = useMemo(() => firstHits(n, st.seed), [n, st.seed]), runs = useMemo(() => manyRuns(n), [n]);
  const last = allWarm(n, st.seed), cold = hits.filter((h) => h > st.sent).length;
  const half = [...hits].sort((a, b) => a - b)[n / 2 - 1 | 0];
  const bins = new Array<number>(24).fill(0);
  for (const r of runs) bins[Math.min(23, Math.floor(r / (n / 2)))]++;
  const top = Math.max(...bins), x = (requests: number) => 10 + (340 * Math.min(12, requests / n)) / 12;
  return (
    <PgFrame title="Wait for the last cold pod" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A service has 100 fresh pods. The load balancer sends each request to a random one. A pod is warm after its first request. How many requests does it take on average until all 100 are warm?"
        options={[{ value: "n", label: "About 100" }, { value: "2n", label: "About 200" }, { value: "5n", label: "About 500" }, { value: "nn", label: "About 10,000" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="5n"
        explain="The average is 519. When only one pod is still cold, each request finds it with a chance of 1 in 100. So the last pod alone takes 100 requests on average."
      />

      <div className="pg-card">
        <label className="mhn-range"><span>Pods: {n}</span><input type="range" min={0} max={PODS.length - 1} value={PODS.indexOf(n)} onChange={(e) => dispatch({ type: "pods", value: PODS[Number(e.target.value)] })} /></label>
        <label className="mhn-range"><span>Requests sent: {int(st.sent)}</span><input type="range" min={0} max={Math.max(last, 6 * n)} value={st.sent} onChange={(e) => dispatch({ type: "send", value: Number(e.target.value) })} /></label>
        <div className="mhn-pods" role="img" aria-label={`${n - cold} of ${n} pods are warm`}>{hits.map((h, i) => <i key={i} className={h <= st.sent ? "warm" : ""} />)}</div>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "send", value: n })}>As many as pods</PgButton>
          <PgButton onClick={() => dispatch({ type: "send", value: 2 * n })}>Twice as many</PgButton>
          <PgButton primary onClick={() => dispatch({ type: "send", value: last })}>Until the last one is warm</PgButton>
          <PgButton onClick={() => dispatch({ type: "again" })}>New run</PgButton>
        </div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">This run</span>
        <p>After {int(st.sent)} requests, {n - cold} pods are warm and {cold} are cold.{cold > 0 && st.sent > 0 ? ` The next new one takes ${int(n / cold)} request${Math.round(n / cold) === 1 ? "" : "s"} on average.` : ""}</p>
        {cold === 0 && <p className="pg-takeaway">Half of the pods were warm after {int(half)} requests. The other half took {int(last - half)} more.</p>}
      </div>

      {st.revealed && <div className="pg-card">
        <span className="label">{RUNS} runs with {n} pods: requests until all were warm</span>
        <svg className="mhn-hist" viewBox="0 0 360 128" role="img" aria-label={`The average of the runs is ${int(runs.reduce((a, b) => a + b) / RUNS)}`}>
          {bins.map((b, i) => <rect key={i} x={10 + i * (340 / 24)} width={340 / 24 - 1.5} y={100 - (80 * b) / top} height={(80 * b) / top} />)}
          <line x1={x(average(n))} x2={x(average(n))} y1="14" y2="100" /><text x={x(average(n)) + 4} y="20">n · H = {int(average(n))}</text>
          {[0, 3, 6, 9, 12].map((k) => <text key={k} x={10 + (340 * k) / 12} y="116" textAnchor={k === 0 ? "start" : k === 12 ? "end" : "middle"}>{int(k * n)}</text>)}
        </svg>
        <p>The average of these runs is {int(runs.reduce((a, b) => a + b) / RUNS)}. The formula gives {n} · {harmonic(n).toFixed(2)} = {int(average(n))}. To leave no pod cold in 99 of 100 deployments, send {int(enough(n, 0.01))}.</p>
      </div>}

      <div className="pg-card">
        <span className="label">All warm with no request to spare</span>
        <p>With exactly as many requests as pods, each one must hit a different pod. The chance is n! / nⁿ.</p>
        <label className="mhn-range"><span>Pods and requests: {st.n}</span><input type="range" min={1} max={100} value={st.n} onChange={(e) => dispatch({ type: "n", value: Number(e.target.value) })} /></label>
        <dl className="mhn-facts">
          <div><dt>{st.n}! exactly</dt><dd>{power(logFactorial(st.n))}</dd></div>
          <div><dt>by Stirling</dt><dd>{power(stirling(st.n))}</dd></div>
          <div><dt>Stirling is too small by</dt><dd>{(100 * (1 - Math.exp(stirling(st.n) - logFactorial(st.n)))).toFixed(2)}%</dd></div>
          <div><dt>chance</dt><dd>{st.n < 6 ? `${(100 * Math.exp(logFactorial(st.n) - st.n * Math.log(st.n))).toFixed(1)}%` : power(logFactorial(st.n) - st.n * Math.log(st.n))}</dd></div>
        </dl>
      </div>

      <PgSources links={[
        { title: "Coupon collector's problem", href: "https://en.wikipedia.org/wiki/Coupon_collector%27s_problem" },
        { title: "Stirling's approximation", href: "https://en.wikipedia.org/wiki/Stirling%27s_approximation" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.mhn-range { display: grid; gap: 2px; margin: 8px 0; font-size: .86rem; }
.mhn-range input { width: 100%; accent-color: var(--accent); }
.mhn-pods { display: grid; grid-template-columns: repeat(auto-fill, minmax(12px, 1fr)); gap: 3px; margin: 8px 0; }
.mhn-pods i { display: block; height: 12px; border: 1px solid var(--pain); background: var(--pain-bg); }
.mhn-pods .warm { border-color: var(--good); background: var(--good); }
.mhn-hist { display: block; width: 100%; height: auto; margin: 6px 0; }
.mhn-hist rect { fill: var(--accent); opacity: .7; } .mhn-hist line { stroke: var(--ink); stroke-dasharray: 5 4; }
.mhn-hist text { fill: var(--ink); font-size: 9.5px; font-family: var(--f-code); }
.mhn-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; margin: 8px 0 0; }
.mhn-facts div { border: 1px solid var(--line); padding: 6px 8px; }
.mhn-facts dt { font-size: .74rem; color: var(--ink-2); } .mhn-facts dd { margin: 0; font-family: var(--f-code); font-size: .84rem; }
`;
