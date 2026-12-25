"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  FIXES, INCS, SETUP, STATES, WINDOW, apply, biggest, helped, init, result, revealed, shown, solved, step,
  type Fix, type Guess, type Inc, type Result, type St,
} from "./model";

const NAME: Record<St, string> = { run: "Running", ready: "Ready, no CPU free", lock: "Waiting for a lock", net: "Waiting for the network" };
const NEXT: Record<St, string> = {
  run: "The code itself takes the time. Take a CPU profile.",
  ready: "The threads could run and find no free CPU. Look at the run queue and the CPU limit.",
  lock: "Another thread has something this one needs. Find out who holds the lock, and what it does meanwhile.",
  net: "The answer comes from somewhere else. Trace the call that waits.",
};
const FIX: Record<Fix, string> = {
  render: "Render twice as fast", cpus: "Twice the CPUs", lock: "Fetch outside the lock", upload: "Upload twice as fast", workers: "Twice the workers",
};
const GUESSES: { value: Guess; label: string }[] = [
  { value: "half", label: "About 200 ms" }, { value: "bit", label: "About 375 ms" }, { value: "none", label: "Still 400 ms" },
];

function why(inc: Inc, fix: Fix): string {
  const a = result(inc, null), b = result(inc, fix);
  if (fix === "workers") {
    return b.ms > a.ms * 1.1
      ? `Each invoice now takes ${shown(b.ms)} ms, and the total stays at ${Math.round(b.perSec)} a second. The new threads joined the same wait.`
      : `Each invoice takes as long as before, and the total goes from ${Math.round(a.perSec)} to ${Math.round(b.perSec)} a second. Nothing was full, so there was room for more threads.`;
  }
  if (inc === "a" && fix === "render") return "Rendering takes 25 ms less, and the wait for the lock takes 25 ms more. The threads just come back to the queue earlier. Only one of them at a time can fetch a logo.";
  if (inc === "b" && fix === "render") return "An invoice needs less CPU, so the threads ahead of you leave the CPU sooner. The queue shrinks for everyone.";
  if (helped(inc, fix)) return `The fix reached the state that held the time: ${NAME[biggest(a)].toLowerCase()}.`;
  if (shown(b.ms) < shown(a.ms)) return `It worked, on a state that holds little. Most of the time is still in: ${NAME[biggest(a)].toLowerCase()}.`;
  return `This fix belongs to a state in which these threads spend no extra time. The time is in: ${NAME[biggest(a)].toLowerCase()}.`;
}

function Bar({ label, r, max, open }: { label: string; r: Result; max: number; open: boolean }) {
  return (
    <div className="ptsa-row">
      <span className="ptsa-k">{label}</span>
      <span className="ptsa-track">
        {open
          ? STATES.filter((k) => r.share[k] >= 1).map((k) => <i key={k} className={`ptsa-${k}`} style={{ width: `${(100 * r.share[k]) / max}%` }} />)
          : <i className="ptsa-shut" style={{ width: `${(100 * r.ms) / max}%` }} />}
      </span>
      <b>{shown(r.ms)} ms</b>
    </div>
  );
}

function Lanes({ r }: { r: Result }) {
  const n = Math.min(r.lanes.length, 16), h = 9;
  return (
    <svg viewBox={`0 0 ${WINDOW} ${n * h + 12}`} className="ptsa-lanes" preserveAspectRatio="none" role="img"
      aria-label={`What each of ${n} threads does during ${WINDOW} ms`}>
      {r.lanes.slice(0, n).map((l, i) => l.map((s, j) => (
        <rect key={`${i}-${j}`} x={s.from} width={s.to - s.from} y={i * h + 1} height={h - 2} className={`ptsa-${s.st}`} />
      )))}
    </svg>
  );
}

export default function ThreadStatesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const base = result(st.inc, null);
  const now = result(st.inc, st.fix);
  const open = st.looked.includes(st.inc);
  const max = Math.max(base.ms, now.ms);
  const cfg = apply(SETUP[st.inc], st.fix);
  const top = biggest(base);
  const done = solved(st);
  const deploys = st.tries.length;
  const wasted = st.tries.filter((t) => !helped(t.inc, t.fix)).length;
  const looked = st.tries.filter((t) => t.looked);

  return (
    <PgFrame title="Four slow workers, one symptom" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Four teams run the same invoice worker, and all four report the same thing: <b>400 ms an invoice</b>. Each has a different
        cause. Find the fix that works for each one. You may guess, or look at the threads first.
      </p>

      <PgPredict<Guess>
        question="In worker A, an invoice takes 400 ms, and 50 ms of that is rendering. You make rendering twice as fast. How long does an invoice take?"
        options={GUESSES} value={st.guess} onChange={(v) => dispatch({ type: "guess", value: v })}
        revealed={revealed(st)} answer="none"
        explain="16 threads share one lock and each holds it for 25 ms, so a thread gets its turn every 400 ms. Whoever renders faster waits longer. Time saved in one state can come back in another."
      />

      <div className="pg-card">
        <PgChoice label="Worker" value={st.inc} onChange={(v) => dispatch({ type: "inc", value: v })}
          options={INCS.map((i) => ({ value: i, label: `Worker ${i.toUpperCase()}${done.includes(i) ? " ✓" : ""}` }))} />
        <Bar label="One invoice" r={base} max={max} open={open} />
        {st.fix && <Bar label="After the fix" r={now} max={max} open={open} />}
        {!open ? (
          <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "look" })}>Split the time by thread state</PgButton></div>
        ) : (
          <>
            <dl className="ptsa-key">
              {STATES.map((k) => (
                <div key={k}><dt><i className={`ptsa-${k}`} />{NAME[k]}</dt><dd>{shown(base.share[k])}{st.fix ? ` → ${shown(now.share[k])}` : ""} ms</dd></div>
              ))}
            </dl>
            <Lanes r={now} />
            <p className="ptsa-small">One line per thread, {WINDOW} ms from left to right{now.lanes.length > 16 ? ", first 16 threads" : ""}.</p>
            <p className="ptsa-next"><b>Most of the time: {NAME[top].toLowerCase()}.</b> {NEXT[top]}</p>
          </>
        )}
        <dl className="pg-stats">
          <div><dt>Threads</dt><dd>{cfg.workers}</dd></div>
          <div><dt>CPUs</dt><dd>{cfg.cpus}</dd></div>
          <div><dt>CPU in use</dt><dd>{Math.round(now.cpu * 100)}%</dd></div>
          <div><dt>Invoices per second</dt><dd>{Math.round(now.perSec)}</dd></div>
        </dl>
      </div>

      <div className="pg-card">
        <span className="label">Ship one fix to worker {st.inc.toUpperCase()}</span>
        <div className="pg-actions">
          {FIXES.map((f) => (
            <button key={f} className={"pg-btn" + (st.fix === f ? " primary" : "")} aria-pressed={st.fix === f}
              onClick={() => dispatch({ type: "fix", value: st.fix === f ? null : f })}>{FIX[f]}</button>
          ))}
        </div>
        <p className={"ptsa-out" + (st.fix ? (helped(st.inc, st.fix) ? " ok" : " no") : "")} aria-live="polite">
          {st.fix ? <><b>{shown(base.ms)} → {shown(now.ms)} ms. </b>{why(st.inc, st.fix)}</> : "No fix shipped. Press one to see what an invoice takes then."}
        </p>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your four workers</span>
        <p>
          {deploys === 0
            ? "Nothing shipped yet."
            : `You shipped ${deploys} change${deploys > 1 ? "s" : ""}. ${wasted} did not make an invoice clearly faster. ${done.length} of 4 workers ${done.length === 1 ? "is" : "are"} fixed${looked.length ? `, and you looked at the thread states before ${looked.length} of the ${deploys}` : ", and you have not looked at a thread state before shipping"}.`}
        </p>
        <p className="pg-takeaway">
          {done.length === 4
            ? "The same 400 ms had four causes, and each had its own fix. The clock could not tell them apart. The states could."
            : "All of a thread's time is in some state. Find the state with the most time first, then choose the fix that belongs to it."}
        </p>
      </div>

      <PgSources links={[
        { title: "Brendan Gregg, The TSA Method", href: "https://www.brendangregg.com/tsamethod.html" },
        { title: "Brendan Gregg, Off-CPU Analysis", href: "https://www.brendangregg.com/offcpuanalysis.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ptsa-row { display: grid; grid-template-columns: 7em minmax(0, 1fr) 4.4em; gap: 8px; align-items: center; }
.ptsa-row b { font-family: var(--f-code); font-size: .82rem; text-align: right; }
.ptsa-k { font-family: var(--f-code); font-size: .68rem; text-transform: uppercase; letter-spacing: .05em; color: var(--ink-2); }
.ptsa-track { display: flex; height: 24px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
.ptsa-track i { display: block; height: 100%; flex: none; transition: width .3s var(--ease); }
.ptsa-shut { background: var(--ink-2); opacity: .45; }
.ptsa-run { background: var(--good); fill: var(--good); }
.ptsa-ready { background: var(--accent); fill: var(--accent); }
.ptsa-lock { background: var(--pain); fill: var(--pain); }
.ptsa-net { background: var(--line); fill: var(--line); }
.ptsa-key { margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; }
.ptsa-key div { display: flex; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--line); }
.ptsa-key dt { font-size: .88rem; }
.ptsa-key dt i { display: inline-block; width: 11px; height: 11px; margin-right: 6px; }
.ptsa-key dd { margin: 0; font-family: var(--f-code); font-size: .8rem; white-space: nowrap; }
.ptsa-lanes { display: block; width: 100%; height: 150px; background: var(--surface); border: 1px solid var(--line); }
.ptsa-small { margin: 0; font-size: .84rem; color: var(--ink-2); }
.ptsa-next { margin: 0; }
.ptsa-out { margin: 0; padding: 6px 10px; border-left: 3px solid var(--line); }
.ptsa-out.ok { border-left-color: var(--good); background: var(--good-bg); }
.ptsa-out.no { border-left-color: var(--pain); background: var(--pain-bg); }
@media (max-width: 560px) {
  .ptsa-key { grid-template-columns: 1fr; }
  .ptsa-row { grid-template-columns: minmax(0, 1fr) auto; }
  .ptsa-row .ptsa-k { grid-column: 1 / -1; }
}
@media (prefers-reduced-motion: reduce) { .ptsa-track i { transition: none; } }
`;
