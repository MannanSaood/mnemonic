"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CHALLENGES, FAULTS, FAULT_AT_MS, NAMES, RULES, SAMPLE_MS, SECONDS, challengeDone, init, share, simulate, step, type Fault, type Rule, type Run } from "./model";

const time = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);

function Lane({ run, i, top }: { run: Run; i: number; top: number }) {
  const s = run.servers[i], W = 600, H = 58, bw = W / s.samples.length, now = s.samples.at(-1)!;
  const bad = i === 3 && run.config.fault !== "none";
  return (
    <div className="lbp-lane">
      <p><b className={bad ? "lbp-bad" : ""}>Server {NAMES[i]}</b><span>{share(run, i)}% of requests</span><span>{s.errors > 0 ? `${s.errors} errors` : `${now} in hand at the end`}</span></p>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Server ${NAMES[i]}: requests in hand over ${SECONDS} seconds, at most ${Math.max(...s.samples)}.`}>
        {i === 3 && run.config.fault !== "none" && <line x1={(FAULT_AT_MS / SAMPLE_MS) * bw} x2={(FAULT_AT_MS / SAMPLE_MS) * bw} y1={0} y2={H} className="lbp-fault" />}
        {s.samples.map((v, k) => <g key={k}>
          {s.ejected[k] && <rect x={k * bw} y={0} width={bw + 0.3} height={H} className="lbp-out" />}
          <rect x={k * bw} y={H - Math.max(1, (v / top) * H)} width={bw - 0.6} height={Math.max(1, (v / top) * H)} className={v > 20 ? "lbp-long" : "lbp-ok"} />
        </g>)}
      </svg>
    </div>
  );
}

function takeaway(run: Run): string {
  const { rule, fault, eject } = run.config, d = share(run, 3);
  if (fault === "none") return "With four equal servers all rules look the same. The difference shows only when one of them is bad.";
  if (fault === "slow") return rule === "turn"
    ? `The rule gave D ${d}% of the traffic because it was D's turn. It never looked at the ${run.servers[3].samples.at(-1)} requests already waiting there.`
    : `D held on to its requests, so its count stayed high and it got only ${d}% of the traffic. Nobody had to tell the balancer that D was slow.`;
  if (eject) return `${run.errors} users saw an error before D was taken out. Counting failures covers what counting work cannot see.`;
  return rule === "turn" ? `Every request that reached D failed. That is ${run.errors} users.` : `D fails in 2 ms, so it is nearly always free. The rule took that for capacity and sent it ${d}% of the traffic. ${run.errors} users got an error. Turn ejection on.`;
}

export default function LoadBalancingPoliciesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const run = useMemo(() => simulate(st.config), [st.config]);
  const top = Math.max(12, ...run.servers.flatMap((s) => s.samples));
  return (
    <PgFrame title="Four servers, one of them bad" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Requests go to servers A, B, C and D in turn. After one second D's disk becomes six times slower. What happens to D's share of the traffic?"
        options={[{ value: "less", label: "It shrinks" }, { value: "same", label: "It stays at a quarter" }, { value: "zero", label: "It drops to zero" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })} revealed={st.started} answer="same"
        explain="It stays at 25%. Taking turns counts requests handed out and never looks at whether they were finished, so D's queue grows as long as traffic comes in." />
      {!st.started ? <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "start" })}>Send traffic</PgButton></div> : <>
        <div className="pg-card">
          <div className="lbp-ctl">
            <div><span className="label">Rule</span><PgChoice<Rule> label="Balancing rule" value={st.config.rule} onChange={(rule) => dispatch({ type: "set", patch: { rule } })} options={(Object.keys(RULES) as Rule[]).map((r) => ({ value: r, label: RULES[r] }))} /></div>
            <div><span className="label">Server D</span><PgChoice<Fault> label="What is wrong with server D" value={st.config.fault} onChange={(fault) => dispatch({ type: "set", patch: { fault } })} options={(Object.keys(FAULTS) as Fault[]).map((r) => ({ value: r, label: FAULTS[r] }))} /></div>
            <div><span className="label">Eject after 5 failures</span><PgChoice<string> label="Ejection" value={st.config.eject ? "on" : "off"} onChange={(v) => dispatch({ type: "set", patch: { eject: v === "on" } })} options={[{ value: "off", label: "Off" }, { value: "on", label: "On" }]} /></div>
          </div>
        </div>
        <div className="pg-card">
          <span className="label">Requests in hand at each server, over {SECONDS} seconds</span>
          {NAMES.map((n, i) => <Lane key={n} run={run} i={i} top={top} />)}
          <p className="pg-note">All four use the same scale. The dashed line is the moment D goes bad.{st.config.eject && st.config.fault === "broken" ? " Shaded: D is ejected." : ""}</p>
          <dl className="pg-stats">
            <div><dt>Median</dt><dd>{time(run.p50)}</dd></div>
            <div className={run.p99 > 1000 ? "bad" : ""}><dt>Slowest 1%</dt><dd>{time(run.p99)}</dd></div>
            <div className={run.errors > 20 ? "bad" : ""}><dt>Errors</dt><dd>{run.errors}</dd></div>
            <div className={share(run, 3) > 20 && st.config.fault !== "none" ? "bad" : ""}><dt>Share of D</dt><dd>{share(run, 3)}%</dd></div>
          </dl>
        </div>
        <div className="pg-card"><span className="label">Challenges</span>
          <ol className="lbp-ch">{CHALLENGES.map((c) => { const ok = challengeDone(st, c.id); return <li key={c.id} className={ok ? "done" : ""}>{ok ? "✓ " : ""}{c.text}</li>; })}</ol></div>
        <div className="pg-result" aria-live="polite">
          <span className="label">What your rule did with {run.sent.toLocaleString("en")} requests</span>
          <p className="pg-takeaway">{takeaway(run)}</p>
        </div>
      </>}
      <PgSources links={[{ title: "Sam Rose's Load Balancing", href: "https://samwho.dev/load-balancing/" }, { title: "the SRE book on balancing in the datacenter", href: "https://sre.google/sre-book/load-balancing-datacenter/" }]} />
    </PgFrame>
  );
}

const CSS = `
.lbp-ctl { display: flex; flex-wrap: wrap; gap: 10px 18px; }
.lbp-ctl > div { display: grid; gap: 4px; justify-items: start; }
.lbp-lane { display: grid; gap: 2px; }
.lbp-lane p { margin: 0; display: flex; flex-wrap: wrap; gap: 0 14px; font-size: .88rem; }
.lbp-lane p span { color: var(--ink-2); }
.lbp-lane svg { width: 100%; height: 46px; display: block; background: var(--surface); border: 1px solid var(--line); }
.lbp-bad { color: var(--pain); }
.lbp-ok { fill: var(--accent); } .lbp-long { fill: var(--pain); } .lbp-out { fill: var(--line); }
.lbp-fault { stroke: var(--pain); stroke-dasharray: 4 3; stroke-width: 2; }
.lbp-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; } .lbp-ch li.done { color: var(--good); }
`;
