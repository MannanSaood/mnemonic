"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BASELINE, CHALLENGES, DURATIONS, DURATION_NAME, FAULTS, FOUND_AFTER, SIZES, TRAFFIC,
  challengeDone, faultOf, init, outcome, step,
  type FaultId, type Gate, type Outcome, type Plan,
} from "./model";

const num = (k: number) => Math.round(k).toLocaleString("en");
const pct = (p: number) => (p > 0.995 ? "100%" : p < 0.005 ? "0%" : `${Math.round(p * 100)}%`);

/** Every possible canary at once. Clicking a cell chooses that plan. */
function PlanMap({ plan, fault, pick }: { plan: Plan; fault: FaultId; pick: (size: number, minutes: number) => void }) {
  const cells = useMemo(() => DURATIONS.map((minutes) => SIZES.map((size) => outcome({ size, minutes, traffic: plan.traffic, gate: plan.gate }, faultOf(fault)).caught)), [plan.traffic, plan.gate, fault]);
  return (
    <div className="cn-map" role="group" aria-label="Chance of catching this fault, by canary size and duration. Choose a cell to use that plan.">
      <span className="cn-k">Time</span>
      {SIZES.map((s) => <span key={s} className="cn-k">{s}%</span>)}
      {DURATIONS.map((d, r) => (
        <div key={d} className="cn-row">
          <span className="cn-k">{DURATION_NAME[d]}</span>
          {SIZES.map((s, i) => {
            const p = cells[r][i], on = plan.size === s && plan.minutes === d;
            return (
              <button key={s} aria-pressed={on} className={"cn-cell" + (on ? " on" : "")} onClick={() => pick(s, d)}
                aria-label={`${s}% of traffic for ${DURATION_NAME[d]}: catches it ${pct(p)} of the time`}
                style={{ background: `color-mix(in srgb, var(--good) ${Math.round(p * 60)}%, var(--surface))` }}>{pct(p)}</button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function takeaway(plan: Plan, rows: { id: FaultId; o: Outcome }[]): string {
  const by = Object.fromEntries(rows.map((r) => [r.id, r.o])) as Record<FaultId, Outcome>;
  if (plan.gate === "fixed") return "A fixed limit of 1% lets every smaller fault through, however long you wait. Errors that used to be 0.1% can triple without reaching it. Compare the canary with the old version.";
  if (by.rare.caught < 0.5) return `A canary of ${num(by.rare.requests)} payments expects only ${(by.rare.requests * faultOf("rare").rate).toFixed(1)} failures from a 1 in 500 fault. That is too few to tell from bad luck, so “the canary is green” says almost nothing about it.`;
  if (by.leak.caught < 0.5) return "Enough payments for the rare fault, but too little time for the leak. Some faults need the clock and no amount of traffic replaces it.";
  if (by.leak.total > 400) return "It catches a lot, and it is also a big release. The larger share means more payments fail before the leak shows itself. A smaller canary needs only patience.";
  if (by.tiny.caught < 0.8) return "A good everyday canary. Know what it cannot see: a fault of 1 in 2,000 will usually get past it, so other alerts must catch that one.";
  return "This plan sees all four faults. The price is time: every release waits this long, and so does every urgent fix that goes the same way.";
}

export default function CanaryPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { plan } = st;
  const rows = useMemo(() => FAULTS.map((f) => ({ id: f.id, f, o: outcome(plan, f) })), [plan]);
  const good = useMemo(() => outcome(plan, null), [plan]);
  const mine = rows.find((r) => r.id === st.fault)!;
  const set = (patch: Partial<Plan>) => dispatch({ type: "plan", patch });
  const caught = rows.filter((r) => r.o.caught >= 0.95).length;
  const failed = rows.reduce((a, r) => a + r.o.total, 0);

  return (
    <PgFrame title="How much can this canary see?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="You process 3,000 payments a minute. A new version breaks 1 payment in 500. You give it 1% of traffic for 5 minutes and compare its errors with the old version. How often does the canary catch the fault?"
        options={[{ value: "90", label: "About 90%" }, { value: "50", label: "About half" }, { value: "1", label: "About 1%" }]}
        value={st.prediction} onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.started} answer="1"
        explain="About 1%. The canary handles 150 payments and expects 0.3 failures from this fault. Most of the time it sees none at all, looks perfect, and the fault goes out to everyone."
      />
      {!st.started ? (
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "start" })}>Run the canary</PgButton></div>
      ) : (
        <>
          <div className="pg-card">
            <span className="label">Chance of catching the fault</span>
            <PgChoice<FaultId> label="Hidden fault" value={st.fault} onChange={(id) => dispatch({ type: "fault", id })}
              options={FAULTS.map((f) => ({ value: f.id, label: f.name }))} />
            <p className="pg-note">Hidden in the release: {mine.f.what}. Click a cell to choose how much traffic the canary gets, and for how long.</p>
            <PlanMap plan={plan} fault={st.fault} pick={(size, minutes) => set({ size, minutes })} />
            <p className="cn-line" aria-live="polite">Your canary: <b>{plan.size}%</b> for <b>{DURATION_NAME[plan.minutes]}</b>, which is <b>{num(mine.o.requests)}</b> payments. {mine.f.from > 0 ? "This fault shows only after 45 minutes." : `It expects ${num(mine.o.requests * BASELINE) === "0" ? (mine.o.requests * BASELINE).toFixed(1) : num(mine.o.requests * BASELINE)} normal errors and ${mine.o.requests * mine.f.rate < 10 ? (mine.o.requests * mine.f.rate).toFixed(1) : num(mine.o.requests * mine.f.rate)} from the fault.`}</p>
            <div className="cn-ctl">
              <div><span className="cn-k">Payments a minute</span>
                <PgChoice<string> label="Payments a minute" value={String(plan.traffic)} onChange={(v) => set({ traffic: Number(v) })}
                  options={TRAFFIC.map((t) => ({ value: String(t), label: num(t) }))} /></div>
              <div><span className="cn-k bad">Test</span>
                <PgChoice<Gate> label="How the canary is judged" value={plan.gate} onChange={(gate) => set({ gate })}
                  options={[{ value: "compare", label: "Compare with old version" }, { value: "fixed", label: "Stop above 1% errors" }]} /></div>
            </div>
          </div>

          <div className="pg-card">
            <span className="label">Your plan against all four faults</span>
            <div className="cn-scroll">
              <table className="cn-table">
                <thead><tr><th>Fault</th><th>Caught</th><th>Payments failed</th><th>With no canary</th></tr></thead>
                <tbody>
                  {rows.map(({ id, f, o }) => (
                    <tr key={id} className={o.caught >= 0.95 ? "good" : o.caught < 0.5 ? "bad" : ""}>
                      <td>{f.name}</td><td>{pct(o.caught)}</td><td>{num(o.total)}</td><td>{num(o.noCanary)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="pg-note">A release with no fault is stopped by mistake {good.caught < 0.0005 ? "almost never" : `${(good.caught * 100).toFixed(1)}% of the time`}. Assumptions: 0.1% of payments fail anyway, the gate looks at {DURATIONS.map((d) => DURATION_NAME[d]).join(", ")} up to your limit, and a missed fault stays out for {FOUND_AFTER / 60} hours.</p>
          </div>

          <div className="pg-card">
            <span className="label">Challenges</span>
            <ol className="cn-ch">{CHALLENGES.map((ch) => { const d = challengeDone(st, ch.id); return <li key={ch.id} className={d ? "done" : ""}>{d ? "✓ " : ""}{ch.text}</li>; })}</ol>
          </div>

          <div className="pg-result" aria-live="polite">
            <span className="label">What your canary bought</span>
            <p>{plan.size}% of traffic for {DURATION_NAME[plan.minutes]} reliably catches {caught} of 4 faults. If all four were shipped in turn, {num(failed)} payments would fail, against {num(rows.reduce((a, r) => a + r.o.noCanary, 0))} with no canary.</p>
            <p className="pg-takeaway">{takeaway(plan, rows)}</p>
          </div>
        </>
      )}
      <PgSources links={[
        { title: "the SRE Workbook chapter on canarying", href: "https://sre.google/workbook/canarying-releases/" },
        { title: "a paper on sequential canary tests", href: "https://arxiv.org/abs/2205.14762" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.cn-map { display: grid; grid-template-columns: 3.6em repeat(5, minmax(0, 1fr)); gap: 3px; align-items: center; }
.cn-row { display: contents; }
.cn-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.cn-k.bad { color: var(--pain); }
.cn-map > .cn-k { text-align: center; } .cn-map > .cn-k:first-child { text-align: left; }
.cn-cell { border: 1px solid var(--line); color: var(--ink); min-height: 36px; padding: 2px; font-family: var(--f-code); font-size: .78rem; font-variant-numeric: tabular-nums; transition: background .25s; }
.cn-cell.on { outline: 2px solid var(--ink); outline-offset: -1px; font-weight: 700; }
.cn-line { margin: 0; font-size: .95rem; }
.cn-ctl { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.cn-ctl > div { display: grid; gap: 3px; justify-items: start; }
.cn-scroll { overflow-x: auto; }
.cn-table { width: 100%; border-collapse: collapse; font-size: .9rem; font-variant-numeric: tabular-nums; }
.cn-table th { font-family: var(--f-code); font-size: .6rem; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.cn-table th, .cn-table td { text-align: right; padding: 5px 6px; border-bottom: 1px solid var(--line); }
.cn-table th:first-child, .cn-table td:first-child { text-align: left; }
.cn-table .good td:nth-child(2) { color: var(--good); font-weight: 600; } .cn-table .bad td:nth-child(2) { color: var(--pain); font-weight: 600; }
.cn-ch { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: .95rem; }
.cn-ch li.done { color: var(--good); }
@media (prefers-reduced-motion: reduce) { .cn-cell { transition: none; } }
`;
