"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CPUS, GOALS, MAX_CPUS, TASKS, SHOWN,
  bought, hostView, init, look, revealed, step, stuck, trend,
  type Guess, type Host, type HostId, type Lab, type View,
} from "./model";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "full", label: "Fully busy, 30 is far above 8" }, { value: "idle", label: "Idle" }, { value: "unknown", label: "The load does not say" },
];
const clock = (t: number) => (t < 60 ? `${t} s` : `${Math.floor(t / 60)} min${t % 60 ? ` ${t % 60} s` : ""}`);

function Tasks({ v }: { v: View }) {
  const kinds = [...Array(v.running).fill("run"), ...Array(v.queued).fill("queue"), ...Array(v.disk).fill("disk")];
  return (
    <>
      <div className="pla-tasks" role="img" aria-label={`${v.running} tasks run, ${v.queued} wait for a CPU, ${v.disk} wait for the disk`}>
        {kinds.length === 0 && <span className="pla-none">no task runs or waits</span>}
        {kinds.map((k, i) => <i key={i} className={k}>{k === "run" ? "R" : k === "queue" ? "·" : "D"}</i>)}
      </div>
      <p className="pla-key"><i className="run" /> {v.running} running <i className="queue" /> {v.queued} waiting for a CPU <i className="disk" /> {v.disk} waiting for the disk</p>
    </>
  );
}

function HostCard({ id, h, dispatch }: { id: HostId; h: Host; dispatch: (a: Parameters<typeof step>[1]) => void }) {
  const v = hostView(id, h), name = `Host ${id.toUpperCase()}`;
  const note = !h.open ? "" : id === "a"
    ? (h.cpus > CPUS ? (v.queued ? `${v.queued} tasks still wait for a CPU, down from 22.` : `All 30 run now. The load is still 30, because running tasks count too.`) : h.diskFixed ? "Nothing changed. No task was waiting for the disk." : "22 tasks stand in line for 8 CPUs.")
    : (h.diskFixed ? "The disk answers, the tasks finish, and the load drains away." : h.cpus > CPUS ? `${bought(h)} more CPUs, all idle. The same 30 tasks wait for the same disk.` : "Every task is stuck in a read. The CPUs have nothing to do.");
  return (
    <div className="pg-card pla-host">
      <span className="label">{name} · {h.cpus} CPUs</span>
      <p className="pla-load"><b>{v.count}</b> load</p>
      {!h.open ? <PgButton onClick={() => dispatch({ type: "open", id })}>Look at the tasks of {name}</PgButton> : (
        <div aria-live="polite">
          <Tasks v={v} />
          <dl className="pg-stats">
            <div><dt>CPUs busy</dt><dd>{pct(v.busy)}</dd></div>
            <div className={v.psiCpu > 0.2 ? "bad" : ""}><dt>CPU pressure</dt><dd>{pct(v.psiCpu)}</dd></div>
            <div className={v.psiIo > 0.2 ? "bad" : ""}><dt>I/O pressure</dt><dd>{pct(v.psiIo)}</dd></div>
          </dl>
          <p className="pla-note">{note}</p>
          <div className="pla-row">
            <PgButton onClick={() => dispatch({ type: "cpus", id })} disabled={h.cpus >= MAX_CPUS}>Double the CPUs</PgButton>
            <PgButton onClick={() => dispatch({ type: "disk", id })} disabled={h.diskFixed}>Fix the disk</PgButton>
          </div>
        </div>
      )}
    </div>
  );
}

const W = 600, H = 130;
function Chart({ lab }: { lab: Lab }) {
  const n = Math.max(24, Math.min(SHOWN, lab.points.length)), max = Math.max(32, ...lab.points.map((p) => p.count));
  const x = (i: number) => (i / (n - 1)) * W, y = (v: number) => H - (v / max) * (H - 18);
  const line = (k: number) => lab.points.map((p, i) => `${x(i).toFixed(1)},${y(p.load[k]).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H + 4}`} className="pla-chart" role="img" aria-label={`Load after ${clock(lab.t)}: ${lab.load.map((l) => l.toFixed(1)).join(", ")} over 1, 5 and 15 minutes`}>
      {lab.points.map((p, i) => p.count > 0 && <rect key={i} x={x(i)} width={W / (n - 1) + 0.4} y={y(p.count)} height={H - y(p.count)} className="pla-real" />)}
      <line x1={0} x2={W} y1={y(CPUS)} y2={y(CPUS)} className="pla-cpus" />
      <text x={W - 4} y={y(CPUS) - 5} textAnchor="end">8 CPUs</text>
      {[2, 1, 0].map((k) => <polyline key={k} points={line(k)} className={`pla-l${k}`} />)}
    </svg>
  );
}

export default function LoadAveragePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { a, b } = st.hosts, lab = st.lab, v = look(lab.mix, CPUS), tr = trend(lab.load);
  const va = hostView("a", a);
  return (
    <PgFrame title="Same load, different trouble" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">The same alarm for two hosts: load 30 on 8 CPUs, steady for an hour. Your button buys CPUs. Find out who needs them.</p>

      <PgPredict<Guess>
        question="Host B has 8 CPUs and a load of 30. How busy are its CPUs?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="unknown"
        explain="On this host they are idle, and with the same load host A is fully busy. Linux counts tasks that run, tasks that wait for a CPU and tasks stuck on the disk, and adds them up."
      />

      <div className="pla-hosts">
        <HostCard id="a" h={a} dispatch={dispatch} />
        <HostCard id="b" h={b} dispatch={dispatch} />
      </div>

      <div className="pg-card">
        <span className="label">Break it · make a load that misleads</span>
        <div className="pla-row"><span className="pla-k">Need a CPU</span>
          <PgChoice label="Tasks that need a CPU" value={String(lab.mix.cpu)} onChange={(x) => dispatch({ type: "mix", patch: { cpu: Number(x) } })} options={["0", "4", "30"].map((x) => ({ value: x, label: `${x} tasks` }))} /></div>
        <div className="pla-row"><span className="pla-k">Stuck on disk</span>
          <PgChoice label="Tasks stuck on the disk" value={String(lab.mix.disk)} onChange={(x) => dispatch({ type: "mix", patch: { disk: Number(x) } })} options={["0", "4", "30"].map((x) => ({ value: x, label: `${x} tasks` }))} /></div>
        <div className="pla-row"><span className="pla-k">Let time pass</span>
          <PgButton primary onClick={() => dispatch({ type: "advance", seconds: 10 })}>+10 s</PgButton>
          <PgButton onClick={() => dispatch({ type: "advance", seconds: 60 })}>+1 min</PgButton>
          <PgButton onClick={() => dispatch({ type: "advance", seconds: 600 })}>+10 min</PgButton></div>
        <Chart lab={lab} />
        <p className="pla-key"><i className="real" /> tasks at that moment <i className="l0" /> 1 min <i className="l1" /> 5 min <i className="l2" /> 15 min</p>
        <dl className="pg-stats" aria-live="polite">
          <div><dt>Load 1, 5, 15</dt><dd>{lab.load.map((l) => l.toFixed(1)).join(", ")}</dd></div>
          <div><dt>CPUs busy</dt><dd>{pct(v.busy)}</dd></div>
          <div className={lab.psiCpu > 0.2 ? "bad" : ""}><dt>CPU pressure, 10 s</dt><dd>{pct(lab.psiCpu)}</dd></div>
          <div className={lab.psiIo > 0.2 ? "bad" : ""}><dt>I/O pressure, 10 s</dt><dd>{pct(lab.psiIo)}</dd></div>
        </dl>
        <p className="pla-note">{lab.t === 0 ? "Choose some tasks, then let time pass." : `After ${clock(lab.t)} the load is ${tr}. ${v.count} tasks count at this moment.`}</p>
        <ul className="pla-goals">{GOALS.map((g) => <li key={g.id} className={st.goals.includes(g.id) ? "done" : ""}><span>{g.text}</span><b>{st.goals.includes(g.id) ? "✓ made" : "not yet"}</b></li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your purchase</span>
        <p>
          {bought(a) + bought(b) === 0 ? "You have bought no CPUs yet. " : ""}
          {bought(a) > 0 ? `${bought(a)} more CPUs took host A from 22 tasks waiting for a CPU to ${va.queued}. ` : ""}
          {bought(b) > 0 ? `${bought(b)} more CPUs on host B freed none of its ${TASKS} stuck tasks. ` : ""}
          {b.diskFixed ? `The disk was the cure for host B, and ${stuck(hostView("b", b))} tasks are stuck now.` : ""}
        </p>
        <p className="pg-takeaway">The load says how many tasks run or wait. It does not say for what. Read the CPU and I/O pressure before you buy anything.</p>
      </div>

      <PgSources links={[
        { title: "Brendan Gregg, Linux load averages", href: "https://www.brendangregg.com/blog/2017-08-08/linux-load-averages.html" },
        { title: "the kernel's notes on pressure stall information", href: "https://docs.kernel.org/accounting/psi.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pla-hosts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.pla-host { align-content: start; }
.pla-load { margin: 0; font-family: var(--f-code); color: var(--ink-2); }
.pla-load b { font-size: 1.7rem; color: var(--ink); }
.pla-tasks { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 3px; min-height: 60px; align-content: start; }
.pla-none { grid-column: 1 / -1; color: var(--ink-2); }
.pla-tasks i { font: 600 .68rem/18px var(--f-code); text-align: center; border: 1px solid var(--line); }
.pla-tasks .run { background: var(--accent); color: var(--surface); }
.pla-tasks .queue { background: var(--surface); color: var(--ink-2); border-style: dashed; border-color: var(--ink-2); }
.pla-tasks .disk { background: var(--pain-bg); color: var(--pain); border-color: var(--pain); }
.pla-key { margin: 6px 0; font-size: .8rem; color: var(--ink-2); }
.pla-key i { display: inline-block; width: 12px; height: 10px; margin: 0 2px 0 6px; border: 1px solid var(--line); }
.pla-key .run, .pla-key .l0 { background: var(--accent); }
.pla-key .queue { border: 1px dashed var(--ink-2); }
.pla-key .disk { background: var(--pain-bg); border-color: var(--pain); }
.pla-key .real { background: var(--line); }
.pla-key .l1 { background: var(--ink-2); }
.pla-key .l2 { background: var(--pain); }
.pla-note { margin: 6px 0; }
.pla-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.pla-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); min-width: 8em; }
.pla-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.pla-chart text { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); }
.pla-chart polyline { fill: none; stroke-width: 2; }
.pla-real { fill: var(--line); }
.pla-cpus { stroke: var(--ink-2); stroke-dasharray: 4 4; }
.pla-l0 { stroke: var(--accent); }
.pla-l1 { stroke: var(--ink-2); }
.pla-l2 { stroke: var(--pain); }
.pla-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pla-goals li { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--line); padding: 3px 0; }
.pla-goals b { white-space: nowrap; color: var(--ink-2); font-weight: 400; }
.pla-goals li.done b { color: var(--good); font-weight: 600; }
@media (max-width: 560px) { .pla-hosts { grid-template-columns: 1fr; } .pla-chart text { font-size: 16px; } }
`;
