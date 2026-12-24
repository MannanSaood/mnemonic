"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  FAULTS, FAULT_AT, LIMIT, MINUTES, SIGNALS, SIGNAL_NAME,
  firesAfter, init, outcome, runOf, step,
  type LatencyAs, type Minute, type Signal,
} from "./model";

const n = (k: number) => Math.round(k).toLocaleString("en");

interface Panel { value: (m: Minute) => number; max: number; limit: number; below?: boolean; unit: string }
const PANEL: Record<Exclude<Signal, "latency">, Panel> = {
  traffic: { value: (m) => m.traffic, max: 260, limit: LIMIT.trafficLow, below: true, unit: "req/s" },
  errors: { value: (m) => m.errors, max: 30, limit: LIMIT.errors, unit: "%" },
  saturation: { value: (m) => m.saturation, max: 110, limit: LIMIT.saturation, unit: "% of pool" },
  probe: { value: (m) => m.probe, max: 110, limit: LIMIT.probe, unit: "% failing" },
};
const latencyPanel = (as: LatencyAs): Panel => as === "average"
  ? { value: (m) => m.average, max: 400, limit: LIMIT.average, unit: "ms average" }
  : { value: (m) => m.p99, max: 1500, limit: LIMIT.p99, unit: "ms p99" };

function Graph({ signal, run, fired, p }: { signal: Signal; run: Minute[]; fired: number | null; p: Panel }) {
  const W = 260, H = 84, T = 6, B = 78;
  const x = (t: number) => (t / (MINUTES - 1)) * W, y = (v: number) => B - (Math.min(v, p.max) / p.max) * (B - T);
  const before = p.value(run[FAULT_AT - 1]), end = p.value(run[MINUTES - 1]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="gs-graph" role="img"
      aria-label={`${SIGNAL_NAME[signal]}: ${n(before)} ${p.unit} before the fault, ${n(end)} at minute ${MINUTES}. ${fired === null ? "Never crosses its limit." : `Crosses its limit ${fired} minutes after the fault.`}`}>
      <line x1={x(FAULT_AT)} x2={x(FAULT_AT)} y1={0} y2={B} className="gs-fault" />
      <line x1={0} x2={W} y1={y(p.limit)} y2={y(p.limit)} className="gs-limit" />
      <polyline points={run.map((m) => `${x(m.t)},${y(p.value(m))}`).join(" ")} className={"gs-line" + (fired === null ? "" : " hot")} />
      {fired !== null && <circle cx={x(FAULT_AT + fired - 1)} cy={y(p.value(run[FAULT_AT + fired - 1]))} r={4.5} className="gs-dot" />}
    </svg>
  );
}

export default function GoldenSignalsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { config: c, fault } = st;
  const run = runOf(fault);
  const info = FAULTS.find((f) => f.id === fault);
  const out = fault ? outcome(fault, c) : null;
  const all = st.injected.map((f) => outcome(f, c));
  const caught = all.filter((o) => o.after !== null).length;
  const hurt = all.reduce((a, o) => a + o.hurt, 0);
  const chosen = SIGNALS.filter((s) => c.pages[s]);
  const missed = all.filter((o) => o.after === null).map((o) => FAULTS.find((f) => f.id === o.fault)!.label.toLowerCase());

  return (
    <PgFrame title="Five faults, your pager" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A bad deploy makes 20% of checkouts fail instantly with a 500. What happens on the average latency graph?"
        options={[{ value: "up", label: "It goes up" }, { value: "flat", label: "Nothing" }, { value: "down", label: "It improves" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.injected.includes("deploy")} answer="down"
        explain="It improves. An instant failure takes 5 ms, so every failure pulls the average down. If latency were your only graph, this deploy would look like a success."
      />

      <div className="pg-card">
        <span className="label">Break the checkout service</span>
        <div className="pg-actions">
          {FAULTS.map((f) => <PgButton key={f.id} primary={fault === f.id} onClick={() => dispatch({ type: "inject", fault: f.id })}>{st.injected.includes(f.id) ? "✓ " : ""}{f.label}</PgButton>)}
        </div>
        <p className="pg-note">{info ? info.what : `Pick a fault. It starts at minute ${FAULT_AT} of ${MINUTES}. A page goes out when a signal you chose stays past its dashed limit for two minutes.`}</p>
      </div>

      <div className="gs-board">
        {SIGNALS.map((s) => {
          const p = s === "latency" ? latencyPanel(c.latencyAs) : PANEL[s];
          const fired = fault ? firesAfter(fault, s, c.latencyAs) : null;
          return (
            <div key={s} className={"pg-card gs-tile" + (fired !== null ? " hot" : "")}>
              <div className="gs-top"><span className="label">{SIGNAL_NAME[s]}</span><span className="gs-now">{n(p.value(run[MINUTES - 1]))} {p.unit}</span></div>
              <Graph signal={s} run={run} fired={fired} p={p} />
              <div className="gs-foot">
                <button className="pg-btn" aria-pressed={c.pages[s]} onClick={() => dispatch({ type: "page", signal: s })}>{c.pages[s] ? "Pages you" : "Graph only"}</button>
                {s === "latency" && <PgChoice<LatencyAs> label="Latency shown as" value={c.latencyAs} onChange={(v) => dispatch({ type: "latencyAs", value: v })} options={[{ value: "average", label: "Average" }, { value: "p99", label: "p99" }]} />}
              </div>
            </div>
          );
        })}
        <div className={"pg-card gs-pager" + (out ? (out.after === null ? " miss" : " hit") : "")} aria-live="polite">
          <span className="label">Your pager</span>
          {!out ? <p>All quiet.</p> : out.after === null
            ? <p><b>Silent.</b> {MINUTES - FAULT_AT} minutes in, {n(out.hurt)} checkouts have gone wrong and nobody was told.</p>
            : <p><b>{SIGNAL_NAME[out.by!]} paged after {out.after} minutes.</b> {out.hurt < 1 ? "No checkout had gone wrong yet." : `${n(out.hurt)} checkouts had gone wrong by then.`}</p>}
        </div>
      </div>
      {info && <p className="pg-takeaway gs-why">{info.why}</p>}

      <div className="pg-card">
        <span className="label">Which signal sees which fault · minutes until it crosses its limit</span>
        <div className="gs-scroll">
          <table className="gs-table">
            <thead><tr><th scope="col">Fault</th>{SIGNALS.map((s) => <th key={s} scope="col" className={c.pages[s] ? "on" : ""}>{s === "probe" ? "Probe" : s === "saturation" ? "Satur." : SIGNAL_NAME[s]}</th>)}</tr></thead>
            <tbody>
              {FAULTS.map((f) => {
                const seen = st.injected.includes(f.id);
                return (
                  <tr key={f.id} className={seen && outcome(f.id, c).after === null ? "miss" : ""}>
                    <th scope="row">{f.label}</th>
                    {SIGNALS.map((s) => {
                      const m = seen ? firesAfter(f.id, s, c.latencyAs) : null;
                      return <td key={s} className={(c.pages[s] ? "on" : "") + (m !== null ? " sees" : "")}>{!seen ? "?" : m === null ? <span aria-label="does not see it">–</span> : m}</td>;
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="pg-note">Shaded columns are the ones that page you. A red row is a fault your pages miss.</p>
      </div>

      {st.injected.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your pages caught</span>
          <p>Paging on {chosen.length ? chosen.map((s) => (s === "latency" ? `${c.latencyAs} latency` : SIGNAL_NAME[s].toLowerCase())).join(", ") : "nothing"}, you were told about {caught} of the {st.injected.length} fault{st.injected.length > 1 ? "s" : ""} you injected, and {n(hurt)} checkouts went wrong before anyone knew.</p>
          <p className="pg-takeaway">
            {missed.length ? `Still invisible: ${missed.join(", ")}. Turn on a signal and watch its row change.`
              : st.injected.length < FAULTS.length ? "Nothing missed so far. Inject the other faults before you trust this setup."
              : "Every fault is covered, and no single signal did it. Each one catches something the others cannot, and only an outside check reads what customers actually receive."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "the SRE book's chapter on monitoring", href: "https://sre.google/sre-book/monitoring-distributed-systems/" },
        { title: "Brendan Gregg's USE method", href: "https://www.brendangregg.com/usemethod.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.gs-board { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.gs-tile.hot { border-color: var(--pain); }
.gs-top, .gs-foot { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 8px; }
.gs-now { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.gs-foot .pg-btn { padding: 3px 9px; font-size: .82rem; }
.gs-foot .pg-btn[aria-pressed="true"] { background: var(--ink); color: var(--bg); border-color: var(--ink); }
.gs-graph { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.gs-line { fill: none; stroke: var(--accent); stroke-width: 2; }
.gs-line.hot { stroke: var(--pain); }
.gs-limit { stroke: var(--ink-2); stroke-dasharray: 4 3; }
.gs-fault { stroke: var(--line); stroke-width: 2; }
.gs-dot { fill: var(--pain); stroke: var(--surface); stroke-width: 1.5; }
.gs-pager p { margin: 0; font-size: .95rem; }
.gs-pager.miss { background: var(--pain-bg); border-color: var(--pain); }
.gs-pager.hit { background: var(--good-bg); border-color: var(--good); }
.gs-why { margin: 0; }
.gs-scroll { overflow-x: auto; }
.gs-table { width: 100%; border-collapse: collapse; font-size: .85rem; }
.gs-table th, .gs-table td { border: 1px solid var(--line); padding: 4px 5px; text-align: center; font-variant-numeric: tabular-nums; }
.gs-table thead th { font-family: var(--f-code); font-size: .58rem; letter-spacing: .03em; text-transform: uppercase; font-weight: 600; }
.gs-table tbody th { text-align: left; font-weight: 500; }
.gs-table .on { background: var(--hl); }
.gs-table td.sees { font-weight: 700; color: var(--accent); }
.gs-table tr.miss th { color: var(--pain); background: var(--pain-bg); }
@media (max-width: 700px) { .gs-board { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 460px) { .gs-board { grid-template-columns: minmax(0, 1fr); } .gs-table { font-size: .76rem; } .gs-table th, .gs-table td { padding: 3px; } .gs-table thead th { font-size: .5rem; } }
`;
