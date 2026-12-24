"use client";
import { useMemo } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER_MS, BEAT_EVERY, CHALLENGES, CPU_MS, LEASE_MS, NAMES, SLOW,
  at, countOf, init, lateNames, revealed, simulate, step,
  type Cell, type Guess, type How, type Name, type Result, type Run,
} from "./model";

const CSS = `
.pyaio-task { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 5px; }
.pyaio-task.late { border-color: var(--pain); }
.pyaio-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px; font-size: .88rem; }
.pyaio-top b { font-family: var(--f-code); }
.pyaio-task code { font-size: .72rem; overflow-wrap: anywhere; }
.pyaio-late { font-family: var(--f-code); font-size: .7rem; color: var(--good); }
.pyaio-late.bad { color: var(--pain); font-weight: 600; }
.pyaio-tl { width: 100%; height: auto; background: var(--surface); border: 1px solid var(--line); }
.pyaio-tl text { font-family: var(--f-code); font-size: 9px; fill: var(--ink-2); }
.pyaio-run { fill: var(--accent); }
.pyaio-block { fill: var(--ink); }
.pyaio-wait { fill: url(#pyaio-hatch); stroke: var(--line); stroke-width: .5; }
.pyaio-thread { fill: url(#pyaio-hatch); stroke: var(--accent); stroke-width: 1; }
.pyaio-ready { fill: var(--pain); opacity: .85; }
.pyaio-h { stroke: var(--ink-2); stroke-width: 1; }
.pyaio-now { stroke: var(--ink); stroke-dasharray: 3 2; }
.pyaio-lost { stroke: var(--pain); stroke-width: 1.5; }
.pyaio-legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: .78rem; color: var(--ink-2); margin: 0; padding: 0; list-style: none; }
.pyaio-legend i { display: inline-block; width: 12px; height: 8px; margin-right: 4px; vertical-align: middle; border: 1px solid var(--line); }
.pyaio-legend .run { background: var(--accent); }
.pyaio-legend .block { background: var(--ink); }
.pyaio-legend .ready { background: var(--pain); }
.pyaio-legend .wait { background: repeating-linear-gradient(135deg, var(--ink-2) 0 1px, transparent 1px 4px); }
.pyaio-legend .thread { border-color: var(--accent); background: repeating-linear-gradient(135deg, var(--ink-2) 0 1px, transparent 1px 4px); }
.pyaio-range { display: grid; gap: 4px; font-size: .88rem; }
.pyaio-range input { width: 100%; accent-color: var(--accent); }
.pyaio-now-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.pyaio-now-grid div { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 2px; align-content: start; }
.pyaio-now-grid b { font-family: var(--f-code); font-size: .82rem; overflow-wrap: anywhere; }
.pyaio-now-grid .bad b { color: var(--pain); }
.pyaio-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pyaio-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.pyaio-goals li::before { content: "○"; position: absolute; left: 0; font-family: var(--f-code); color: var(--ink-2); }
.pyaio-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const CODE: Record<How, string> = {
  await: "r = await client.post(url)",
  block: "r = requests.post(url)",
  thread: "r = await asyncio.to_thread(requests.post, url)",
};
const HOW: Record<How, string> = { await: "await", block: "blocking", thread: "in a thread" };
const LEGEND: Record<Exclude<Cell, "idle">, string> = {
  run: "running Python", block: "blocking call, loop held", wait: "awaiting the answer", thread: "waiting in a worker thread", ready: "ready, but the loop is busy",
};
const GUESSES: { value: Guess; label: string }[] = [
  { value: "b", label: "Only B" },
  { value: "after", label: "C and D, which start after B" },
  { value: "others", label: "A, C and D, but not B" },
];
const names = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

function Timeline({ r, now }: { r: Result; now: number }) {
  const X0 = 42, W = 510, H = 13, GAP = 6, TOP = 8;
  const x = (t: number) => X0 + (t / r.end) * W;
  const h = TOP + r.lanes.length * (H + GAP) + 14;
  return (
    <svg className="pyaio-tl" viewBox={`0 0 560 ${h}`} role="img"
      aria-label={`Timeline of ${r.end} ms. ${r.tasks.map((t) => `Delivery ${t.name}: answer at ${t.answered} ms, done at ${t.done} ms`).join("; ")}. ${r.leaseLost === null ? "The lease was kept." : `The lease ran out at ${r.leaseLost} ms.`}`}>
      <defs>
        <pattern id="pyaio-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="4" className="pyaio-h" /></pattern>
      </defs>
      {r.lanes.map((lane, i) => {
        const y = TOP + i * (H + GAP);
        return (
          <g key={lane.label}>
            <text x="4" y={y + 10}>{lane.label}</text>
            {lane.spans.filter((s) => s.cell !== "idle").map((s) => (
              <rect key={s.from} x={x(s.from)} y={y} width={Math.max(1.5, x(s.to) - x(s.from))} height={H} className={`pyaio-${s.cell}`} />
            ))}
          </g>
        );
      })}
      {r.leaseLost !== null && <line x1={x(r.leaseLost)} x2={x(r.leaseLost)} y1={TOP - 4} y2={h - 14} className="pyaio-lost" />}
      <line x1={x(now)} x2={x(now)} y1={2} y2={h - 12} className="pyaio-now" />
      <text x={X0} y={h - 2}>0</text>
      <text x={X0 + W} y={h - 2} textAnchor="end">{r.end} ms</text>
    </svg>
  );
}

function Takeaway({ runs }: { runs: Run[] }) {
  const bad = [...runs].reverse().find((r) => countOf(r.config, "block") === 1 && r.late.length > 0);
  if (!bad) return <p className="pg-note">Make one delivery blocking to see who pays for it.</p>;
  const who = NAMES.find((n) => bad.config.hows[n] === "block")!;
  const good = [...runs].reverse().find((r) => r.config.hows[who] !== "block" && r.config.slow === bad.config.slow && r.late.length === 0);
  return (
    <p className="pg-takeaway">
      One blocking call, in delivery {who}, made {names(bad.late)} up to {bad.lateMs} ms late and held back the lease renewal for {bad.worstGap} ms{bad.leaseLost !== null ? `, so the lease ran out at ${bad.leaseLost} ms and a second worker would send the unfinished deliveries again` : ""}.
      {good ? ` With ${who} ${good.config.hows[who] === "thread" ? "in a worker thread" : "awaited"}, the same work took ${good.end} ms instead of ${bad.end} and nobody was late.` : ` Now set ${who} back to await, or move it to a thread, and compare.`} One thread runs every task, and it changes task only at an await that has to wait.
    </p>
  );
}

export default function Asyncio() {
  const { state: st, dispatch } = useModel(step, init);
  const c = st.config;
  const r = useMemo(() => simulate(c), [c]);
  const now = at(r, st.at);
  const late = lateNames(r);
  return (
    <PgFrame title="One loop, four deliveries" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        One event loop sends four webhooks and renews a lease every {BEAT_EVERY} ms. If {LEASE_MS} ms pass without a renewal, another worker takes over and sends the unfinished ones again. <b>Switch one delivery to a blocking call and look for red.</b>
      </p>

      <PgPredict<Guess>
        question={`Delivery B switches from await client.post() to requests.post(), a blocking call. B's endpoint takes ${SLOW.start} ms. Which deliveries finish later than before?`}
        options={GUESSES} value={st.guess} onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)} answer="others"
        explain="B waits for its own endpoint either way. A had already sent its request, and its answer came back, but the loop could not resume A while B held the thread." />

      <div className="pg-card">
        <span className="label">How each delivery makes its HTTP call</span>
        {NAMES.map((n: Name, i) => {
          const t = r.tasks[i];
          const isLate = late.includes(n);
          return (
            <div key={n} className={"pyaio-task" + (isLate ? " late" : "")}>
              <div className="pyaio-top">
                <span><b>{n}</b> · answers in {n === "B" ? c.slow : ANSWER_MS[n]} ms</span>
                <PgChoice<How> label={`Delivery ${n} call`} value={c.hows[n]} onChange={(how) => dispatch({ type: "how", name: n, how })}
                  options={(["await", "block", "thread"] as How[]).map((h) => ({ value: h, label: HOW[h] }))} />
              </div>
              <code>{CODE[c.hows[n]]}</code>
              <span className={"pyaio-late" + (isLate ? " bad" : "")}>done at {t.done} ms{isLate ? `, ${t.late} ms late (answer was in at ${t.answered} ms)` : ", on time"}</span>
            </div>
          );
        })}
        <label className="pyaio-range">
          B&apos;s endpoint answers in {c.slow} ms
          <input type="range" min={SLOW.min} max={SLOW.max} step={SLOW.step} value={c.slow} onChange={(e) => dispatch({ type: "slow", ms: Number(e.target.value) })} />
        </label>
      </div>

      <div className="pg-card">
        <span className="label">The loop, millisecond by millisecond</span>
        <Timeline r={r} now={st.at} />
        <ul className="pyaio-legend" aria-hidden="true">{(Object.keys(LEGEND) as Exclude<Cell, "idle">[]).map((k) => <li key={k}><i className={k} />{LEGEND[k]}</li>)}</ul>
        <label className="pyaio-range">
          Look inside the loop at {st.at} ms
          <input type="range" min={0} max={r.end - 1} step={1} value={st.at} onChange={(e) => dispatch({ type: "at", t: Number(e.target.value) })} />
        </label>
        <div className="pyaio-now-grid">
          <div className={now.blocked ? "bad" : ""}><span className="label">Running</span><b>{now.running ? `${now.running}${now.blocked ? ", blocked" : ""}` : "nothing"}</b></div>
          <div className={now.ready.length ? "bad" : ""}><span className="label">Ready queue</span><b>{now.ready.join(", ") || "empty"}</b></div>
          <div><span className="label">Waiting</span><b>{now.waiting.join(", ") || "none"}</b></div>
        </div>
        <dl className="pg-stats" aria-live="polite">
          <div><dt>All four done</dt><dd>{r.end} ms</dd></div>
          <div className={late.length ? "bad" : ""}><dt>Late deliveries</dt><dd>{late.length ? late.join(", ") : "none"}</dd></div>
          <div className={r.worstGap > LEASE_MS ? "bad" : ""}><dt>Longest renewal gap</dt><dd>{r.worstGap} ms</dd></div>
          <div className={r.leaseLost !== null ? "bad" : ""}><dt>Lease</dt><dd>{r.leaseLost === null ? "kept" : `lost at ${r.leaseLost} ms`}</dd></div>
        </dl>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="pyaio-goals">{CHALLENGES.map((ch) => <li key={ch.id} className={ch.met(st.runs) ? "met" : ""}>{ch.text}</li>)}</ul>
        <p className="pg-note">Assumptions: {CPU_MS} ms of Python before and after each call, a free worker thread whenever one is needed, and no cost for switching. Late means more than a few ms after the time the delivery would take alone.</p>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What your runs showed</span>
        <Takeaway runs={st.runs} />
      </div>

      <PgSources links={[
        { title: "the Python HOWTO on how asyncio works", href: "https://docs.python.org/3/howto/asyncio.html" },
        { title: "Philip Roberts's talk What the heck is the event loop anyway?", href: "https://www.youtube.com/watch?v=8aGhZQkoFbQ" },
        { title: "Flavio Copes's event loop visualizer", href: "https://flaviocopes.com/tools/event-loop/" },
      ]} />
    </PgFrame>
  );
}
