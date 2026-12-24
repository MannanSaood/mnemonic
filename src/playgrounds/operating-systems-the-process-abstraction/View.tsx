"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { JOBS, WORKER_COUNTS, fillsCore, init, step, type Guess, type JobKind, type PState, type Run, type State } from "./model";

const CSS = `
.ospa-lanes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.ospa-lane { border: 1px solid var(--line); background: var(--surface); padding: 6px; display: grid; gap: 6px; align-content: start; min-height: 96px; }
.ospa-lane.running { border-top: 3px solid var(--good); }
.ospa-lane.ready { border-top: 3px solid var(--pain); }
.ospa-lane.blocked { border-top: 3px solid var(--ink-2); }
.ospa-lane p { margin: 0; font-size: .76rem; color: var(--ink-2); line-height: 1.3; }
.ospa-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.ospa-chip { font-family: var(--f-code); font-size: .66rem; border: 1px solid var(--line); background: var(--bg); color: var(--ink); padding: 3px 5px; cursor: pointer; }
.ospa-chip[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); }
.ospa-chip.moved { font-weight: 700; border-color: var(--accent); }
.ospa-bar { display: flex; height: 20px; border: 1px solid var(--line); background: var(--bg); overflow: hidden; }
.ospa-bar i { height: 100%; }
.ospa-running { background: var(--good); }
.ospa-ready { background: var(--pain); }
.ospa-blocked { background: repeating-linear-gradient(45deg, var(--line), var(--line) 3px, var(--surface) 3px, var(--surface) 6px); }
.ospa-rec { margin: 0; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 3px 12px; font-size: .84rem; }
.ospa-rec dt { font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; letter-spacing: .05em; color: var(--ink-2); padding-top: 3px; }
.ospa-rec dd { margin: 0; }
.ospa-moves { margin: 0; padding-left: 1.1em; font-size: .88rem; }
.ospa-scroll { overflow-x: auto; }
.ospa-table { width: 100%; border-collapse: collapse; font-size: .8rem; }
.ospa-table th, .ospa-table td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.ospa-table th:first-child, .ospa-table td:first-child { text-align: left; }
.ospa-table th { font-family: var(--f-code); font-size: .58rem; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.ospa-fresh { animation: pg-hop .3s var(--ease) both; }
@media (prefers-reduced-motion: reduce) { .ospa-fresh { animation: none; } }
`;

const LANES: { state: PState; title: string; text: string }[] = [
  { state: "ready", title: "Ready", text: "Could run. Waits for the core." },
  { state: "running", title: "Running", text: "On the core. One at most." },
  { state: "blocked", title: "Blocked", text: "Waits for a reply. Uses no CPU." },
];
const GUESSES: { value: Guess; label: string }[] = [
  { value: "fifth", label: "About a fifth" },
  { value: "half", label: "About half" },
  { value: "all", label: "All of it" },
];
const pct = (x: number) => `${Math.round(x * 100)}%`;
const n1 = (x: number) => (Math.round(x * 10) / 10).toString();

function Shares({ r }: { r: Run }) {
  const parts: [PState, number][] = [["running", r.running], ["ready", r.ready], ["blocked", r.blocked]];
  return (
    <div className="ospa-bar" role="img" aria-label={`Of ${r.workers} workers, on average ${parts.map(([k, v]) => `${n1(v)} ${k}`).join(", ")}`}>
      {parts.map(([k, v]) => v > 0 && <i key={k} className={`ospa-${k}`} style={{ width: `${(v / r.workers) * 100}%` }} />)}
    </div>
  );
}

function Record({ s }: { s: State }) {
  const w = s.live.workers[s.selected - 1];
  const spec = JOBS[s.job];
  return (
    <dl className="ospa-rec">
      <dt>Worker</dt><dd>W{w.id}</dd>
      <dt>State</dt><dd>{w.state}</dd>
      <dt>Registers</dt>
      <dd>{w.state === "running" ? "in the CPU right now, so the saved copy is out of date" : `saved here, to resume at ${w.savedAt}`}</dd>
      <dt>Address space</dt><dd>its own, kept while it waits</dd>
      <dt>Waiting for</dt>
      <dd>{w.state === "blocked" ? `${spec.waitsFor}, ${w.wait} ms more` : w.state === "ready" ? `the core, place ${s.live.ready.indexOf(w.id) + 1} in the queue` : `nothing, ${w.burst} ms of CPU left`}</dd>
    </dl>
  );
}

function Result({ r, runs }: { r: Run; runs: Run[] }) {
  const fill = fillsCore(r.job);
  const full = r.cpu > 0.99;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your result</span>
      <p>
        Your {r.workers} worker{r.workers > 1 ? "s" : ""} always had a job, and the core was busy <b>{pct(r.cpu)}</b> of the time.
        On average <b>{n1(r.running)}</b> ran, <b>{n1(r.ready)}</b> were ready and <b>{n1(r.blocked)}</b> were blocked.
        {" "}You finished <b>{n1(r.perSec)}</b> jobs a second, {r.msPerJob} ms each.
        {full && r.ready >= 1 && <> The {n1(r.ready)} ready workers add waiting time and no throughput.</>}
      </p>
      <p className="pg-takeaway">
        One core fills up at 1 + wait ÷ CPU = {fill} worker{fill > 1 ? "s" : ""} for this job. Below that, the workers are blocked and the core idles. Above it, they queue as ready.
        {!full ? " Now add workers until the core is full." : r.job !== "export" && !runs.some((x) => x.job === "export") ? " Now switch to the CPU-only export and see what extra workers buy." : ""}
      </p>
    </div>
  );
}

export default function ProcessAbstractionPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const base = s.runs.some((r) => r.job === "webhook" && r.workers === 4);
  const movedIds = new Set(s.moved.map((m) => m.id));

  return (
    <PgFrame title="Workers on one core" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Worker processes share one core. Each always has a job: a burst of CPU, then a wait for a reply. <b>Step through the changes to see where workers spend their time</b>, then measure ten seconds.
      </p>

      <PgPredict<Guess>
        question="Four workers send webhooks, 5 ms of CPU and 95 ms of waiting each. No worker is ever without a job. How much of the time is the core busy?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={base} answer="fifth"
        explain="Each worker needs the core for 5 ms in every 100. Four of them need 20 ms. For the rest they are all blocked, and the core has nothing to run."
      />

      <div className="pg-actions">
        <PgChoice<JobKind> label="Job" value={s.job} options={(Object.keys(JOBS) as JobKind[]).map((k) => ({ value: k, label: JOBS[k].label }))} onChange={(job) => dispatch({ type: "job", job })} />
        <PgChoice<string> label="Workers" value={String(s.n)} options={WORKER_COUNTS.map((n) => ({ value: String(n), label: `${n} worker${n > 1 ? "s" : ""}` }))} onChange={(n) => dispatch({ type: "workers", n: Number(n) })} />
      </div>
      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "next" })}>Next change</PgButton>
        <PgButton primary onClick={() => dispatch({ type: "run" })}>Measure 10 seconds</PgButton>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Time {s.live.t} ms</span>
          <div className="ospa-lanes">
            {LANES.map((l) => {
              const here = l.state === "ready" ? s.live.ready.map((id) => s.live.workers[id - 1]) : s.live.workers.filter((w) => w.state === l.state);
              return (
                <div key={l.state} className={`ospa-lane ${l.state}`}>
                  <span className="label">{l.title} · {here.length}</span>
                  <p>{l.text}</p>
                  <div className="ospa-chips">
                    {here.map((w) => (
                      <button key={w.id} aria-pressed={s.selected === w.id} aria-label={`Worker ${w.id}, ${w.state}`}
                        className={"ospa-chip" + (movedIds.has(w.id) ? " moved" + (reduced ? "" : " ospa-fresh") : "")}
                        onClick={() => dispatch({ type: "select", id: w.id })}>W{w.id}</button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <div aria-live="polite">
            {s.moved.length === 0
              ? <p className="pg-empty">All workers start ready. Press Next change.</p>
              : <ul className="ospa-moves">{s.moved.map((m, i) => <li key={i}><b>W{m.id}</b> {m.from} → {m.to}: {m.why}.</li>)}</ul>}
          </div>
        </div>
        <div className="pg-card">
          <span className="label">The kernel&apos;s record of one process</span>
          <Record s={s} />
          <p className="pg-note">Click any worker to read its record.</p>
        </div>
      </div>

      {s.last && (
        <div className="pg-card">
          <span className="label">Where the workers spent 10 seconds</span>
          <Shares r={s.last} />
          <dl className="pg-stats">
            <div className={s.last.cpu < 0.5 ? "bad" : ""}><dt>Core busy</dt><dd>{pct(s.last.cpu)}</dd></div>
            <div><dt>Running</dt><dd>{n1(s.last.running)}</dd></div>
            <div className={s.last.ready >= 1 ? "bad" : ""}><dt>Ready</dt><dd>{n1(s.last.ready)}</dd></div>
            <div><dt>Blocked</dt><dd>{n1(s.last.blocked)}</dd></div>
          </dl>
          {s.runs.length > 1 && (
            <div className="ospa-scroll">
              <table className="ospa-table">
                <caption className="label" style={{ textAlign: "left" }}>Your runs</caption>
                <thead><tr><th>Job</th><th>Workers</th><th>Core busy</th><th>Ready</th><th>Blocked</th><th>Jobs/s</th><th>ms each</th></tr></thead>
                <tbody>{s.runs.map((r) => (
                  <tr key={r.job + r.workers}><td>{JOBS[r.job].label}</td><td>{r.workers}</td><td>{pct(r.cpu)}</td><td>{n1(r.ready)}</td><td>{n1(r.blocked)}</td><td>{n1(r.perSec)}</td><td>{r.msPerJob}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <Result r={s.last} runs={s.runs} />
          <p className="pg-note">The model has one core and switches cost nothing. Real switches cost microseconds, and each extra worker costs memory.</p>
        </div>
      )}

      <PgSources links={[
        { title: "OSTEP homework, process-run.py", href: "https://github.com/remzi-arpacidusseau/ostep-homework/tree/master/cpu-intro" },
        { title: "Process State Lifecycle Simulation", href: "https://os-emulator.vercel.app/process_lifecycle/index.html" },
      ]} />
    </PgFrame>
  );
}
