"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, API, JOB, KERNEL, RAM, VIEW, freeAlarm, init, psiAlarm, result, step,
  type Gate, type Guess, type Result, type Tick,
} from "./model";

const gb = (x: number) => `${x.toFixed(1)} GB`;
const pct = (x: number) => `${Math.round(x)}%`;
const ms = (x: number) => (x >= 1000 ? `${(x / 1000).toFixed(1)} s` : `${x} ms`);
const GUESSES: { value: Guess; label: string }[] = [
  { value: "same", label: "Nothing changes" }, { value: "slow", label: "They get slower" }, { value: "killed", label: "The API is killed" },
];
const LANE = ["", "ready", "run", "wait"];

/** Merge equal neighbours so a lane is a handful of rectangles. */
function runs<T>(xs: T[]) {
  const out: { v: T; from: number; to: number }[] = [];
  xs.forEach((v, i) => { const l = out[out.length - 1]; if (l && l.v === v) l.to = i + 1; else out.push({ v, from: i, to: i + 1 }); });
  return out;
}

function Bar({ r }: { r: Result }) {
  const parts: [string, string, number][] = [
    ["kern", "kernel", KERNEL], ["api", "API heap", API], ["job", "job heaps", r.jobs * JOB],
    ["hot", "index in cache", r.hotCache], ["cold", "archive in cache", r.coldCache], ["free", "free", r.free],
  ];
  return (
    <>
      <div className="pmp-bar" role="img" aria-label={`${RAM} GB of memory: ${parts.map(([, n, v]) => `${n} ${gb(v)}`).join(", ")}`}>
        {parts.map(([k, , v]) => v > 0 && <i key={k} className={`pmp-${k}`} style={{ width: `${(100 * Math.min(v, RAM)) / RAM}%` }} />)}
      </div>
      <div className="pmp-legend">{parts.map(([k, n, v]) => <span key={k}><i className={`pmp-${k}`} />{n} {v.toFixed(1)}</span>)}</div>
    </>
  );
}

function Lanes({ r }: { r: Result }) {
  const W = 600, L = 60, x = (t: number) => L + (t / VIEW) * (W - L), h = 16, gap = 5, top = 4, py = top + 4 * (h + gap) + 6;
  return (
    <svg viewBox={`0 0 ${W} ${py + 58}`} className="pmp-chart" role="img" aria-label={`First ${VIEW} ms of four workers. Over 10 seconds, some task waited for memory ${pct(r.some)} of the time, and nobody could run ${pct(r.full)} of the time.`}>
      {r.lanes.map((lane, w) => (
        <g key={w}>
          <text x={0} y={top + w * (h + gap) + 12}>worker {w + 1}</text>
          <rect x={L} y={top + w * (h + gap)} width={W - L} height={h} className="pmp-lane" />
          {runs<Tick>(lane).map((s) => s.v > 0 && <rect key={s.from} x={x(s.from)} y={top + w * (h + gap)} width={x(s.to) - x(s.from)} height={h} className={`pmp-${LANE[s.v]}`} />)}
        </g>
      ))}
      {([["some", r.someAt], ["full", r.fullAt]] as const).map(([name, xs], i) => (
        <g key={name}>
          <text x={0} y={py + i * 19 + 11} className="strong">{name}</text>
          <rect x={L} y={py + i * 19} width={W - L} height={13} className="pmp-lane" />
          {runs(xs).map((s) => s.v && <rect key={s.from} x={x(s.from)} y={py + i * 19} width={x(s.to) - x(s.from)} height={13} className={`pmp-${name}`} />)}
        </g>
      ))}
      <text x={L} y={py + 53}>0 ms</text><text x={W} y={py + 53} textAnchor="end">{VIEW} ms</text>
    </svg>
  );
}

export default function MemoryPressure() {
  const { state: st, dispatch } = useModel(step, init);
  const r = result(st.jobs, st.archive);
  const firstFree = st.rows.find((x) => freeAlarm(x.r)), firstPsi = st.rows.find((x) => psiAlarm(x.r)), dead = st.rows.find((x) => x.r.oom);

  return (
    <PgFrame title="Full is not the same as short" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        An <b>{RAM} GB</b> machine with one CPU runs a search API. Its requests read a 2.4 GB index through the page cache. Export jobs run beside it and hold <b>{JOB} GB</b> of heap each.
      </p>

      <PgPredict<Guess>
        question="A backup reads a 20 GB archive once. Free memory drops from 3.8 GB to 0.1 GB. What happens to the API's requests?"
        options={GUESSES} value={st.guess} onChange={(v) => dispatch({ type: "guess", value: v })}
        revealed={st.archive} answer={ANSWER}
        explain="The archive sits in the cache only because the memory was idle. The kernel hands it over the moment someone needs room, so no request waits."
      />

      <div className="pg-actions">
        <PgButton primary={!st.archive} disabled={st.archive || r.oom} onClick={() => dispatch({ type: "archive" })}>Read the archive</PgButton>
        <PgButton primary={st.archive} disabled={r.oom} onClick={() => dispatch({ type: "add" })}>+ export job (1 GB)</PgButton>
        <PgButton disabled={st.jobs === 0 || r.oom} onClick={() => dispatch({ type: "remove" })}>− export job</PgButton>
      </div>

      <div className="pg-card">
        <span className="label">Where the memory is · {st.jobs} export job{st.jobs === 1 ? "" : "s"}</span>
        <Bar r={r} />
        {r.oom ? <p className="pmp-dead" role="status">Out of memory. There is no cache left to give back, and the kernel killed a process.</p> : <Lanes r={r} />}
        {!r.oom && <div className="pmp-legend"><span><i className="pmp-run" />running</span><span><i className="pmp-ready" />ready, CPU busy</span><span><i className="pmp-wait" />waiting for memory</span></div>}
        {st.note && <p className="pmp-note" role="status">{st.note}</p>}
      </div>

      <div className="pg-card">
        <dl className="pg-stats">
          <div className={freeAlarm(r) ? "bad" : ""}><dt>Free</dt><dd>{gb(r.free)}</dd></div>
          <div><dt>Available</dt><dd>{gb(r.available)}</dd></div>
          <div className={psiAlarm(r) ? "bad" : ""}><dt>PSI some avg10</dt><dd>{r.oom ? "gone" : pct(r.some)}</dd></div>
          <div className={r.p99 > 50 || r.oom ? "bad" : ""}><dt>Request p99</dt><dd>{r.oom ? "killed" : ms(r.p99)}</dd></div>
        </dl>
        <div className="pmp-scroll">
          <table className="pmp-rows">
            <thead><tr><th>Step</th><th>Free</th><th>some</th><th>full</th><th>p99</th><th>Free alarm</th><th>PSI alarm</th></tr></thead>
            <tbody>{st.rows.slice(-8).map((x) => (
              <tr key={x.id} className={x.id === st.rows.length ? "on" : ""}>
                <td>{x.what}</td><td>{x.r.free.toFixed(1)}</td><td>{x.r.oom ? "–" : pct(x.r.some)}</td><td>{x.r.oom ? "–" : pct(x.r.full)}</td><td>{x.r.oom ? "killed" : ms(x.r.p99)}</td>
                <td className={freeAlarm(x.r) ? "bad" : ""}>{freeAlarm(x.r) ? "on" : "off"}</td><td className={psiAlarm(x.r) ? "bad" : ""}>{x.r.oom ? "–" : psiAlarm(x.r) ? "on" : "off"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="pmp-small">Free alarm: under 0.5 GB free. PSI alarm: <code>some avg10</code> above 10%.</p>
      </div>

      {st.archive && (
        <div className="pg-card">
          <span className="label">Let a gate decide whether the next job may start</span>
          <PgChoice<Gate> label="Admission gate" value={st.gate} onChange={(v) => dispatch({ type: "gate", value: v })}
            options={[{ value: "none", label: "No gate" }, { value: "free", label: "Refuse when free is low" }, { value: "psi", label: "Refuse when tasks wait" }]} />
          <p className="pmp-small">Choosing one restarts with the archive in the cache and no jobs. Then keep adding jobs.</p>
        </div>
      )}

      <div className="pg-result" aria-live="polite">
        <span className="label">Your numbers</span>
        <p>
          {!st.archive && st.jobs === 0 ? "Free memory is 3.8 GB and nothing waits."
            : st.gate !== "none" ? `${st.jobs} job${st.jobs === 1 ? "" : "s"} admitted, ${st.refused} refused. Request p99 is ${r.oom ? "gone, the machine ran out" : ms(r.p99)}.`
              : `${firstFree ? `The free alarm went off at "${firstFree.what}", when p99 was ${firstFree.r.oom ? "gone" : ms(firstFree.r.p99)}.` : "The free alarm is still off."} ${firstPsi ? `The PSI alarm went off at "${firstPsi.what}", when p99 was ${ms(firstPsi.r.p99)}.` : "The PSI alarm is still off."}${dead ? ` The kill came at "${dead.what}".` : ""}`}
        </p>
        <p className="pg-takeaway">
          {dead ? "Low free memory said the same thing for every step and never said how bad it was. The time tasks spent waiting grew before the kill, early enough to stop adding work."
            : st.gate === "free" && st.refused ? "The gate refuses work on a healthy machine, because it counts idle cache as a shortage."
              : st.gate === "psi" && st.refused ? "The gate used the memory that was really there and stopped at the first sign of waiting. The API is a little slower and nobody is killed."
                : psiAlarm(r) ? "The index no longer fits, so requests read parts of it from the disk again. That wait is what pressure measures."
                  : st.archive ? "Free is nearly zero and nobody waits. Keep adding jobs and watch which number moves first."
                    : "Read the archive to push free memory down."}
        </p>
      </div>

      <PgSources links={[
        { title: "Linux kernel documentation, PSI", href: "https://docs.kernel.org/accounting/psi.html" },
        { title: "Getting Started with PSI", href: "https://facebookmicrosites.github.io/psi/docs/overview" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pmp-bar { display: flex; height: 26px; border: 1px solid var(--line); background: var(--surface); overflow: hidden; }
.pmp-bar i { display: block; height: 100%; transition: width .25s var(--ease); box-shadow: inset -1px 0 0 var(--surface); }
.pmp-kern { background: var(--ink); } .pmp-api { background: var(--ink-2); } .pmp-job { background: var(--pain); }
.pmp-hot { background: var(--accent); } .pmp-cold { background: var(--accent); opacity: .35; } .pmp-free { background: var(--surface); }
.pmp-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.pmp-legend span { display: inline-flex; align-items: center; gap: 5px; }
.pmp-legend i { width: 11px; height: 11px; display: inline-block; border: 1px solid var(--line); }
.pmp-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); padding: 4px; }
.pmp-chart text { font-family: var(--f-code); font-size: 10px; fill: var(--ink-2); }
.pmp-chart text.strong { fill: var(--ink); font-weight: 700; }
.pmp-lane { fill: var(--bg); }
.pmp-run { fill: var(--accent); background: var(--accent); }
.pmp-ready { fill: var(--ink-2); background: var(--ink-2); opacity: .5; }
.pmp-wait, .pmp-full { fill: var(--pain); background: var(--pain); }
.pmp-some { fill: var(--pain); opacity: .5; }
.pmp-dead, .pmp-note { margin: 0; padding: 6px 8px; border: 1px solid var(--pain); background: var(--pain-bg); font-size: .95rem; }
.pmp-small { margin: 0; font-size: .88rem; color: var(--ink-2); }
.pmp-scroll { overflow-x: auto; }
.pmp-rows { width: 100%; border-collapse: collapse; font-size: .82rem; }
.pmp-rows th, .pmp-rows td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.pmp-rows th:first-child, .pmp-rows td:first-child { text-align: left; }
.pmp-rows th { font-family: var(--f-code); font-size: .58rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.pmp-rows tr.on td { background: var(--hl); }
.pmp-rows td.bad { color: var(--pain); font-weight: 700; }
@media (max-width: 560px) { .pmp-chart text { font-size: 13px; } .pmp-rows { font-size: .7rem; } .pmp-rows th, .pmp-rows td { padding: 3px; } }
@media (prefers-reduced-motion: reduce) { .pmp-bar i { transition: none; } }
`;
