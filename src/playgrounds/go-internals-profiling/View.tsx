"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, INCIDENTS, VIEWS, after, good, init, report, revealed, running, sees, solved, step, summary, total,
  type Guess, type Kind, type Seg, type View,
} from "./model";

const CSS = `
.gpr-bar { display: flex; width: 100%; height: 34px; border: 1px solid var(--line); background: var(--surface); }
.gpr-bar span { display: block; min-width: 2px; border-right: 1px solid var(--bg); }
.gpr-bar .on { background: var(--accent); }
.gpr-bar .off { background: repeating-linear-gradient(45deg, var(--line) 0 3px, transparent 3px 7px); }
.gpr-bar .dark { background: var(--line); }
.gpr-cap { margin: 0; font-size: .86rem; color: var(--ink-2); }
.gpr-cap b { color: var(--ink); }
.gpr-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.gpr-rows li { display: grid; grid-template-columns: minmax(0, 1fr) 3.4em 4.6em; gap: 8px; align-items: center; font-size: .82rem; position: relative; padding: 4px 6px; border: 1px solid var(--line); }
.gpr-rows code { font-size: .76rem; background: none; border: 0; padding: 0; overflow-wrap: anywhere; }
.gpr-rows span { text-align: right; font-variant-numeric: tabular-nums; }
.gpr-rows i { position: absolute; left: 0; bottom: 0; height: 2px; background: var(--accent); }
.gpr-sym { margin: 0; }
.gpr-fixes { display: grid; gap: 6px; justify-items: start; }
.gpr-fixes .pg-btn { text-align: left; }
.gpr-ok { color: var(--good); }
.gpr-bad { color: var(--pain); }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "all", label: "All 420 ms" }, { value: "half", label: "About half" }, { value: "few", label: "Less than 20 ms" },
];
const VNAME: Record<View, string> = { cpu: "CPU profile", block: "Block profile", mutex: "Mutex profile", trace: "Execution trace" };
const VSAYS: Record<View, string> = {
  cpu: "It samples goroutines while they run. A waiting goroutine is not sampled.",
  block: "It adds up the time spent waiting on locks and channels, and names the code that waited.",
  mutex: "It adds up the waiting that each lock caused, and names the code that held it, at its Unlock.",
  trace: "It records every change of state, so all the time is there. For running time it does not say which function was hot.",
};
const KIND: Record<Kind, string> = { run: "running", lock: "waiting for a lock", chan: "waiting on a channel", net: "waiting for the network", cpuq: "waiting for a CPU" };

function Bar({ segs, view, label }: { segs: Seg[]; view: View | null; label: string }) {
  const all = total(segs);
  return (
    <div className="gpr-bar" role="img" aria-label={label}>
      {view === null ? <span className="dark" style={{ width: "100%" }} /> : segs.map((s, i) => (
        <span key={i} className={sees(view, s.kind) ? "on" : "off"} style={{ width: `${(s.ms / all) * 100}%` }} title={sees(view, s.kind) ? `${s.ms} ms ${KIND[s.kind]}` : `${s.ms} ms not recorded`} />
      ))}
    </div>
  );
}

export default function Profiling() {
  const { state: s, dispatch } = useModel(step, init);
  const inc = INCIDENTS[s.at], w = s.work[s.at];
  const r = w.view ? report(inc, w.view) : null;
  const fix = w.fix === null ? null : inc.fixes[w.fix];
  const done = solved(s, s.at);
  const sum = summary(s);
  const all = total(inc.segs);
  return (
    <PgFrame title="Pick the profile" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Four incidents in one Go service. <b>For each one, open the profile that fits the symptom, see how much of the slow request it recorded, and ship a fix.</b>
      </p>

      <PgPredict<Guess>
        question="Quotes take 420 ms while the pods sit at 4% CPU. How much of one slow request will a CPU profile have recorded?"
        options={GUESSES}
        value={s.guess}
        onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed(s)}
        answer={ANSWER}
        explain={`The request ran for ${running(INCIDENTS[0].segs)} ms and waited for the rest. A CPU profile holds samples of running code only, so its top function is the largest part of ${running(INCIDENTS[0].segs)} ms.`}
      />

      <PgChoice<string>
        label="Incident"
        value={String(s.at)}
        options={INCIDENTS.map((x, i) => ({ value: String(i), label: solved(s, i) ? `${x.name}, fixed` : x.name }))}
        onChange={(v) => dispatch({ type: "incident", at: Number(v) })}
      />

      <div className="pg-card">
        <span className="label">The symptom</span>
        <p className="gpr-sym">{inc.symptom} CPU use is <b>{inc.cpu}%</b>.</p>
        <div className="pg-actions">
          {VIEWS.map((v) => <PgButton key={v} primary={w.view === v} onClick={() => dispatch({ type: "open", view: v })}>{VNAME[v]}</PgButton>)}
        </div>
        <Bar segs={inc.segs} view={w.view} label={r ? `One slow request of ${all} ms. The ${VNAME[w.view!]} recorded ${r.covered} ms.` : `One slow request of ${all} ms, nothing recorded yet`} />
        <div aria-live="polite">
          {r && w.view ? (
            <p className="gpr-cap">One slow request, {all} ms from left to right. <b>The {VNAME[w.view].toLowerCase()} recorded {r.covered} ms of it</b>, shown solid. {VSAYS[w.view]}</p>
          ) : <p className="gpr-cap">One slow request, {all} ms from left to right. Open a view to see what is in it.</p>}
        </div>
        {r && (r.rows.length === 0 ? <p className="pg-empty">Nothing recorded for this request.</p> : (
          <ul className="gpr-rows">
            {r.rows.map((x) => <li key={x.label}><code>{x.label}</code><span>{Math.round(x.share * 100)}%</span><span>{x.ms} ms</span><i style={{ width: `${x.share * 100}%` }} /></li>)}
          </ul>
        ))}
      </div>

      {w.opened.length > 0 && (
        <div className="pg-card">
          <span className="label">Ship a fix</span>
          <div className="gpr-fixes">
            {inc.fixes.map((f, i) => <PgButton key={f.label} primary={w.fix === i} disabled={done} onClick={() => dispatch({ type: "fix", fix: i })}>{f.label}</PgButton>)}
          </div>
          {fix && (
            <p className="gpr-cap" role="status">
              <b className={good(fix) ? "gpr-ok" : "gpr-bad"}>{all} ms → {after(fix)} ms.</b> {fix.why}{!good(fix) && " Look at another view and try again."}
            </p>
          )}
        </div>
      )}

      {sum.solved >= 2 ? (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>
            You fixed {sum.solved} of {INCIDENTS.length} incidents with {sum.views} views and {sum.wrong} fix{sum.wrong === 1 ? "" : "es"} that did not help. Those requests took {sum.before} ms together and now take {sum.after}. A CPU profile could account for {sum.onCpu} of the {sum.before} ms.
          </p>
          <p className="pg-takeaway">
            Compare CPU use with latency first. If the CPU is busy, open the CPU profile. If it is idle while requests are slow, the time is waiting: block and mutex for locks and channels, the trace for the network and for everything else.
          </p>
        </div>
      ) : sum.solved === 1 && <p className="pg-note">One fixed. Pick another incident above. The same view will not work every time.</p>}

      <p className="pg-note">
        A real profile adds up many requests. Here it is scaled to one, to compare it with the latency. Block and mutex profiles are off until you switch them on. Whether a wait for the network shows in a block profile depends on the client: these database calls read from the connection directly, so it does not.
      </p>
      <PgSources links={[
        { title: "Diagnostics, the Go documentation", href: "https://go.dev/doc/diagnostics" },
        { title: "The Busy Developer's Guide to Go Profiling, Tracing and Observability", href: "https://github.com/DataDog/go-profiler-notes/blob/main/guide/README.md" },
        { title: "Off-CPU Analysis", href: "https://www.brendangregg.com/offcpuanalysis.html" },
      ]} />
    </PgFrame>
  );
}
