"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ACK_DELAYS, OVERHEAD, RTTS, init, simulate, step, type Run, type Setup, type Writes } from "./model";

const time = (ms: number) => ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : ms >= 10 ? `${Math.round(ms)} ms` : `${ms.toFixed(1)} ms`;
const WRITES: Record<Writes, string> = { two: "Header, then body", one: "One write", many: "40 small writes" };
const describe = (s: Setup) => `${WRITES[s.writes]}, ${s.nodelay ? "NODELAY on" : "Nagle on"}, ACK ${s.ackDelay ? `after ${s.ackDelay} ms` : "at once"}, ${s.body} B body, ${s.rtt} ms trip`;

/** Client on the upper line, server on the lower one, time to the right. */
function Timeline({ r }: { r: Run }) {
  const W = 480, H = 118, top = 26, bottom = H - 26;
  const x = (ms: number) => 6 + (ms / r.total) * (W - 12);
  return (
    <svg className="nnd-svg" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`The client sends ${r.sent} ${r.sent === 1 ? "packet" : "packets"}. ${r.held ? `${r.held.bytes} bytes are held for ${time(r.held.to - r.held.from)}. ` : ""}${r.ackWait ? `The server holds its ACK for ${time(r.ackWait.to - r.ackWait.from)}. ` : ""}The answer is there after ${time(r.total)}.`}>
      <line x1={0} x2={W} y1={top} y2={top} className="nnd-host" />
      <line x1={0} x2={W} y1={bottom} y2={bottom} className="nnd-host" />
      {r.held && <rect x={x(r.held.from)} y={top - 7} width={Math.max(2, x(r.held.to) - x(r.held.from))} height={7} className="nnd-held" />}
      {r.ackWait && <rect x={x(r.ackWait.from)} y={bottom} width={Math.max(2, x(r.ackWait.to) - x(r.ackWait.from))} height={7} className="nnd-ackwait" />}
      {r.packets.map((p, i) => {
        const down = p.from === "client";
        return <line key={i} x1={x(p.at)} y1={down ? top : bottom} x2={x(p.lands)} y2={down ? bottom : top} className={`nnd-${p.kind}`} />;
      })}
      <text x={4} y={13}>client{r.held ? `: holds ${r.held.bytes} B` : ""}</text>
      <text x={4} y={H - 6}>server{r.ackWait ? `: holds the ACK for ${time(r.ackWait.to - r.ackWait.from)}` : ""}</text>
      <text x={W - 4} y={13} textAnchor="end">{time(r.total)}</text>
    </svg>
  );
}

function why(s: Setup, r: Run): { text: string; bad: boolean } {
  if (r.held && r.ackWait) return { bad: true, text: `The client will not send its last ${r.held.bytes} bytes before the first packet is acknowledged. The server has only part of a request, so it has no answer to send, and keeps its ACK back for ${s.ackDelay} ms. Both wait.` };
  if (r.held && s.body > 1460) return { bad: false, text: "The full segments force an ACK at once, so the timer never matters. The small tail still waited one round trip for that ACK." };
  if (r.held) return { bad: false, text: "The ACK comes at once, but the rest of the message still had to wait for it. That is one extra round trip." };
  if (s.writes === "one") return { bad: false, text: r.sent === 1 ? "The whole request is in one packet. The server can answer, and the answer carries the ACK. Neither rule has anything to hold back." : `The request leaves in ${r.sent} packets without a pause. Nothing small was waiting for an ACK.` };
  return { bad: r.sent > 5, text: r.sent > 5 ? `Fast, but ${r.sent} packets carry ${s.body + 4} bytes of request and ${r.sent * OVERHEAD} bytes of IP and TCP headers.` : `NODELAY sends every write at once: ${r.sent} packets, no waiting.` };
}

export default function NaglePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const s = st.setup, r = simulate(s), w = why(s, r);
  const set = (change: Partial<Setup>) => dispatch({ type: "set", change });
  const best = simulate({ ...s, writes: "one" });
  const slowest = st.history.reduce((m, h) => Math.max(m, h.total), 0);

  return (
    <PgFrame title="Two polite waits" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A client sends a 4-byte header with one write call and a 200-byte body with a second one, then reads the answer. A round trip takes 0.2 ms and the server needs 0.1 ms. How long until the answer is there?"
        options={[{ value: "fast", label: "About 0.3 ms" }, { value: "trip", label: "About 0.5 ms" }, { value: "stall", label: "About 40 ms" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.sent}
        answer="stall"
        explain="The body waits for the header's ACK. The server holds that ACK for 40 ms, because it hopes to send it with an answer. The network was idle nearly all of that time."
      />

      <div className="pg-card">
        <span className="label">How the program writes the request</span>
        <PgChoice<Writes> label="Writes" value={s.writes} options={(["two", "one", "many"] as const).map((v) => ({ value: v, label: WRITES[v] }))} onChange={(v) => set({ writes: v })} />
        <span className="label">Body</span>
        <PgChoice label="Body size" value={String(s.body)} disabledOptions={s.writes === "many" ? ["3000"] : []} options={[{ value: "200", label: "200 bytes" }, { value: "3000", label: "3,000 bytes" }]} onChange={(v) => set({ body: Number(v) })} />
        <label className="nnd-check"><input type="checkbox" checked={s.nodelay} onChange={(e) => set({ nodelay: e.target.checked })} /> Client sets TCP_NODELAY</label>
        <span className="label">The server acknowledges</span>
        <PgChoice label="ACK delay" value={String(s.ackDelay)} options={ACK_DELAYS.map((d) => ({ value: String(d), label: d ? `after ${d} ms` : "at once" }))} onChange={(v) => set({ ackDelay: Number(v) })} />
        <span className="label">Round trip</span>
        <PgChoice label="Round trip" value={String(s.rtt)} options={RTTS.map((d) => ({ value: String(d), label: `${d} ms` }))} onChange={(v) => set({ rtt: Number(v) })} />
        {!st.sent && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "send" })}>Send one request</PgButton></div>}
      </div>

      {st.sent && (
        <div className="pg-card">
          <Timeline r={r} />
          <p className="nnd-key"><i className="d" /> data <i className="a" /> ACK <i className="r" /> answer <i className="h" /> waiting on purpose</p>
          <p className={"nnd-note" + (w.bad ? " bad" : "")} aria-live="polite">{w.text}</p>
          <dl className="pg-stats">
            <div className={r.ackWait && r.held ? "bad" : ""}><dt>Answer after</dt><dd>{time(r.total)}</dd></div>
            <div className={r.sent > 5 ? "bad" : ""}><dt>Request packets</dt><dd>{r.sent}</dd></div>
            <div><dt>Header bytes</dt><dd>{r.sent * OVERHEAD} B</dd></div>
            <div><dt>One connection</dt><dd>{Math.floor(1000 / r.total).toLocaleString("en")} req/s</dd></div>
          </dl>
        </div>
      )}

      {st.history.length > 1 && (
        <div className="pg-card">
          <span className="label">Your runs, newest first</span>
          <ul className="nnd-runs">
            {st.history.map((h) => (
              <li key={describe(h.setup)}>
                <span>{describe(h.setup)}</span><b>{time(h.total)} · {h.packets} pkt</b>
                <i style={{ width: `${Math.max(0.5, (h.total / slowest) * 100)}%` }} className={h.total > 40 && h.setup.rtt < 20 ? "bad" : ""} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {st.sent && (
        <div className="pg-result">
          <span className="label">What it costs a page</span>
          <label className="nnd-range"><span>The page makes {st.calls} such {st.calls === 1 ? "call" : "calls, one after another"}</span>
            <input type="range" min={1} max={50} value={st.calls} onChange={(e) => dispatch({ type: "calls", n: Number(e.target.value) })} /></label>
          <p>
            Written this way they take {time(r.total * st.calls)} and {r.sent * st.calls} packets.{" "}
            {s.writes === "one" ? "That is the least this path allows." : `With one write each they would take ${time(best.total * st.calls)} and ${best.sent * st.calls} packets.`}
          </p>
          <p className="pg-takeaway">Build the whole message, then write it once. TCP_NODELAY removes the wait. One write also removes the extra packets.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Julia Evans on a 40 ms delay in an HTTP client", href: "https://jvns.ca/blog/2015/11/21/why-you-should-understand-a-little-about-tcp/" },
        { title: "RFC 9293 on Nagle's algorithm", href: "https://www.rfc-editor.org/rfc/rfc9293.html#section-3.7.4" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.nnd-svg { width: 100%; height: auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.nnd-svg text { font-family: var(--f-code); font-size: 11px; fill: var(--ink); }
.nnd-host { stroke: var(--line); stroke-width: 2; }
.nnd-data { stroke: var(--accent); stroke-width: 2; }
.nnd-ack { stroke: var(--ink-2); stroke-width: 1.5; stroke-dasharray: 4 3; }
.nnd-reply { stroke: var(--good); stroke-width: 2; }
.nnd-held, .nnd-ackwait { fill: var(--pain); }
.nnd-key { margin: 0; font-size: .8rem; color: var(--ink-2); }
.nnd-key i { display: inline-block; width: 12px; height: 4px; vertical-align: middle; margin: 0 2px 0 8px; }
.nnd-key i.d { background: var(--accent); margin-left: 0; } .nnd-key i.a { background: var(--ink-2); } .nnd-key i.r { background: var(--good); } .nnd-key i.h { background: var(--pain); height: 8px; }
.nnd-note { margin: 0; padding: 6px 10px; border-left: 3px solid var(--accent); font-size: .95rem; min-height: 4.4em; }
.nnd-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.nnd-check { display: flex; gap: 6px; align-items: flex-start; font-size: .92rem; }
.nnd-check input { margin-top: 4px; }
.nnd-range { display: grid; gap: 2px; font-size: .95rem; width: 100%; }
.nnd-range input { width: 100%; accent-color: var(--accent); }
.nnd-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.nnd-runs li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; font-size: .84rem; }
.nnd-runs b { font-family: var(--f-code); font-size: .74rem; white-space: nowrap; }
.nnd-runs i { grid-column: 1 / -1; display: block; height: 6px; background: var(--accent); }
.nnd-runs i.bad { background: var(--pain); }
`;
