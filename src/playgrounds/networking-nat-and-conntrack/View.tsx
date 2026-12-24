"use client";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { BURST, CAPACITY, clock, feed, init, left, step } from "./model";

const TIMEOUTS = [{ value: "350", label: "350 s" }, { value: "3600", label: "1 hour" }, { value: "432000", label: "5 days" }] as const;
const KEEPALIVES = [{ value: "0", label: "Off" }, { value: "7200", label: "After 2 h" }, { value: "60", label: "After 60 s" }] as const;

export default function NatPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const alive = Boolean(feed(st));
  const full = st.rows.length >= CAPACITY;
  const safe = st.keepalive > 0 && st.keepalive < st.timeout;

  return (
    <PgFrame title="The table in the middle" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A client holds a connection open through this NAT and waits for messages. It is quiet for an hour. Then the server sends one. What does the client see?"
        options={[{ value: "late", label: "The message, maybe late" }, { value: "error", label: "An error: connection closed" }, { value: "nothing", label: "Nothing. It keeps waiting" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="nothing"
        explain="The NAT forgot the connection after 350 quiet seconds. The packet matched no row and was dropped, and nothing told the client. Its keepalive is on, but it would first speak after two hours."
      />

      <div className="pg-card">
        <div className="pg-grid">
          <div className="nnc-set">
            <span className="label">NAT forgets idle rows after</span>
            <PgChoice<string> label="NAT idle timeout" value={String(st.timeout)} options={[...TIMEOUTS]} onChange={(v) => dispatch({ type: "timeout", value: Number(v) as 350 | 3600 | 432000 })} />
          </div>
          <div className="nnc-set">
            <span className="label">Client keepalive</span>
            <PgChoice<string> label="Client keepalive" value={String(st.keepalive)} options={[...KEEPALIVES]} onChange={(v) => dispatch({ type: "keepalive", value: Number(v) as 0 | 7200 | 60 })} />
          </div>
        </div>
        <p className="pg-note">A new setting starts again with a fresh connection.</p>
      </div>

      <div className="pg-card">
        <p className="pg-line"><span className="label">Time since the start</span><b className="nnc-t">{st.t ? clock(st.t) : "0 s"}</b></p>
        <div className="nnc-ends">
          <div className={"nnc-end " + (st.client === "open" ? (alive ? "ok" : "fooled") : "bad")}><b>client</b><span>{st.client === "open" ? "says: open" : "says: reset"}</span></div>
          <div className={"nnc-mid " + (alive ? "ok" : "bad")} aria-hidden="true">{alive ? "row present" : "no row"}</div>
          <div className={"nnc-end " + (alive ? "ok" : "fooled")}><b>server</b><span>says: open</span></div>
        </div>
        <div className="pg-actions" role="group" aria-label="Let time pass">
          <PgButton onClick={() => dispatch({ type: "wait", seconds: 300 })}>Wait 5 min</PgButton>
          <PgButton onClick={() => dispatch({ type: "wait", seconds: 3600 })}>Wait 1 h</PgButton>
          <PgButton onClick={() => dispatch({ type: "wait", seconds: 10800 })}>Wait 3 h</PgButton>
        </div>
        <div className="pg-actions" role="group" aria-label="Send traffic">
          <PgButton primary onClick={() => dispatch({ type: "server" })}>Server sends</PgButton>
          {st.client === "open"
            ? <PgButton onClick={() => dispatch({ type: "client" })}>Client sends</PgButton>
            : <PgButton onClick={() => dispatch({ type: "reconnect" })}>Client reconnects</PgButton>}
          <PgButton onClick={() => dispatch({ type: "burst" })}>{BURST} workers connect and crash</PgButton>
        </div>

        <span className="label">NAT table · {st.rows.length} of {CAPACITY} rows{full ? " · full" : ""}</span>
        <ol className={"nnc-table" + (full ? " full" : "")}>
          {Array.from({ length: CAPACITY }, (_, i) => {
            const r = st.rows[i];
            if (!r) return <li key={`e${i}`} className="empty">free</li>;
            const rest = left(st, r);
            return (
              <li key={r.id} className={r.kind}>
                <b>{r.kind === "feed" ? "feed" : "crashed"}</b>
                <code>{r.inside} ⇄ :{r.outside.split(":")[1]}</code>
                <span>{clock(rest)} left</span>
                <i aria-hidden="true"><u style={{ width: `${(rest / st.timeout) * 100}%` }} /></i>
              </li>
            );
          })}
        </ol>
        <PgLog entries={st.events} reduced={reduced} empty="Nothing yet. Wait 1 h, then let the server send." />
      </div>

      {st.acted && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your settings did</span>
          <p>
            In {st.t ? clock(st.t) : "the first moment"}, with a timeout of {clock(st.timeout)} and {st.keepalive ? `a first probe after ${clock(st.keepalive)}` : "no keepalive"}, the client refreshed its row {st.probes.toLocaleString("en-US")} times.
            {" "}{st.delivered} of {st.delivered + st.lost} server messages arrived. {st.refused ? `${st.refused} new connections found the table full.` : "No connection was turned away."}
          </p>
          <p className="pg-takeaway">
            {st.refused
              ? "Rows of dead clients stay until the timeout. A long timeout protects quiet connections and fills the table with abandoned ones."
              : safe
                ? "The probe comes sooner than the timeout, so the row never gets old enough to be removed."
                : st.lost || st.client === "reset"
                  ? "The connection was only as alive as its row. Pick a keepalive shorter than the timeout and run it again."
                  : "The row is still there, for now. Wait longer than the timeout and send again."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Marek Majkowski, When TCP sockets refuse to die", href: "https://blog.cloudflare.com/when-tcp-sockets-refuse-to-die/" },
        { title: "Tailscale, How NAT traversal works", href: "https://tailscale.com/blog/how-nat-traversal-works" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.nnc-set { display: grid; gap: 6px; align-content: start; min-width: 0; }
.nnc-t { font-family: var(--f-code); font-size: .95rem; }
.nnc-ends { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr); align-items: center; }
.nnc-end { border: 1px solid var(--good); background: var(--surface); padding: 6px 8px; display: grid; font-size: .84rem; }
.nnc-end.fooled { border-color: var(--pain); border-style: dashed; }
.nnc-end.bad { border-color: var(--pain); background: var(--pain-bg); }
.nnc-mid { font-family: var(--f-code); font-size: .68rem; text-align: center; border-top: 2px solid var(--good); border-bottom: 2px solid var(--good); padding: 5px 2px; }
.nnc-mid.bad { border-color: var(--pain); border-style: dashed; color: var(--pain); }
.nnc-table { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 4px; }
.nnc-table li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1px 8px; border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; font-size: .8rem; min-height: 3.9em; align-content: center; }
.nnc-table li.feed { border-color: var(--accent); }
.nnc-table li.empty { border-style: dashed; background: none; color: var(--ink-2); }
.nnc-table.full li.worker { border-color: var(--pain); }
.nnc-table code { grid-column: 1 / -1; grid-row: 2; background: none; padding: 0; font-size: .68rem; }
.nnc-table span { font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
.nnc-table li > i { grid-column: 1 / -1; height: 3px; background: var(--line); }
.nnc-table u { display: block; height: 100%; background: var(--accent); }
.nnc-table li.worker u { background: var(--ink-2); }
`;
