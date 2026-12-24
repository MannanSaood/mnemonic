"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { JOB_PID, NEIGHBOURS, PIECE, PIECES, init, leaks, memory, probes, step, type State } from "./model";

type Guess = "nothing" | "vm" | "process";

function Range({ label, value, min, max, stepBy, onChange, disabled }: { label: string; value: number; min: number; max: number; stepBy: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <label className="kcap-range">
      <span>{label} <b>{value} MB</b></span>
      <input type="range" min={min} max={max} step={stepBy} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function HostTable({ s }: { s: State }) {
  const m = memory(s);
  const rows = [
    ...NEIGHBOURS.map((p) => ({ ...p, group: "system.slice", dead: m.victim === p.name, job: false })),
    { pid: JOB_PID, name: "sh (the job)", mb: m.peak, group: s.on.mem ? "jobs/7f3a" : "system.slice", dead: m.victim === "job", job: true },
  ];
  return (
    <table className="kcap-table">
      <thead><tr><th>PID</th><th>Process</th><th>Memory</th><th>cgroup</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.pid} className={(r.job ? "job" : "") + (r.dead ? " dead" : "")}>
            <td>{r.pid}</td><td>{r.name}{r.dead ? " · killed" : ""}</td><td>{r.mb} MB</td><td>{r.group}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Result({ s }: { s: State }) {
  const open = leaks(s);
  const off = PIECES.filter((p) => !s.on[p]);
  const m = memory(s);
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your container, in your numbers</span>
      <p>
        {off.length === 0
          ? <>With all four pieces on, <b>0 of 5</b> commands reached outside the job. </>
          : <>Without {off.map((p) => PIECE[p].name).join(", ")}, <b>{open.length} of 5</b> commands reached outside the job: {open.map((p) => p.cmd).join(", ")}. </>}
        {m.end === "neighbour-killed" ? `Asking for ${s.hog} MB with no limit got ${m.victim} killed. ` : m.end === "job-killed" ? `Asking for ${s.hog} MB killed only the job, at ${m.peak} MB. ` : ""}
        The host saw PID {JOB_PID} the whole time.
      </p>
      <p className="pg-takeaway">A container is an ordinary process. Namespaces and its own root decide what it can see, a cgroup decides what it can use, and each one hides only its own part.</p>
    </div>
  );
}

export default function ContainersAreProcessesPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const goals: [string, boolean][] = [
    ["Let the job read the deploy key", !!s.seen.files],
    ["Let the job signal PostgreSQL", !!s.seen.kill],
    ["Get a neighbour killed by the job's memory use", s.started && memory(s).end === "neighbour-killed"],
    ["Make ps list the host's processes while the job is still PID 1", s.started && s.on.pid && !s.on.root],
  ];
  return (
    <PgFrame title="Take a container apart" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary disabled={s.started} onClick={() => dispatch({ type: "start" })}>Start the job</PgButton>}>
      <PgPredict<Guess>
        question="A deploy job runs in a container with every piece in place. You run ps on the host. What do you see of the job?"
        options={[
          { value: "nothing", label: "Nothing: it is inside the container" },
          { value: "vm", label: "One entry for the container, like a VM" },
          { value: "process", label: "The job itself, as an ordinary process" },
        ]}
        value={guess} onChange={setGuess} revealed={s.started} answer="process"
        explain={<>The job calls itself PID 1, and the host lists the same process as PID {JOB_PID}. Now remove one piece at a time and see what the job can reach.</>}
      />

      <div className="kcap-pieces" role="group" aria-label="Pieces of the container">
        {PIECES.map((p) => (
          <button key={p} className={"kcap-piece" + (s.on[p] ? " on" : "")} aria-pressed={s.on[p]} onClick={() => dispatch({ type: "toggle", piece: p })}>
            <b>{s.on[p] ? "✓" : "✕"} {PIECE[p].name}</b><small>{PIECE[p].how}</small>
          </button>
        ))}
      </div>
      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "all", on: false })}>Remove all four</PgButton>
        <PgButton onClick={() => dispatch({ type: "all", on: true })}>Put all back</PgButton>
      </div>
      <div className="kcap-ranges">
        <Range label="The job tries to use" value={s.hog} min={100} max={6000} stepBy={100} onChange={(mb) => dispatch({ type: "hog", mb })} />
        <Range label="memory.max" value={s.limit} min={64} max={2048} stepBy={64} disabled={!s.on.mem} onChange={(mb) => dispatch({ type: "limit", mb })} />
      </div>

      {s.started ? (
        <>
          <div className="kcap-probes">
            {probes(s).map((p) => (
              <div key={p.id} className={"kcap-probe" + (p.leak ? " leak" : "")}>
                <p className="kcap-cmd"><code>$ {p.cmd}</code><span className={"pg-status" + (p.leak ? "" : " done")}>{p.leak ? "leaks" : p.id === "kernel" ? "always shared" : "contained"}</span></p>
                <div className="kcap-two">
                  <div><span className="label">Inside the job</span><code>{p.inside}</code></div>
                  <div><span className="label">On the host</span><span>{p.host}</span></div>
                </div>
                <p className="pg-note">{p.why}</p>
              </div>
            ))}
          </div>
          <div className="pg-card">
            <span className="label">ps on the host, after the job ran</span>
            <HostTable s={s} />
          </div>
          <Result s={s} />
        </>
      ) : (
        <p className="pg-empty">Make your prediction, then press <b>Start the job</b>. It runs six commands, and every change after that runs them again.</p>
      )}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="kcap-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "iximiuz Labs: build a container from scratch in Go", href: "https://labs.iximiuz.com/tutorials/build-a-container-from-scratch-in-go-1b92e418" },
        { title: "the namespaces(7) manual page", href: "https://man7.org/linux/man-pages/man7/namespaces.7.html" },
      ]} />
      <style>{`
        .kcap-pieces { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
        .kcap-piece { display: grid; gap: 2px; text-align: left; padding: 8px 10px; border: 1px dashed var(--pain); background: var(--pain-bg); color: var(--ink); }
        .kcap-piece.on { border: 1px solid var(--accent); background: var(--surface); }
        .kcap-piece small { font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); overflow-wrap: anywhere; }
        .kcap-ranges { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .kcap-range { display: grid; gap: 2px; }
        .kcap-range span { display: flex; justify-content: space-between; font-family: var(--f-code); font-size: .72rem; }
        .kcap-range input { width: 100%; accent-color: var(--accent); }
        .kcap-probes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
        .kcap-probe { border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--bg); padding: 8px 10px; display: grid; gap: 6px; align-content: start; min-width: 0; }
        .kcap-probe.leak { border-left-color: var(--pain); background: var(--pain-bg); }
        .kcap-cmd { margin: 0; display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
        .kcap-probe code { font-size: .74rem; overflow-wrap: anywhere; }
        .kcap-two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: .88rem; }
        .kcap-two > div { display: grid; gap: 2px; align-content: start; min-width: 0; }
        .kcap-probe .pg-note { margin: 0; }
        .kcap-table { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .72rem; }
        .kcap-table th, .kcap-table td { text-align: left; padding: 3px 6px; border-bottom: 1px solid var(--line); }
        .kcap-table tr.job td { color: var(--accent); font-weight: 600; }
        .kcap-table tr.dead td { color: var(--pain); }
        .kcap-goals { list-style: none; padding-left: 0 !important; }
        .kcap-goals li.done { color: var(--good); }
        @media (max-width: 700px) {
          .kcap-pieces { grid-template-columns: 1fr 1fr; }
          .kcap-probes, .kcap-ranges { grid-template-columns: 1fr; }
          .kcap-table { font-size: .62rem; }
          .kcap-table th, .kcap-table td { padding: 3px; }
        }
      `}</style>
    </PgFrame>
  );
}
