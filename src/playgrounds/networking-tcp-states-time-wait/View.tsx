"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { byId, init, OPEN_FILES, POOL, PORTS, step, sum, type First, type Lane, type LaneId, type Rate } from "./model";

const NAME: Record<LaneId, { title: string; does: string }> = {
  closes: { title: "Closes", does: "new connection per request, closed after it" },
  forgets: { title: "Forgets", does: "new connection per request, never closed" },
  reuses: { title: "Reuses", does: `${POOL} open connections, shared by all requests` },
};
const num = (n: number) => n.toLocaleString("en-US");

function LaneCard({ l, first }: { l: Lane; first: First }) {
  const wait = sum(l.waits), server = sum(l.serverWaits), top = Math.max(1, ...l.history.map((h) => h.wait + h.stuck));
  const bad = l.failed > 0;
  return (
    <div className="pg-side">
      <header><h4>{NAME[l.id].title}</h4><span className={"pg-status" + (bad ? "" : " done")}>{l.ok + l.failed === 0 ? "ready" : bad ? "failing" : "works"}</span></header>
      <p className="pg-note">{NAME[l.id].does}</p>
      <dl className="ntw-ss">
        <div><dt>ESTAB</dt><dd>{num(l.open)}</dd></div>
        <div className={wait ? "wait" : ""}><dt>TIME-WAIT</dt><dd>{num(wait)}</dd></div>
        <div className={l.closeWait ? "stuck" : ""}><dt>CLOSE-WAIT</dt><dd>{num(l.closeWait)}</dd></div>
      </dl>
      <div className="ntw-chart" aria-hidden="true">
        {l.history.map((h, i) => (
          <i key={i}><u className="stuck" style={{ height: `${(h.stuck / top) * 100}%` }} /><u className="wait" style={{ height: `${(h.wait / top) * 100}%` }} /></i>
        ))}
      </div>
      <p className="ntw-out">
        {num(l.ok)} requests answered{bad ? `, ${num(l.failed)} failed` : ""}.
        {bad && <b> After {l.failedAt} s: {l.id === "forgets" ? `too many open files (limit ${num(OPEN_FILES)})` : `no free port of ${num(PORTS)}`}.</b>}
        {l.id === "closes" && first === "server" && <> The server holds {num(server)} in TIME-WAIT.</>}
      </p>
    </div>
  );
}

export default function TimeWaitPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const closes = byId(st, "closes"), forgets = byId(st, "forgets");
  return (
    <PgFrame title="What stays after the goodbye" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Three programs send requests for a minute. Then the traffic stops for a minute. Which one still holds sockets of finished requests?"
        options={[{ value: "closes", label: "The one that closes" }, { value: "forgets", label: "The one that forgets to" }, { value: "both", label: "Both" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="forgets"
        explain="TIME_WAIT has a timer in the kernel, so a quiet minute clears it. CLOSE_WAIT has none. The kernel waits for a close() that will not come."
      />

      <div className="pg-card">
        <div className="pg-grid">
          <div className="ntw-set">
            <span className="label">Requests per second, each program</span>
            <PgChoice<string> label="Requests per second" value={String(st.rate)} options={[{ value: "5", label: "5" }, { value: "100", label: "100" }, { value: "800", label: "800" }]} onChange={(v) => dispatch({ type: "rate", value: Number(v) as Rate })} />
          </div>
          <div className="ntw-set">
            <span className="label">Who closes first</span>
            <PgChoice<First> label="Who closes first" value={st.first} options={[{ value: "client", label: "The program" }, { value: "server", label: "The server" }]} onChange={(value) => dispatch({ type: "first", value })} />
          </div>
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run" })}>Run 1 minute</PgButton>
          <PgButton onClick={() => dispatch({ type: "quiet" })} disabled={!st.peak}>Stop traffic for 1 minute</PgButton>
          <PgButton onClick={() => dispatch({ type: "restart" })} disabled={!st.peak}>Restart the programs</PgButton>
        </div>
        <p className="pg-note">{st.t ? `${st.t / 60} min on the clock.` : "A change of settings starts again from zero."} Each program has its own machine. All call the same server address.</p>
      </div>

      <div className="ntw-lanes" aria-live="polite">{st.lanes.map((l) => <LaneCard key={l.id} l={l} first={st.first} />)}</div>
      <p className="ntw-key" aria-hidden="true"><i className="wait" /> TIME-WAIT <i className="stuck" /> CLOSE-WAIT, one bar per 5 s, each chart to its own scale</p>

      {st.peak && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your traffic left behind</span>
          <p>
            At {num(st.rate)} requests a second, the busy minute ended with {num(st.peak.closes)} sockets in TIME-WAIT and {num(st.peak.forgets)} in CLOSE-WAIT.
            {st.phase === "quiet" && ` After the quiet minute it is ${num(sum(closes.waits))} and ${num(forgets.closeWait)}.`}
            {st.phase === "restarted" && ` After the restart it is ${num(sum(closes.waits))} and ${num(forgets.closeWait)}.`}
          </p>
          <p className="pg-takeaway">
            {st.phase === "restarted"
              ? "A restart closes what the program had open, so CLOSE-WAIT vanishes and the bug starts over. TIME-WAIT is the kernel's and does not notice."
              : st.phase === "quiet"
                ? forgets.closeWait ? "What falls in a quiet minute was waiting. What stays was forgotten, and only a close() in the code will fix it." : "All the closed connections are gone. Nothing was left for a program to do."
                : closes.failed
                  ? `The program that closes ran out of ports after ${closes.failedAt} s. The pool did the same work with ${POOL} connections.`
                  : st.first === "server"
                    ? "The server closed first, so it holds the TIME-WAIT entries, and this program's ports are free again."
                    : "Both piles look alike while traffic runs. Stop it for a minute to tell them apart."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Vincent Bernat, Coping with the TCP TIME-WAIT state", href: "https://vincent.bernat.ch/en/blog/2014-tcp-time-wait-state-linux" },
        { title: "Marek Majkowski, This is strictly a violation of the TCP specification", href: "https://blog.cloudflare.com/this-is-strictly-a-violation-of-the-tcp-specification/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.ntw-set { display: grid; gap: 6px; align-content: start; justify-items: start; min-width: 0; }
.ntw-lanes { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap: 12px; }
.ntw-ss { margin: 0; display: grid; gap: 1px; background: var(--line); border: 1px solid var(--line); }
.ntw-ss div { display: flex; justify-content: space-between; background: var(--surface); padding: 3px 8px; font-family: var(--f-code); font-size: .78rem; }
.ntw-ss dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
.ntw-ss .wait dd { color: var(--accent); }
.ntw-ss .stuck { background: var(--pain-bg); }
.ntw-ss .stuck dd { color: var(--pain); }
.ntw-chart { height: 54px; display: flex; gap: 1px; align-items: flex-end; border-bottom: 1px solid var(--line); }
.ntw-chart i { flex: 0 1 8px; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; }
.ntw-chart u { display: block; }
.ntw-chart u.wait, .ntw-key i.wait { background: var(--accent); }
.ntw-chart u.stuck, .ntw-key i.stuck { background: var(--pain); }
.ntw-out { margin: 0; font-size: .92rem; }
.ntw-key { margin: 0; font-size: .78rem; color: var(--ink-2); }
.ntw-key i { display: inline-block; width: 9px; height: 9px; margin: 0 3px 0 6px; }
`;
