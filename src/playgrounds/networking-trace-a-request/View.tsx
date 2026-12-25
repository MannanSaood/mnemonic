"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { init, serverShare, step, trips, type Call, type Client, type Proto, type Rtt, type Server } from "./model";

const TOP = 10, BOTTOM = 52, W = 600;

function Trace({ call, scale, fresh }: { call: Call; scale: number; fresh: boolean }) {
  let t = 0;
  const x = (ms: number) => (ms / scale) * W;
  return (
    <svg className={"ntr-svg" + (fresh ? " fresh" : "")} viewBox={`-2 0 ${W + 4} 62`} aria-hidden="true">
      <line x1="0" x2={W} y1={TOP} y2={TOP} className="lane" />
      <line x1="0" x2={W} y1={BOTTOM} y2={BOTTOM} className="lane" />
      {call.phases.map((p) => {
        const a = t; t += p.ms;
        if (p.kind === "dns") return <rect key={p.kind} className="dns" x={x(a)} y={TOP - 4} width={Math.max(2, x(p.ms))} height="8" />;
        const half = call.rtt / 2, arrive = a + half, leave = arrive + p.server;
        return (
          <g key={p.kind} className={p.kind === "request" ? "ask" : "setup"}>
            <polyline points={`${x(a)},${TOP} ${x(arrive)},${BOTTOM}`} />
            <polyline points={`${x(leave)},${BOTTOM} ${x(leave + half)},${TOP}`} />
            {p.server > 0 && <rect className="srv" x={x(arrive)} y={BOTTOM - 5} width={Math.max(2, x(p.server))} height="10" />}
          </g>
        );
      })}
    </svg>
  );
}

const describe = (c: Call) => c.phases.map((p) => p.kind === "request" ? `request ${p.ms - p.server} + server ${p.server}` : `${p.label} ${p.ms}`).join(" · ");

export default function TracePlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const shown = st.calls.slice(0, 5);
  const scale = Math.max(120, ...shown.map((c) => c.total));
  const last = st.calls[0];
  const setup = last ? trips(last) - 1 : 0;
  const slowest = st.calls.reduce((a, b) => (b.total > a.total ? b : a), last);
  const fastest = st.calls.reduce((a, b) => (b.total < a.total ? b : a), last);

  return (
    <PgFrame title="Where a call spends its time" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The API is one 200 ms round trip away and works 40 ms on each call. The client opens a new connection every time. The API team makes its code ten times faster. How much shorter does a call get?"
        options={[{ value: "most", label: "Several times shorter" }, { value: "half", label: "About a third shorter" }, { value: "little", label: "About 5 % shorter" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="little"
        explain="The server's 40 ms were a small part from the start. The call waits for three round trips, one after the other, and faster code shortens none of them."
      />

      <div className="pg-card">
        <div className="ntr-sets">
          <div><span className="label">Round trip to the API</span>
            <PgChoice<string> label="Round trip to the API" value={String(st.rtt)} options={[{ value: "200", label: "200 ms" }, { value: "30", label: "30 ms" }, { value: "1", label: "1 ms" }]} onChange={(v) => dispatch({ type: "rtt", value: Number(v) as Rtt })} /></div>
          <div><span className="label">Server works for</span>
            <PgChoice<string> label="Server work per call" value={String(st.server)} options={[{ value: "40", label: "40 ms" }, { value: "4", label: "4 ms" }]} onChange={(v) => dispatch({ type: "server", value: Number(v) as Server })} /></div>
          <div><span className="label">After a call, the client</span>
            <PgChoice<Client> label="What the client does with the connection" value={st.client} options={[{ value: "new", label: "Closes" }, { value: "keep", label: "Keeps it open" }]} onChange={(value) => dispatch({ type: "client", value })} /></div>
          <div><span className="label">Protocol</span>
            <PgChoice<Proto> label="Protocol" value={st.proto} options={[{ value: "tcp", label: "TCP + TLS 1.3" }, { value: "h3", label: "HTTP/3" }]} onChange={(value) => dispatch({ type: "proto", value })} /></div>
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "call" })}>Call the API</PgButton>
          <PgButton onClick={() => dispatch({ type: "restart" })} disabled={!st.named}>Restart the client</PgButton>
        </div>
        <p className="pg-note">
          {st.open ? "One open connection waits in the pool." : "No open connection."} {st.named ? "The address is in the local DNS cache." : "The address is not known yet."}
        </p>
      </div>

      <div className="pg-card">
        <span className="label">Your calls, newest first · all on one time scale</span>
        <p className="ntr-key"><span className="k dns">DNS</span><span className="k setup">setup trip</span><span className="k ask">your request</span><span className="k srv">server at work</span></p>
        {shown.length === 0 && <p className="pg-empty">Press Call the API. The top line is the client and the bottom line is the server. Each V is one round trip.</p>}
        <ol className="ntr-calls" aria-live="polite">
          {shown.map((c, i) => (
            <li key={c.id}>
              <p className="ntr-h"><span>Call {c.id}{c.reused ? " · reused connection" : ""}</span><b>{c.total} ms</b></p>
              <Trace call={c} scale={scale} fresh={i === 0 && !reduced} />
              <p className="ntr-d">{describe(c)}</p>
            </li>
          ))}
        </ol>
      </div>

      {last && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Where your last call went</span>
          <p>
            {last.total} ms: {trips(last)} round {trips(last) === 1 ? "trip" : "trips"} of {last.rtt} ms, {last.server} ms of work on the server
            {last.reused ? ", and no setup at all" : ` and ${last.phases[0].ms} ms for the name`}. The server was busy with it for {Math.round(serverShare(last) * 100)} % of the time.
            {st.calls.length > 1 && slowest.total !== fastest.total ? ` Your calls ranged from ${fastest.total} to ${slowest.total} ms.` : ""}
          </p>
          <p className="pg-takeaway">
            {last.rtt === 1
              ? "Next door, round trips cost almost nothing. Here the server's own work is what you should shorten."
              : last.reused
                ? "One trip is left, and no setting of the client removes it. Only fewer calls or a shorter distance will."
                : `${setup} of ${trips(last)} trips carried no request. Keep the connection open and call twice: the next call does not pay for them.`}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Ilya Grigorik, High Performance Browser Networking", href: "https://hpbn.co/" },
        { title: "DebugBear, HTTP server connections", href: "https://debugbear.com/blog/http-server-connections" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ntr-sets { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
.ntr-sets > div { display: grid; gap: 5px; justify-items: start; min-width: 0; }
.ntr-key { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0; font-size: .82rem; }
.ntr-key .k::before { content: ""; display: inline-block; width: 14px; height: 6px; margin-right: 5px; vertical-align: middle; background: var(--ink-2); }
.ntr-key .setup::before { background: var(--pain); }
.ntr-key .ask::before { background: var(--accent); }
.ntr-key .srv::before { background: var(--good); }
.ntr-calls { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.ntr-calls li { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; min-width: 0; }
.ntr-h { display: flex; justify-content: space-between; gap: 8px; margin: 0; font-size: .9rem; }
.ntr-h b { font-family: var(--f-code); font-size: .85rem; white-space: nowrap; }
.ntr-d { margin: 0; font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
.ntr-svg { display: block; width: 100%; height: auto; min-height: 44px; }
.ntr-svg .lane { stroke: var(--line); stroke-width: 1; }
.ntr-svg polyline { fill: none; stroke-width: 2.5; vector-effect: non-scaling-stroke; }
.ntr-svg .setup polyline { stroke: var(--pain); }
.ntr-svg .ask polyline { stroke: var(--accent); }
.ntr-svg .dns { fill: var(--ink-2); }
.ntr-svg .srv { fill: var(--good); }
.ntr-svg.fresh { animation: ntr-reveal .9s linear both; }
@keyframes ntr-reveal { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
@media (prefers-reduced-motion: reduce) { .ntr-svg.fresh { animation: none; } }
`;
