"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { DB_CONNECTIONS, MAX_PODS, POD_RPS, POOLS, SALE, SECONDS, ceiling, init, simulate, step, type Run } from "./model";

const num = (n: number) => Math.round(n).toLocaleString("en");

function SaleChart({ run }: { run: Run }) {
  const W = 600, H = 220, L = 46, T = 16, B = 160, max = 1250, bw = (W - L - 6) / SECONDS;
  const y = (v: number) => B - (Math.min(v, max) / max) * (B - T);
  const line = (f: (s: Run["seconds"][number]) => number) => run.seconds.map((s, i) => `${i ? "L" : "M"}${(L + i * bw).toFixed(1)},${y(f(s)).toFixed(1)}`).join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="asl-chart" role="img" aria-label={`Requests a second over three minutes. Buyers ask for up to ${SALE}. The shop serves ${num(run.seconds[100].served)} a second in the middle of the sale, with ${run.seconds[100].pods} pods.`}>
      {run.seconds.map((s, i) => <g key={i}>
        <rect x={L + i * bw} y={y(s.asked)} width={bw + 0.2} height={B - y(s.asked)} className="asl-asked" />
        <rect x={L + i * bw} y={y(s.served)} width={bw + 0.2} height={B - y(s.served)} className="asl-served" />
        <rect x={L + i * bw} y={H - 26 - (s.pods / 48) * 26} width={bw + 0.2} height={(s.pods / 48) * 26} className="asl-pods" />
      </g>)}
      <path d={line((s) => s.dbCan)} className="asl-db" />
      <text x={L - 5} y={y(SALE) + 4} textAnchor="end">{num(SALE)}</text><text x={L - 5} y={B} textAnchor="end">0</text>
      <text x={L - 5} y={H - 30} textAnchor="end">pods</text><text x={W - 8} y={H - 29 - (run.seconds.at(-1)!.pods / 48) * 26} textAnchor="end">{run.topPods}</text>
      {[["18:00", 30], ["18:01", 90], ["18:02", 150]].map(([t, s]) => <text key={t} x={L + Number(s) * bw} y={H - 8} textAnchor="middle">{t}</text>)}
    </svg>
  );
}

function takeaway(run: Run): string {
  const c = run.config, most = ceiling(c.pool, c.cache), mid = run.seconds[100];
  if (mid.served >= SALE - 1) return `Every part of the path now has room for ${num(SALE)} a second. Adding pods worked, because the database could follow.`;
  if (run.topConnections > DB_CONNECTIONS) return `${run.topPods} pods opened ${run.topConnections} connections to a database that is at its best with ${DB_CONNECTIONS}. It slowed down to ${num(mid.dbCan)} requests a second, and the pods could only wait. The ceiling for this setup is ${most} pods.`;
  if (mid.podsCan < mid.dbCan - 1) return `Here the pods are the limit. ${run.topPods} of them can do ${num(mid.podsCan)} a second and the database could do ${num(mid.dbCan)}. The ceiling is ${most} pods.`;
  return `The database is full at ${num(mid.dbCan)} a second and works at its best speed. ${run.topPods > 12 && !c.cache ? "More than 12 pods add cost here and serve nobody more." : "To serve more, change the database side: more pods will not help."}`;
}

export default function AutoscalingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c = st.config;
  const run = useMemo(() => simulate(c), [c]);
  const best = useMemo(() => Math.max(0, ...st.seen.map((x) => simulate(x).served)), [st.seen]);
  const conns = run.topConnections;
  return (
    <PgFrame title="A ticket sale at 18:00" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Six web pods serve 300 buyers a second. At 18:00, 1,100 a second arrive, and the scaler may now go up to 48 pods. All pods use one database. How many buyers a second will be served?"
        options={[{ value: "all", label: "All 1,100" }, { value: "some", label: "About 600" }, { value: "less", label: "Fewer than 300" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={st.started} answer="less"
        explain="Only 225. The scaler goes to 32 pods, which open 640 database connections. The database is at its best with 240 and gets slower with each one more." />
      {!st.started ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "start" })}>Open the sale</PgButton></div> : <>
        <div className="pg-card">
          <div className="asl-ctl">
            <div><span className="label">Most pods</span><PgChoice<string> label="Most pods" value={String(c.max)} onChange={(v) => dispatch({ type: "set", patch: { max: Number(v) } })} options={MAX_PODS.map((n) => ({ value: String(n), label: String(n) }))} /></div>
            <div><span className="label">Connections per pod</span><PgChoice<string> label="Connections per pod" value={String(c.pool)} onChange={(v) => dispatch({ type: "set", patch: { pool: Number(v) } })} options={POOLS.map((n) => ({ value: String(n), label: String(n) }))} /></div>
            <div><span className="label">Start before 18:00</span><PgChoice<string> label="Start before 18:00" value={c.early ? "on" : "off"} onChange={(v) => dispatch({ type: "set", patch: { early: v === "on" } })} options={[{ value: "off", label: "Off" }, { value: "on", label: "On" }]} /></div>
            <div><span className="label">Cache for half the reads</span><PgChoice<string> label="Cache" value={c.cache ? "on" : "off"} onChange={(v) => dispatch({ type: "set", patch: { cache: v === "on" } })} options={[{ value: "off", label: "Off" }, { value: "on", label: "On" }]} /></div>
          </div>
        </div>
        <div className="pg-card">
          <span className="label">Requests a second</span>
          <SaleChart run={run} />
          <span className="asl-legend"><i className="s" />served <i className="a" />asked, not served <i className="d" />what the database can do</span>
          <div className="asl-conn">
            <span>Connections at the peak: <b className={conns > DB_CONNECTIONS ? "bad" : ""}>{run.topPods} pods × {c.pool} = {conns}</b></span>
            <span className="asl-bar" role="img" aria-label={`${conns} connections, best at ${DB_CONNECTIONS}`}><i style={{ width: `${Math.min(100, (conns / 960) * 100)}%` }} className={conns > DB_CONNECTIONS ? "bad" : ""} /><em /></span>
            <span className="pg-note">The mark is at {DB_CONNECTIONS}, where the database works best.</span>
          </div>
          <dl className="pg-stats">
            <div><dt>Served</dt><dd>{num(run.served)}</dd></div>
            <div className={run.missed > 1 ? "bad" : ""}><dt>Not served</dt><dd>{num(run.missed)}</dd></div>
            <div><dt>Pods can do</dt><dd>{run.topPods * POD_RPS}/s</dd></div>
            <div><dt>Database can</dt><dd>{num(run.seconds[100].dbCan)}/s</dd></div>
          </dl>
        </div>
        <div className="pg-result" aria-live="polite">
          <span className="label">What your setting sold</span>
          <p>You served {num(run.served)} of {num(run.asked)} requests. Your best so far is {num(best)}.{best >= run.asked - 1 ? " Nobody was left out." : " Can you serve them all?"}</p>
          <p className="pg-takeaway">{takeaway(run)}</p>
        </div>
      </>}
      <PgSources links={[{ title: "the SRE Workbook on managing load", href: "https://sre.google/workbook/managing-load/" }, { title: "the HikariCP notes on pool sizing", href: "https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing" }]} />
    </PgFrame>
  );
}

const CSS = `
.asl-ctl { display: flex; flex-wrap: wrap; gap: 10px 18px; } .asl-ctl > div { display: grid; gap: 4px; justify-items: start; }
.asl-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.asl-chart text { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); }
.asl-asked { fill: var(--pain-bg); } .asl-served { fill: var(--good); } .asl-pods { fill: var(--accent); }
.asl-db { fill: none; stroke: var(--ink); stroke-width: 1.6; stroke-dasharray: 5 3; }
.asl-legend { font-size: .82rem; color: var(--ink-2); display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: center; }
.asl-legend i { width: 12px; height: 10px; } .asl-legend .s { background: var(--good); } .asl-legend .a { background: var(--pain-bg); border: 1px solid var(--pain); } .asl-legend .d { height: 0; border-top: 2px dashed var(--ink); }
.asl-conn { display: grid; gap: 4px; font-size: .95rem; } .asl-conn b.bad { color: var(--pain); }
.asl-bar { position: relative; display: block; width: 100%; height: 12px; border: 1px solid var(--line); background: var(--surface); }
.asl-bar i { display: block; height: 100%; background: var(--accent); } .asl-bar i.bad { background: var(--pain); }
.asl-bar em { position: absolute; left: 25%; top: -3px; width: 2px; height: 16px; background: var(--ink); }
@media (max-width: 560px) { .asl-chart text { font-size: 16px; } }
`;
