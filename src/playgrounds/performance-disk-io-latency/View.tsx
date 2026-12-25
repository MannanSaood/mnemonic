"use client";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ALARM, GOALS, RESULTS, SLOW, VOLUMES,
  alarm, alarmCorrect, correct, hurts, init, labRate, revealed, right, runLab, step,
  type Call, type Guess, type Lab, type Result, type Waiter,
} from "./model";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const ms = (x: number) => (x < 10 ? `${Math.round(x * 10) / 10} ms` : `${Math.round(x)} ms`);
const GUESSES: { value: Guess; label: string }[] = [
  { value: "5", label: "About 5 ms, it is mostly idle" }, { value: "8", label: "About 8 ms" }, { value: "100", label: "About 100 ms" },
];
const W = 600;

/** One second: requests in flight on top, and below it the only thing the busy number sees. */
function Strip({ r }: { r: Result }) {
  const h = 84, max = Math.max(8, ...r.strip.map((s) => s.served + s.waiting)), bw = W / r.strip.length;
  return (
    <svg viewBox={`0 0 ${W} ${h + 46}`} className="pdl-chart" role="img"
      aria-label={`One second. At most ${Math.max(...r.strip.map((s) => s.served + s.waiting))} requests in flight. The disk is busy ${pct(r.busy)} of the time.`}>
      <text x={2} y={12}>requests in flight, up to {Math.max(...r.strip.map((s) => s.served + s.waiting))}</text>
      {r.strip.map((s, i) => {
        const a = (h - 18) * (s.served / max), b = (h - 18) * (s.waiting / max);
        return (
          <g key={i}>
            {s.waiting > 0 && <rect x={i * bw} width={bw + 0.3} y={h - a - b} height={b} className="pdl-wait" />}
            {s.served > 0 && <rect x={i * bw} width={bw + 0.3} y={h - Math.max(2, a)} height={Math.max(2, a)} className="pdl-serve" />}
            {s.served > 0 && <rect x={i * bw} width={bw + 0.3} y={h + 8} height={12} className="pdl-busy" />}
          </g>
        );
      })}
      <line x1={0} x2={W} y1={h} y2={h} className="pdl-axis" />
      <rect x={0.5} y={h + 8} width={W - 1} height={12} className="pdl-frame" />
      <text x={2} y={h + 36}>what the busy number sees: {pct(r.busy)}</text>
      <text x={W - 2} y={h + 36} textAnchor="end">1 second</text>
    </svg>
  );
}

function Numbers({ r, waiter }: { r: Result; waiter: Waiter }) {
  const slow = r.await > SLOW * r.config.service;
  return (
    <dl className="pg-stats">
      <div><dt>Busy</dt><dd>{pct(r.busy)}</dd></div>
      <div className={slow ? "bad" : ""}><dt>Time per request</dt><dd>{ms(r.await)}</dd></div>
      <div><dt>In flight, mean</dt><dd>{r.depth.toFixed(1)}</dd></div>
      <div className={waiter === "customer" && slow ? "bad" : ""}><dt>Who waits</dt><dd>{waiter === "customer" ? "customers" : "nobody"}</dd></div>
    </dl>
  );
}

export default function DiskShiftPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const v = VOLUMES.find((x) => x.id === st.open);
  const lab = runLab(st.lab), called = Object.keys(st.calls).length;
  const set = (patch: Partial<Lab>) => dispatch({ type: "lab", patch });
  const r = v && RESULTS[v.id], call = v && st.calls[v.id];

  return (
    <PgFrame title="Page or sleep" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">You are on call for four volumes. The dashboard has one number for each, the share of time the disk was busy. Decide which ones deserve a page.</p>

      <PgPredict<Guess>
        question="The Orders disk takes 5 ms for a write, one at a time. It is busy 40% of the time. How long does a write take on average, waiting included?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="100"
        explain="Forty writes arrive at the same moment, twice a second. The first takes 5 ms and the last 200 ms, about 100 ms on average. Then the disk rests, and the rest brings the busy number down to 40%."
      />

      <div className="pg-card">
        <span className="label">Your volumes · press one to look inside</span>
        <div className="pdl-vols">
          {VOLUMES.map((x) => (
            <button key={x.id} className={"pdl-vol" + (st.open === x.id ? " on" : "")} aria-pressed={st.open === x.id} onClick={() => dispatch({ type: "open", id: x.id })}>
              <b>{x.name}</b>
              <span className="pdl-util">{pct(RESULTS[x.id].busy)} busy</span>
              <span className="pdl-bar" aria-hidden="true"><i style={{ width: pct(RESULTS[x.id].busy) }} /></span>
              <small>{st.calls[x.id] ? `you: ${st.calls[x.id]} ${st.calls[x.id] === right(x) ? "✓" : "✗"}` : "no call yet"}</small>
            </button>
          ))}
        </div>
      </div>

      {v && r && (
        <div className="pg-card" aria-live="polite">
          <span className="label">{v.name} · {v.kind}</span>
          <Strip r={r} />
          <p className="pdl-key"><i className="s" /> being served <i className="w" /> waiting for the disk</p>
          <Numbers r={r} waiter={v.waiter} />
          <p className="pdl-note">{v.caller}</p>
          <div className="pdl-row">
            <span className="pdl-k">Your call</span>
            <PgChoice<Call | ""> label={`Your call for ${v.name}`} value={call ?? ""} onChange={(x) => x && dispatch({ type: "call", id: v.id, value: x })}
              options={[{ value: "page", label: "Page someone" }, { value: "sleep", label: "Let them sleep" }]} />
          </div>
          {call && <p className={"pdl-verdict" + (call === right(v) ? "" : " no")}><b>{call === right(v) ? "Right. " : "Not this one. "}</b>{v.why} The busy alarm at {pct(ALARM)} would {alarm(v) === "page" ? "page" : "stay quiet"}.</p>}
        </div>
      )}

      <div className="pg-card">
        <span className="label">Break it · build a disk that fools the busy number</span>
        <div className="pdl-row"><span className="pdl-k">Disk</span>
          <PgChoice label="Disk" value={st.lab.disk} onChange={(x) => set({ disk: x })} options={[{ value: "one", label: "One at a time, 5 ms" }, { value: "many", label: "16 at once, 2 ms" }]} /></div>
        <div className="pdl-row"><span className="pdl-k">Requests</span>
          <PgChoice label="Requests per second" value={st.lab.level} onChange={(x) => set({ level: x })}
            options={(["low", "mid", "high"] as const).map((l) => ({ value: l, label: `${labRate({ ...st.lab, level: l }).toLocaleString("en")} a second` }))} /></div>
        <div className="pdl-row"><span className="pdl-k">Arriving</span>
          <PgChoice label="Arrival" value={st.lab.arrive} onChange={(x) => set({ arrive: x })} options={[{ value: "even", label: "Evenly" }, { value: "burst", label: "In 4 bursts" }]} /></div>
        <div className="pdl-row"><span className="pdl-k">Who waits</span>
          <PgChoice label="Who waits" value={st.lab.waiter} onChange={(x) => set({ waiter: x })} options={[{ value: "customer", label: "Customers" }, { value: "nobody", label: "Nobody, background" }]} /></div>
        <Strip r={lab} />
        <Numbers r={lab} waiter={st.lab.waiter} />
        <p className={"pdl-verdict" + (hurts(lab, st.lab.waiter) ? " no" : "")} aria-live="polite">
          {hurts(lab, st.lab.waiter) ? `Customers wait ${ms(lab.await)} for work that takes ${lab.config.service} ms.`
            : lab.await > SLOW * lab.config.service ? `Requests take ${ms(lab.await)}, and no customer is behind any of them.`
              : `Requests take ${ms(lab.await)}, close to the ${lab.config.service} ms the disk needs. Nobody is hurting.`}
        </p>
        <ul className="pdl-goals">{GOALS.map((g) => <li key={g.id} className={st.goals.includes(g.id) ? "done" : ""}><span>{g.text}</span><b>{st.goals.includes(g.id) ? "✓ built" : "not yet"}</b></li>)}</ul>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your shift</span>
        <p>
          {called === 0 ? "No call made yet." : `You made ${called} of 4 calls and got ${correct(st)} right. `}
          An alarm at {pct(ALARM)} busy gets {alarmCorrect()} of 4 right{st.goals.length ? `, and you built ${st.goals.length} disk${st.goals.length > 1 ? "s" : ""} of your own that it would misread` : ""}.
        </p>
        <p className="pg-takeaway">Busy only says that at least one request was in flight. Look at the time per request and the queue, and then ask whether anyone was waiting for it.</p>
      </div>

      <PgSources links={[
        { title: "Marc Brooker, Two traps in iostat", href: "https://brooker.co.za/blog/2014/07/04/iostat-pct/" },
        { title: "Brendan Gregg, biolatency examples", href: "https://github.com/iovisor/bcc/blob/master/tools/biolatency_example.txt" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pdl-vols { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.pdl-vol { border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 8px 10px; display: grid; gap: 4px; text-align: left; }
.pdl-vol.on { border-color: var(--accent); box-shadow: inset 0 3px 0 var(--accent); }
.pdl-util { font-family: var(--f-code); font-size: .8rem; }
.pdl-bar { display: block; height: 6px; border: 1px solid var(--line); }
.pdl-bar i { display: block; height: 100%; background: var(--ink-2); }
.pdl-vol small { color: var(--ink-2); font-size: .8rem; }
.pdl-chart { width: 100%; height: auto; display: block; background: var(--surface); border: 1px solid var(--line); }
.pdl-chart text { font-family: var(--f-code); font-size: 11px; fill: var(--ink-2); }
.pdl-serve { fill: var(--accent); }
.pdl-wait { fill: var(--pain); opacity: .55; }
.pdl-busy { fill: var(--ink-2); }
.pdl-frame { fill: none; stroke: var(--line); }
.pdl-axis { stroke: var(--line); }
.pdl-key { margin: 0; font-size: .8rem; color: var(--ink-2); }
.pdl-key i { display: inline-block; width: 12px; height: 10px; margin: 0 2px 0 8px; }
.pdl-key .s { background: var(--accent); }
.pdl-key .w { background: var(--pain); opacity: .55; }
.pdl-note { margin: 0; }
.pdl-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
.pdl-k { font-family: var(--f-code); font-size: .64rem; letter-spacing: .07em; text-transform: uppercase; color: var(--ink-2); min-width: 7em; }
.pdl-verdict { margin: 0; padding: 6px 10px; border-left: 3px solid var(--good); }
.pdl-verdict.no { border-left-color: var(--pain); background: var(--pain-bg); }
.pdl-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.pdl-goals li { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--line); padding: 3px 0; }
.pdl-goals b { white-space: nowrap; color: var(--ink-2); font-weight: 400; }
.pdl-goals li.done b { color: var(--good); font-weight: 600; }
@media (max-width: 560px) { .pdl-vols { grid-template-columns: 1fr 1fr; } .pdl-chart text { font-size: 16px; } }
`;
