"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { BUFFERS, init, key, LIMIT, SECONDS, simulate, step, type Result, type Setup, type State } from "./model";

const W = 560, H = 150;
const size = (kb: number) => (kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`);
const ms = (n: number) => `${n.toLocaleString("en-US")} ms`;
const describe = (s: Setup) =>
  `${s.sender === "bbr" ? "BBR" : "CUBIC"}, ${s.queue === "fq" ? "FQ-CoDel" : "one queue"}, ${size(s.buffer)}${s.ecn ? ", ECN" : ""}${s.other ? ", tablet" : ""}`;

function Chart({ r }: { r: Result }) {
  const max = Math.max(1200, r.worst * 1.08);
  const y = (v: number) => H - (v / max) * H;
  const line = r.pay.map((v, i) => `${((i / (r.pay.length - 1)) * W).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <div className="ncm-chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Time of a card payment during ${SECONDS} seconds of upload: typically ${r.typical} ms, at worst ${r.worst} ms`}>
        <polygon className={r.late > 0 ? "bad" : ""} points={`0,${H} ${line} ${W},${H}`} />
        <polyline className={r.late > 0 ? "bad" : ""} points={line} />
        <line x1={0} x2={W} y1={y(LIMIT)} y2={y(LIMIT)} />
      </svg>
      <span className="ncm-limit" style={{ bottom: `${(LIMIT / max) * 100}%` }}>terminal gives up at 1,000 ms</span>
      <p className="ncm-axis"><span>upload starts</span><span>{SECONDS} s</span></p>
    </div>
  );
}

export default function CongestionPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const now = simulate(st);
  const set = (change: Partial<Setup>) => dispatch({ type: "set", change });
  const at = BUFFERS.indexOf(st.buffer);

  return (
    <PgFrame title="Who fills the queue?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A shop uploads camera footage over a 20 Mbit/s line. The router in front of it can hold 512 KB, and card payments take about 0.7 seconds. You double the router's buffer. What changes?"
        options={[{ value: "faster", label: "The upload gets faster" }, { value: "slow", label: "Only the payments change: they get slower" }, { value: "nothing", label: "Nothing, the line stays the same" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="slow"
        explain="The line was busy all the time already, so the upload gains nothing. CUBIC slows down only when a packet is lost, so it fills the new room as well. Every payment then waits behind twice as much footage."
      />

      <div className="pg-card">
        <span className="label">The router in front of the slow line</span>
        <div className="pg-actions" role="group" aria-label="Buffer size">
          <PgButton primary disabled={at === BUFFERS.length - 1} onClick={() => set({ buffer: BUFFERS[at + 1] })}>Double the buffer</PgButton>
          <PgButton disabled={at === 0} onClick={() => set({ buffer: BUFFERS[at - 1] })}>Halve it</PgButton>
          <span className="ncm-size">holds {size(st.buffer)}</span>
        </div>
        <PgChoice label="Queue in the router" value={st.queue} onChange={(queue) => set({ queue })}
          options={[{ value: "plain", label: "One queue, drop when full" }, { value: "fq", label: "FQ-CoDel: a queue per connection" }]} />
        <span className="label">The computers in the shop</span>
        <PgChoice label="Congestion control of the footage upload" value={st.sender} onChange={(sender) => set({ sender })}
          options={[{ value: "cubic", label: "Footage uses CUBIC" }, { value: "bbr", label: "Footage uses BBR" }]} />
        <div className="pg-actions">
          <PgButton onClick={() => set({ other: !st.other })}>{st.other ? "Stop the tablet's upload" : "A tablet uploads too, with CUBIC"}</PgButton>
          {st.queue === "fq" && <PgButton onClick={() => set({ ecn: !st.ecn })}>{st.ecn ? "Drop packets again" : "Mark packets (ECN)"}</PgButton>}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">How long a card payment takes, for 60 seconds</span>
        <Chart r={now} />
        <p className="pg-line"><span>payment, typical</span><b className={now.typical > LIMIT ? "ncm-bad" : "ncm-good"}>{ms(now.typical)}</b></p>
        <p className="pg-line"><span>all uploads together</span><b>{now.speed.toFixed(2)} of 2.50 MB/s</b></p>
        {st.queue === "fq" && <p className="pg-line"><span>signals from the router</span><b>{st.ecn ? `${now.marked} marks, no loss` : `${now.lost} lost packets`}</b></p>}
      </div>

      {st.tried.length > 1 && (
        <div className="pg-card">
          <span className="label">What you tried</span>
          {st.tried.map((s) => {
            const r = simulate(s);
            return (
              <div key={key(s)} className={"ncm-try" + (key(s) === key(st) ? " on" : "")}>
                <span>{describe(s)}</span>
                <i style={{ width: `${Math.max(2, (r.typical / 2600) * 100)}%` }} className={r.typical > LIMIT ? "bad" : ""} />
                <b>{ms(r.typical)} · {r.speed.toFixed(2)} MB/s</b>
              </div>
            );
          })}
        </div>
      )}

      {st.tried.length > 1 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your setup does</span>
          <p>{summary(st, now)}</p>
          <p className="pg-takeaway">{takeaway(st, now)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Bufferbloat.net", href: "https://www.bufferbloat.net/projects/bloat/wiki/Introduction/" },
        { title: "BBR: Congestion-Based Congestion Control", href: "https://queue.acm.org/detail.cfm?id=3022184" },
      ]} />
      <p className="pg-note">A simplified model. A round trip without a queue takes 40 ms, and a payment needs three: TCP, TLS and the request. The BBR here is a sketch of version 1. Bursts, lost payment packets and how two uploads share one queue are left out.</p>
    </PgFrame>
  );
}

function summary(st: State, r: Result): string {
  const first = simulate({ buffer: 512, sender: "cubic", queue: "plain", other: false, ecn: false });
  const late = r.late > 0 ? ` In ${Math.round(r.late * 100)}% of the time a payment would not make it.` : "";
  return `With ${describe(st)}, a payment takes ${ms(r.typical)} instead of ${ms(first.typical)} at the start. The uploads get ${r.speed.toFixed(2)} MB/s instead of ${first.speed.toFixed(2)}.${late}`;
}

function takeaway(st: State, r: Result): string {
  if (st.queue === "fq") return st.other
    ? "The router protects the payments from every upload, whoever sends it. That is why this fix belongs at the slow line."
    : "The payment has its own queue, and the upload hears about congestion after a few milliseconds of waiting. The buffer size no longer matters.";
  if (st.sender === "bbr" && st.other) return `Your upload behaves, and the payments still take ${ms(r.typical)}. One sender that fills the queue is enough. Now try the other queue in the router.`;
  if (st.sender === "bbr") return "BBR sends at the speed it measured, so the buffer stays nearly empty. You changed only your own program.";
  if (st.buffer < 128) return "A small buffer keeps payments quick here. On a line with a longer round trip the same buffer would leave gaps, because CUBIC cuts its window at each loss.";
  if (st.buffer > 512) return "More buffer, more waiting, and not one byte per second more.";
  return "The sender decides how full the queue is, and CUBIC fills it until something is lost.";
}

const CSS = `
.ncm-size { align-self: center; font-family: var(--f-code); font-size: .8rem; }
.ncm-chart { position: relative; }
.ncm-chart svg { display: block; width: 100%; height: 150px; background: var(--surface); border-bottom: 1px solid var(--line); }
.ncm-chart polygon { fill: var(--accent); opacity: .16; }
.ncm-chart polyline { fill: none; stroke: var(--accent); stroke-width: 2; vector-effect: non-scaling-stroke; }
.ncm-chart polygon.bad { fill: var(--pain); }
.ncm-chart polyline.bad { stroke: var(--pain); }
.ncm-chart line { stroke: var(--ink-2); stroke-width: 1; stroke-dasharray: 5 4; vector-effect: non-scaling-stroke; }
.ncm-limit { position: absolute; right: 4px; margin-bottom: 22px; font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); }
.ncm-axis { display: flex; justify-content: space-between; margin: 0; height: 20px; font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.ncm-good { color: var(--good); }
.ncm-bad { color: var(--pain); }
.ncm-try { display: grid; gap: 3px; padding: 5px 0 5px 8px; border-left: 2px solid transparent; font-size: .84rem; }
.ncm-try.on { border-left-color: var(--accent); }
.ncm-try i { display: block; height: 6px; background: var(--accent); }
.ncm-try i.bad { background: var(--pain); }
.ncm-try b { font-family: var(--f-code); font-size: .74rem; font-weight: 500; }
`;
