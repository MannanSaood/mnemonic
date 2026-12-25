"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CAUSES, CPUS, FIXES, OURS, PARTS, RESOURCES, cpuBusy, cpus, init, machinePressure, pct, pressure, request, servicePressure, solved, step, total, type Cause, type Fix, type Guess, type Part, type Resource, type Scope } from "./model";

const FILE: Record<Resource, [string, string]> = {
  cpu: ["/proc/pressure/cpu", "invoices.service/cpu.pressure"],
  memory: ["/proc/pressure/memory", "invoices.service/memory.pressure"],
  io: ["/proc/pressure/io", "invoices.service/io.pressure"],
};
const NAME: Record<Part, string> = { run: "running", cpu: "ready, waiting for CPU time", memory: "waiting for memory", io: "waiting for the disk", remote: "waiting for the tax service" };
const FIX: Record<Fix, string> = { bigger: "Buy twice the CPUs", cpumax: "Raise the service's cpu.max", memhigh: "Raise the service's memory.high", backup: "Slow the backup down with io.max", tax: "Get the tax service fixed" };
const WHY: Record<Cause, string> = {
  memory: "The service was over its own memory.high. The kernel held it back, with plenty of memory free on the machine.",
  cpu: "The service had used up its own cpu.max. It had to stand still while other CPUs were idle.",
  io: "The backup filled the disk's queue, and every service that reads files waited behind it. This one shows on the machine as well.",
  remote: "No pressure file counts this wait. The service was short of nothing, it was waiting for an answer over the network.",
};

export default function TriagePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const t = request(st), all = total(t), slow = total(request({ cause: st.cause, fix: null })), done = solved(st);
  const worst = RESOURCES.reduce((a, b) => (servicePressure({ cause: st.cause, fix: null }, b) > servicePressure({ cause: st.cause, fix: null }, a) ? b : a));
  const now = { cause: st.cause, fix: null };

  return (
    <PgFrame title="Whose pressure is it?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question={`A machine with ${CPUS} CPUs runs 40 services. One of them, invoices, is five times slower than usual. Memory pressure of the machine reads 5%. What does it read for invoices alone?`}
        options={[{ value: "same", label: "About 5%" }, { value: "high", label: "About 80%" }, { value: "zero", label: "0%, it is fine" }]}
        value={st.guess}
        onChange={(value) => dispatch({ type: "guess", value })}
        revealed={st.seen.includes("service")}
        answer="high"
        explain={`The machine's number is an average over ${CPUS} CPUs, and invoices keeps ${OURS} of them occupied. So 80% of its time shrinks to 5%.`}
      />
      <p className="pg-rule"><b>Invoices is slow. Zoom in until you know what it waits for, then pick a fix.</b></p>

      <div className="linux-triage-row">
        <PgChoice<Cause> label="Incident" value={st.cause} onChange={(value) => dispatch({ type: "incident", value })} options={CAUSES.map((c, i) => ({ value: c, label: `Incident ${i + 1}` }))} />
        <PgChoice<Scope> label="Look at" value={st.scope} onChange={(value) => dispatch({ type: "scope", value })} options={[{ value: "machine", label: "Machine" }, { value: "service", label: "invoices" }, { value: "worker", label: "One worker" }]} />
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">{st.scope === "machine" ? `The machine · ${cpus(st)} CPUs · 40 services` : st.scope === "service" ? "The group invoices.service" : `One request in one worker · ${all} ms`}</span>
        {st.scope !== "worker" ? (
          <>
            <ul className="linux-triage-bars">
              {RESOURCES.map((r) => {
                const p = pressure(st, r);
                return (
                  <li key={r}>
                    <b>{r === "io" ? "I/O" : r === "cpu" ? "CPU" : "Memory"}</b>
                    <span className="linux-triage-bar" aria-hidden="true"><i className={p > 0.3 ? "hot" : ""} style={{ width: `${Math.max(p * 100, 0.5)}%` }} /></span>
                    <span className="linux-triage-val">{pct(p)}</span>
                    <code>{FILE[r][st.scope === "machine" ? 0 : 1]}</code>
                  </li>
                );
              })}
            </ul>
            <p className="pg-note">{st.scope === "machine" ? `CPUs ${pct(cpuBusy(st))} busy, 100 GB of memory available. The bars show the share of time lost to waiting.` : "The same three counters, kept for this group alone."}</p>
          </>
        ) : (
          <>
            <div className="linux-triage-strip" aria-hidden="true">
              {PARTS.filter((p) => t[p] > 0).map((p) => <i key={p} className={p} style={{ flexGrow: t[p] }} />)}
            </div>
            <ul className="linux-triage-key">
              {PARTS.filter((p) => t[p] > 0).map((p) => <li key={p}><i className={p} aria-hidden="true" /><b>{t[p]} ms</b> {NAME[p]}</li>)}
            </ul>
          </>
        )}
      </div>

      <div className="pg-card">
        <span className="label">Pick a fix</span>
        <div className="pg-actions">
          {FIXES.map((f) => <button key={f} className={"pg-btn" + (st.fix === f ? " primary" : "")} aria-pressed={st.fix === f} onClick={() => dispatch({ type: "fix", value: f })}>{FIX[f]}</button>)}
        </div>
        <p className="linux-triage-out" aria-live="polite">
          {!st.fix ? <>A request takes <b>{slow} ms</b>. It used to take 40.</>
            : done ? <><b>{slow} ms → {all} ms.</b> {WHY[st.cause]}</>
            : st.fix === "bigger" ? <><b>Still {all} ms.</b> The machine&apos;s numbers now look better, because the same trouble is averaged over {cpus(st)} CPUs.</>
            : <><b>Still {all} ms.</b> That was not what it waited for.</>}
        </p>
      </div>

      {st.tries.length > 0 && done && (
        <div className="pg-result" aria-live="polite">
          <p className="pg-takeaway">
            {st.cause === "remote"
              ? <>Every pressure number of the service was close to zero, and a request still took {slow} ms. When no resource is short, look at whom the threads wait for.</>
              : <>The highest pressure of the service was {pct(servicePressure(now, worst))}. For the machine, the same file said {pct(machinePressure(now, worst))}. {st.cause === "io" ? "Here the machine's number was a hint too, because many services waited." : "The machine was fine all along. Ask the group that is slow."}</>}
            {" "}You tried {st.tries.length === 1 ? "one fix" : `${st.tries.length} fixes`}.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Facebook, Getting started with PSI", href: "https://facebookmicrosites.github.io/psi/docs/overview" },
        { title: "Brendan Gregg, the TSA method", href: "https://www.brendangregg.com/tsamethod.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.linux-triage-row { display: flex; flex-wrap: wrap; gap: 8px 14px; }
.linux-triage-bars { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.linux-triage-bars li { display: grid; grid-template-columns: 4.6em minmax(0, 1fr) 4em; gap: 2px 10px; align-items: center; }
.linux-triage-bars code { grid-column: 2 / -1; background: none; padding: 0; font-size: .68rem; color: var(--ink-2); overflow-wrap: anywhere; }
.linux-triage-bar { display: block; height: 18px; border: 1px solid var(--line); background: var(--surface); }
.linux-triage-bar i { display: block; height: 100%; background: var(--accent); transition: width .3s ease; }
.linux-triage-bar i.hot { background: var(--pain); }
.linux-triage-val { font-family: var(--f-code); font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
.linux-triage-strip { display: flex; width: 100%; height: 34px; border: 1px solid var(--line); }
.linux-triage-strip i { flex: 0 1 0; min-width: 2px; }
.linux-triage-strip .run, .linux-triage-key .run { background: var(--good); }
.linux-triage-strip .cpu, .linux-triage-key .cpu { background: var(--pain); }
.linux-triage-strip .memory, .linux-triage-key .memory { background: repeating-linear-gradient(45deg, var(--pain) 0 5px, var(--surface) 5px 8px); }
.linux-triage-strip .io, .linux-triage-key .io { background: var(--ink-2); }
.linux-triage-strip .remote, .linux-triage-key .remote { background: var(--accent); }
.linux-triage-key { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .92rem; }
.linux-triage-key i { display: inline-block; width: 12px; height: 12px; margin-right: 8px; vertical-align: -1px; }
.linux-triage-out { margin: 0; min-height: 3em; }
@media (prefers-reduced-motion: reduce) { .linux-triage-bar i { transition: none; } }
`;
