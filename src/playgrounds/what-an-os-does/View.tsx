"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CLASSES, CLASS_LABEL, LINES, SHARE_ANSWER, SLICE, STEPS, UNIT_COSTS,
  configKey, fmtUs, init, logPos, score, step, summary,
  type Cls, type Config, type Mark, type RunResult, type Share,
} from "./model";

const CSS = `
.osd-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); }
.osd-legend i, .osd-sw { display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; border: 1px solid var(--line); }
.osd-c-user { background: var(--good); }
.osd-c-syscall { background: var(--pain); }
.osd-c-fault { background: repeating-linear-gradient(45deg, var(--pain), var(--pain) 2px, var(--surface) 2px, var(--surface) 4px); }
.osd-c-switch { background: var(--ink); }
.osd-c-cpuwait { background: repeating-linear-gradient(90deg, var(--ink-2), var(--ink-2) 2px, var(--surface) 2px, var(--surface) 5px); }
.osd-c-device { background: var(--accent); }
.osd-c-none { background: var(--line); }
.osd-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.osd-step { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 4px; }
.osd-step.k { border-left: 3px solid var(--pain); }
.osd-step.u { border-left: 3px solid var(--surface-2); }
.osd-top { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 10px; align-items: center; }
.osd-title { font-size: .9rem; }
.osd-title code { font-size: .72rem; color: var(--ink-2); margin-left: 6px; }
.osd-step .pg-choice button { font-size: .62rem; padding: 2px 8px; }
.osd-scale { position: relative; height: 12px; border: 1px solid var(--line); background: var(--bg); background-image: linear-gradient(90deg, var(--grid) 1px, transparent 1px); background-size: calc(100% / 7) 100%; }
.osd-scale > span { position: absolute; left: 0; top: 0; bottom: 0; transition: width .4s var(--ease); }
.osd-ticks { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .56rem; color: var(--ink-2); }
.osd-meta { font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); display: flex; flex-wrap: wrap; gap: 2px 10px; }
.osd-meta b { color: var(--ink); font-weight: 600; }
.osd-why { font-size: .82rem; color: var(--ink-2); margin: 0; }
.osd-tag { font-family: var(--f-code); font-size: .6rem; letter-spacing: .06em; text-transform: uppercase; padding: 1px 5px; border: 1px solid var(--line); }
.osd-tag.ok { border-color: var(--accent); color: var(--accent); }
.osd-tag.no { border-color: var(--pain); color: var(--pain); }
.osd-stack { display: flex; height: 22px; border: 1px solid var(--line); background: var(--bg); overflow: hidden; }
.osd-stack > span { height: 100%; transition: flex-basis .4s var(--ease); }
.osd-toggles { display: grid; gap: 6px; }
.osd-tog { display: flex; gap: 8px; align-items: flex-start; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; cursor: pointer; color: var(--ink); font: inherit; font-size: .85rem; }
.osd-tog[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); }
.osd-tog .box { flex: none; width: 14px; height: 14px; border: 1px solid var(--ink-2); margin-top: 2px; }
.osd-tog[aria-pressed="true"] .box { background: var(--accent); border-color: var(--accent); }
.osd-units { width: 100%; border-collapse: collapse; font-size: .8rem; }
.osd-units td { border-bottom: 1px solid var(--line); padding: 3px 4px; vertical-align: middle; }
.osd-units td:nth-child(2) { text-align: right; font-family: var(--f-code); font-size: .7rem; white-space: nowrap; }
.osd-units td:last-child { width: 38%; }
.osd-runs { width: 100%; border-collapse: collapse; font-size: .8rem; }
.osd-runs th, .osd-runs td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.osd-runs th:first-child, .osd-runs td:first-child { text-align: left; }
.osd-runs th { font-family: var(--f-code); font-size: .58rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.osd-scroll { overflow-x: auto; }
.pg-grid.osd-grid { grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); }
@media (max-width: 700px) { .pg-grid.osd-grid { grid-template-columns: 1fr; } }
.osd-fade { animation: pg-hop .3s var(--ease) both; }
@media (prefers-reduced-motion: reduce) { .osd-fade { animation: none; } .osd-scale > span, .osd-stack > span { transition: none; } }
`;

const TICKS = ["10 ns", "100 ns", "1 µs", "10 µs", "100 µs", "1 ms", "10 ms", "100 ms"];
const pct = (x: number) => `${Math.round(x * 100)}%`;

function LogBar({ us, cls, label }: { us: number; cls: Cls | "none"; label: string }) {
  return (
    <div className="osd-scale" role="img" aria-label={`${label}: ${fmtUs(us)}`}>
      <span className={`osd-c-${cls}`} style={{ width: `${logPos(us) * 100}%` }} />
    </div>
  );
}

function Ticks() {
  return <div className="osd-ticks" aria-hidden="true">{TICKS.map((t) => <span key={t}>{t}</span>)}</div>;
}

const TOGGLES: { key: keyof Config; on: string; off: string }[] = [
  { key: "batched", off: "Spool: one write() per line", on: "Spool: build the batch in memory, one write()" },
  { key: "cached", off: "app.log: first read, cold on the SSD", on: "app.log: read again, now in the page cache" },
  { key: "neighbour", off: "Alone on its CPU core", on: "A CPU-bound job shares the core" },
];

function Breakdown({ r }: { r: RunResult }) {
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <div className="osd-stack" role="img" aria-label={`Whole batch ${fmtUs(r.total)}: ${CLASSES.filter((k) => r.us[k] > 0).map((k) => `${CLASS_LABEL[k]} ${pct(r.us[k] / r.total)}`).join(", ")}`}>
        {CLASSES.map((k) => r.us[k] > 0 && <span key={k} className={`osd-c-${k}`} style={{ flexBasis: `${(r.us[k] / r.total) * 100}%` }} title={`${CLASS_LABEL[k]} ${fmtUs(r.us[k])}`} />)}
      </div>
      <dl className="pg-stats" aria-live="polite">
        <div><dt>Batch took</dt><dd>{fmtUs(r.total)}</dd></div>
        <div className={r.osShare > 0.5 ? "bad" : ""}><dt>Not your code</dt><dd>{pct(r.osShare)}</dd></div>
        <div className={r.calls > 1000 ? "bad" : ""}><dt>System calls</dt><dd>{r.calls.toLocaleString("en")}</dd></div>
        <div><dt>Page faults</dt><dd>{r.faults}</dd></div>
        <div><dt>Context switches</dt><dd>{r.switches}</dd></div>
      </dl>
    </div>
  );
}

function Runs({ runs }: { runs: RunResult[] }) {
  if (runs.length < 2) return null;
  return (
    <div className="osd-scroll">
      <table className="osd-runs">
        <caption className="label" style={{ textAlign: "left" }}>Your runs</caption>
        <thead><tr><th>Spool</th><th>app.log</th><th>Core</th><th>Batch</th><th>Your code</th><th>Not your code</th></tr></thead>
        <tbody>
          {runs.map((r) => (
            <tr key={configKey(r.config)}>
              <td>{r.config.batched ? "one write" : "per line"}</td>
              <td>{r.config.cached ? "cached" : "cold"}</td>
              <td>{r.config.neighbour ? "shared" : "alone"}</td>
              <td>{fmtUs(r.total)}</td>
              <td>{fmtUs(r.us.user)}</td>
              <td>{pct(r.osShare)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Result({ runs, last, marks }: { runs: RunResult[]; last: RunResult; marks: Record<string, Mark | null> }) {
  const s = summary(runs, last);
  const sc = score(marks);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your result</span>
      <p>
        Your batch took <b>{fmtUs(last.total)}</b>, and <b>{pct(last.osShare)}</b> of it was not your code:
        {" "}{fmtUs(last.us.syscall)} in {last.calls.toLocaleString("en")} system calls,
        {" "}{fmtUs(last.us.fault)} in {last.faults} page faults,
        {" "}{fmtUs(last.us.switch)} switching,
        {" "}{fmtUs(last.us.device)} waiting on the disk and the network
        {last.us.cpuwait > 0 && <>, and {fmtUs(last.us.cpuwait)} waiting while the other job had the core</>}.
        {" "}The biggest step was &ldquo;{s.biggestTitle}&rdquo; at {fmtUs(s.biggest.total)}.
        {sc && <> You marked {sc.right} of {sc.marked} steps right.</>}
        {runs.length > 1 && s.fastest !== s.slowest && <> Across your runs the same 10,000 lines took from {fmtUs(s.fastest.total)} to {fmtUs(s.slowest.total)}, and your own code never changed.</>}
      </p>
      <p className="pg-takeaway">
        Your code costs nanoseconds per operation. Every trip into the kernel costs around a microsecond, and every wait on a device hundreds of microseconds to milliseconds. Count the trips and the waits, not the lines.
        {!last.config.batched ? " Now write the batch once instead of once per line." : !last.config.cached ? " Now read the log again, from the page cache." : !last.config.neighbour ? " Now share the core with a CPU-bound job." : ""}
      </p>
    </div>
  );
}

const SHARES: { value: Share; label: string }[] = [
  { value: "small", label: "Under 15%" },
  { value: "third", label: "15 to 50%" },
  { value: "most", label: "Over half" },
];

export default function WhatAnOsDoesPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const r = st.last;
  const defaultRun = st.runs.find((x) => !x.config.batched && !x.config.cached && !x.config.neighbour);
  const locked = st.runs.length > 0;

  return (
    <PgFrame title="One batch of a log shipper" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A log shipper ships {LINES.toLocaleString("en")} lines (1 MiB) of app.log to a collector in eight steps.
        <b> Mark each step: does it need the kernel, or is it only your code?</b> Then run the batch. Every step is timed and classified, and the bars use a log scale: each grid line is ten times the last.
      </p>

      <PgPredict<Share>
        question="With the settings as they start (one write() per line, a cold log, alone on the core), how much of the batch's time is not the shipper's own code?"
        options={SHARES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={!!defaultRun}
        answer={defaultRun ? SHARE_ANSWER(defaultRun.osShare) : "most"}
        explain={defaultRun ? `${pct(defaultRun.osShare)}. Parsing ${LINES.toLocaleString("en")} lines is ${fmtUs(defaultRun.us.user)} of your code, but ${LINES.toLocaleString("en")} separate write() calls are ${LINES.toLocaleString("en")} trips into the kernel, and the disk and network add their own waits.` : ""}
      />

      <div className="pg-grid osd-grid">
        <div className="pg-card">
          <span className="label">The program</span>
          <ol className="osd-steps">
            {STEPS.map((d, i) => {
              const sr = r?.steps[i];
              const mark = st.marks[d.id];
              return (
                <li key={d.id} className={"osd-step" + (r ? (d.asksKernel ? " k" : " u") : "")}>
                  <div className="osd-top">
                    <span className="osd-title">{i + 1}. {d.title}<code>{d.code}</code></span>
                    {!r && (
                      <PgChoice<Mark> label={`Step ${i + 1}: needs the kernel?`} value={(mark ?? "") as Mark}
                        options={[{ value: "user", label: "Only my code" }, { value: "kernel", label: "Needs the kernel" }]}
                        onChange={(m) => !locked && dispatch({ type: "mark", id: d.id, mark: m })}
                        disabledOptions={locked ? ["user", "kernel"] : []} />
                    )}
                    {r && (
                      <span className={"osd-tag" + (mark == null ? "" : (mark === "kernel") === d.asksKernel ? " ok" : " no")}>
                        {d.asksKernel ? "kernel" : "your code"}{mark != null && ((mark === "kernel") === d.asksKernel ? " · you said so" : " · you said otherwise")}
                      </span>
                    )}
                  </div>
                  {sr && (
                    <>
                      <LogBar us={sr.total} cls={sr.main} label={`Step ${i + 1}`} />
                      <div className="osd-meta">
                        <span><b>{fmtUs(sr.total)}</b></span>
                        {CLASSES.filter((k) => sr.us[k] > 0).map((k) => <span key={k}><i className={`osd-sw osd-c-${k}`} />{CLASS_LABEL[k]} {fmtUs(sr.us[k])}</span>)}
                        {sr.calls > 0 && <span>{sr.calls.toLocaleString("en")} syscall{sr.calls > 1 ? "s" : ""}</span>}
                        {sr.faults > 0 && <span>{sr.faults} faults</span>}
                      </div>
                      <p className="osd-why">{d.why}</p>
                    </>
                  )}
                </li>
              );
            })}
          </ol>
          {r && <Ticks />}
        </div>

        <div className="pg-card">
          <span className="label">Change the situation</span>
          <div className="osd-toggles">
            {TOGGLES.map((t) => (
              <button key={t.key} className="osd-tog" aria-pressed={st.config[t.key]} onClick={() => dispatch({ type: "toggle", key: t.key })}>
                <span className="box" aria-hidden="true" />
                <span>{st.config[t.key] ? t.on : t.off}</span>
              </button>
            ))}
          </div>
          <div><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the batch</PgButton></div>
          <div className="osd-legend">{CLASSES.map((k) => <span key={k}><i className={`osd-c-${k}`} />{CLASS_LABEL[k]}</span>)}</div>
          {!r && <p className="pg-empty">Run to see each step timed. Marking the steps is optional, but it locks once you run.</p>}
          {r && <div key={configKey(r.config)} className={reduced ? "" : "osd-fade"}><Breakdown r={r} /></div>}

          <span className="label">What one operation costs</span>
          <table className="osd-units">
            <tbody>
              {UNIT_COSTS.map((u) => (
                <tr key={u.what}>
                  <td>{u.what}<br /><span className="osd-why">{u.note}</span></td>
                  <td>~{fmtUs(u.us)}</td>
                  <td><LogBar us={u.us} cls={u.cls} label={u.what} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <Ticks />
        </div>
      </div>

      {r && (
        <div className="pg-card">
          <Runs runs={st.runs} />
          <Result runs={st.runs} last={r} marks={st.marks} />
          <p className="pg-note">
            Orders of magnitude for a current x86-64 server with an NVMe SSD, not a benchmark. The CPU-bound neighbour gets about {SLICE / 1000} ms slices, roughly what Linux gives on a machine with eight or more CPUs.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Colin Scott, Latency numbers every programmer should know (interactive)", href: "https://colin-scott.github.io/personal_website/research/interactive_latency.html" },
        { title: "OSTEP, Introduction to operating systems", href: "https://pages.cs.wisc.edu/~remzi/OSTEP/intro.pdf" },
        { title: "Simon Eskildsen, napkin-math", href: "https://github.com/sirupsen/napkin-math" },
      ]} />
    </PgFrame>
  );
}
