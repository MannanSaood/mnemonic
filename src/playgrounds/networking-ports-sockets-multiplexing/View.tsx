"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CLIENTS, PORTS, REAL_PORTS, SERVERS, SERVER_PORT, TIME_WAIT_S, find, forecast, init, maxRate, onServer, step, tuple,
  type State,
} from "./model";

const num = (n: number) => n.toLocaleString("en-US");

function Grid({ st, onCell }: { st: State; onCell: (server: number, port: number) => void }) {
  return (
    <div className="nps-grid" role="group" aria-label={`Local ports of ${CLIENTS[st.client].name}, by destination`}>
      <span className="nps-h">local port</span>
      {PORTS.map((p) => <span key={p} className="nps-h nps-p">{p}</span>)}
      {SERVERS.map((srv, s) => (
        <div key={srv.ip} className="nps-row">
          <span className="nps-h">to {srv.name}</span>
          {PORTS.map((p) => {
            const c = find(st.conns, st.client, s, p);
            const on = st.lookup?.server === s && st.lookup.port === p;
            return (
              <button key={p} onClick={() => onCell(s, p)}
                className={"nps-cell" + (c ? ` ${c.state}` : "") + (on ? " on" : "")}
                aria-label={`Send a segment from port ${p} to ${srv.name}. ${c ? (c.state === "open" ? `Connected, socket ${c.id}` : "TIME-WAIT") : "Free"}`}>
                {c ? (c.state === "open" ? `#${c.id}` : "wait") : "free"}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function ServerTable({ st, server }: { st: State; server: number }) {
  const rows = onServer(st.conns, server);
  return (
    <div className="pg-side">
      <header><h4>{SERVERS[server].name}</h4><span className="pg-status done">{rows.length} on :{SERVER_PORT}</span></header>
      <ul className="nps-table">
        <li><code>LISTEN *:{SERVER_PORT}</code></li>
        {rows.map((c) => (
          <li key={c.id} className={st.lookup?.hit === c.id ? "hit" : ""}>
            <code>#{c.id} {CLIENTS[c.client].ip}:{c.port}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function PortsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const f = forecast(st.rate, st.servers);
  const open = st.conns.filter((c) => c.state === "open").length;
  return (
    <PgFrame title="Which socket gets the segment?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question={`app-1 has used every one of its local ports for connections to cache-1:${SERVER_PORT}. Now it dials cache-2:${SERVER_PORT}. What happens?`}
        options={[{ value: "fail", label: "It fails: no ports left" }, { value: "works", label: "It works, on a port already in use" }, { value: "queue", label: "It waits for a port" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="works"
        explain="The kernel needs a 5-tuple nobody else has. A new destination address makes a new tuple even with the same local port, so the ports ran out only toward cache-1."
      />

      <div className="pg-card">
        <span className="label">The client machine</span>
        <PgChoice label="Client machine" value={String(st.client)} options={CLIENTS.map((c, i) => ({ value: String(i), label: `${c.name} · ${c.ip}` }))}
          onChange={(v) => dispatch({ type: "client", client: Number(v) })} />
        <div className="pg-actions">
          {SERVERS.map((s, i) => <PgButton key={s.ip} primary={i === 0 && !open} onClick={() => dispatch({ type: "connect", server: i })}>Connect to {s.name}</PgButton>)}
          <PgButton onClick={() => dispatch({ type: "fill", server: 0 })}>Use every port to cache-1</PgButton>
        </div>
        <Grid st={st} onCell={(server, port) => dispatch({ type: "cell", server, port })} />
        <p className="pg-note">Six local ports here, {num(REAL_PORTS)} on a default Linux host. Press a cell to send one data segment from that port.</p>
        <p className={"nps-note" + (st.failed ? " bad" : "")} aria-live="polite">{st.note}</p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "closeAll" })} disabled={!st.conns.some((c) => c.client === st.client && c.state === "open")}>Close them all</PgButton>
          <PgButton onClick={() => dispatch({ type: "wait" })} disabled={!st.conns.some((c) => c.state === "wait")}>Wait {TIME_WAIT_S} s</PgButton>
        </div>
      </div>

      <div className="pg-sides">
        <ServerTable st={st} server={0} />
        <ServerTable st={st} server={1} />
      </div>
      {st.lookup && <p className="nps-key"><span className="label">Lookup key</span> <code>{tuple(st.lookup.client, st.lookup.server, st.lookup.port)}</code></p>}

      <div className="pg-card">
        <span className="label">At full size: one connection per request, closed by the client</span>
        <label className="nps-range">
          <span>{num(st.rate)} connections a second</span>
          <input type="range" min={100} max={2000} step={50} value={st.rate} onChange={(e) => dispatch({ type: "rate", rate: Number(e.target.value) })} />
        </label>
        <span className="label">Destination addresses</span>
        <PgChoice label="Destination addresses" value={String(st.servers)} options={["1", "2", "4"].map((v) => ({ value: v, label: v }))} onChange={(v) => dispatch({ type: "servers", servers: Number(v) })} />
        <dl className="pg-stats">
          <div><dt>In TIME-WAIT</dt><dd>{num(f.needed)}</dd></div>
          <div><dt>Tuples available</dt><dd>{num(f.have)}</dd></div>
          <div className={f.ok ? "" : "bad"}><dt>connect()</dt><dd>{f.ok ? "ok" : `fails at ${Math.round(f.failsAfter!)} s`}</dd></div>
          <div><dt>Safe up to</dt><dd>{num(maxRate(st.servers))}/s</dd></div>
        </dl>
      </div>

      {st.conns.length > 0 && (
        <div className="pg-result">
          <span className="label">What you built</span>
          <p>
            {st.peak} {st.peak === 1 ? "socket" : "sockets"} at once shared port {SERVER_PORT} on one server.{" "}
            {st.failures ? `connect() ran out of ports ${st.failures === 1 ? "once" : `${st.failures} times`}, toward one destination.` : "connect() has not run out of ports yet."}{" "}
            At {num(st.rate)} short connections a second to {st.servers === 1 ? "one address" : `${st.servers} addresses`}, a real client {f.ok ? "stays inside its range" : `runs out after about ${Math.round(f.failsAfter!)} s`}.
          </p>
          <p className="pg-takeaway">The server&apos;s port is one part of the key and is never used up. The client&apos;s ports are used up per destination. Reuse connections and the count stops growing with traffic.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Cloudflare on running out of ephemeral ports", href: "https://blog.cloudflare.com/how-to-stop-running-out-of-ephemeral-ports-and-start-to-love-long-lived-connections/" },
        { title: "Beej's Guide to Network Programming", href: "https://beej.us/guide/bgnet/html/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.nps-grid { display: grid; gap: 4px; grid-template-columns: 5.6em repeat(${PORTS.length}, minmax(0, 1fr)); align-items: center; }
.nps-row { display: contents; }
.nps-h { font-family: var(--f-code); font-size: .62rem; color: var(--ink-2); }
.nps-p { text-align: center; }
.nps-cell { border: 1px dashed var(--line); background: var(--surface); color: var(--ink-2); font-family: var(--f-code); font-size: .68rem; padding: 8px 0; min-width: 0; transition: background-color .2s var(--ease); }
.nps-cell.open { border: 1px solid var(--good); background: var(--good-bg); color: var(--good); font-weight: 700; }
.nps-cell.wait { border: 1px solid var(--pain); background: var(--pain-bg); color: var(--pain); }
.nps-cell.on { outline: 2px solid var(--accent); outline-offset: 1px; }
.nps-note { margin: 0; padding: 6px 10px; border-left: 3px solid var(--accent); font-size: .95rem; min-height: 3.2em; }
.nps-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.nps-table { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; max-height: 190px; overflow: auto; }
.nps-table li { padding: 1px 6px; border: 1px solid transparent; }
.nps-table li.hit { border-color: var(--accent); background: var(--hl); }
.nps-table code, .nps-key code { background: none; padding: 0; font-size: .72rem; overflow-wrap: anywhere; }
.nps-key { margin: 0; }
.nps-range { display: grid; gap: 4px; font-size: .95rem; }
.nps-range input { width: 100%; accent-color: var(--accent); }
@media (max-width: 520px) {
  .nps-grid { grid-template-columns: 3.6em repeat(${PORTS.length}, minmax(0, 1fr)); gap: 3px; }
  .nps-h { font-size: .52rem; } .nps-cell { font-size: .58rem; }
}
@media (prefers-reduced-motion: reduce) { .nps-cell { transition: none; } }
`;
