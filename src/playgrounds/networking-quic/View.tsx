"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { delayed, init, LOST, MAX_RTT, MIN_RTT, PACKETS, PHOTOS, runs, step, total, type Run, type State } from "./model";

const NAME = { tcp: "TCP + TLS 1.3", quic: "QUIC" } as const;
const names = (list: number[]) => list.map((i) => PHOTOS[i]).join(", ");

function Lane({ r, st, max }: { r: Run; st: State; max: number }) {
  const x = (t: number) => `${(t / max) * 100}%`;
  const late = delayed(r, st);
  const moved = r.moved !== null;
  return (
    <div className="pg-side">
      <header><h4>{NAME[r.proto]}</h4><span className={"pg-status" + (r.connections === 1 ? " done" : "")}>{r.connections === 1 ? "1 connection" : `${r.connections} connections`}</span></header>
      <div className="nqu-chart" role="img" aria-label={`${NAME[r.proto]}: ${r.done.map((d, i) => `photo ${PHOTOS[i]} complete at ${d} ms`).join(", ")}`}>
        <div className="nqu-row"><b>set-up</b><div className="nqu-lane">
          {r.setup.map((s, i) => <i key={i} className="hand" style={{ left: x(s.from), width: x(s.to - s.from) }} />)}
        </div></div>
        {r.done.map((d, p) => (
          <div key={p} className="nqu-row"><b>photo {PHOTOS[p]}</b><div className="nqu-lane">
            {r.packets.filter((k) => k.photo === p && k.deliver > k.arrive).map((k) => <i key={`w${k.n}`} className="wait" style={{ left: x(k.arrive), width: x(k.deliver - k.arrive) }} />)}
            {r.packets.filter((k) => k.photo === p).map((k) => <i key={k.n} className={"pkt" + (k.lost ? " lost" : "")} style={{ left: x(k.arrive) }} />)}
            <i className="end" style={{ left: x(d) }} />
          </div></div>
        ))}
        {moved && <div className="nqu-over"><i style={{ left: x(r.moved!) }} /></div>}
      </div>
      <p className="pg-line nqu-num"><span>first packet leaves</span><b>{r.packets[0].sent} ms</b></p>
      <p className="pg-line nqu-num"><span>silent after the change</span><b>{moved ? `${r.silent} ms` : "–"}</b></p>
      <p className="pg-line nqu-num"><span>late because of the loss</span><b>{st.lose ? `${late.length} of ${PHOTOS.length}` : "–"}</b></p>
      <p className="pg-line nqu-num"><span>all photos complete</span><b>{total(r)} ms</b></p>
      <div className="nqu-id">
        <span className="label">What the server looks up</span>
        {r.proto === "tcp"
          ? <><code>198.51.100.7:51000 → server:443</code>{moved && <code className="bad">192.0.2.44:38211 → server:443 · unknown</code>}</>
          : <><code>id 7c3f…</code>{moved && <code className="good">id e90b… · same connection</code>}</>}
      </div>
    </div>
  );
}

export default function QuicPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const both = runs(st);
  const [tcp, quic] = both;
  const max = Math.max(...both.map(total)) * 1.03;

  return (
    <PgFrame title="Leave the building" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A round trip takes 100 ms. In the middle of the upload the phone changes from Wi-Fi to mobile and gets a new address. For how long can each one send no data?"
        options={[{ value: "same", label: "Both for 100 ms" }, { value: "two", label: "TCP for 200 ms, QUIC not at all" }, { value: "stop", label: "Both have to start again: 200 ms" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="two"
        explain="TCP is tied to the old address, so the app needs a new connection: one round trip for TCP and one for TLS. QUIC puts a connection id in each packet. The server knows the id and goes on."
      />

      <div className="pg-card">
        <span className="label">What happens to the phone</span>
        <div className="pg-actions" role="group" aria-label="Network change">
          <PgButton primary onClick={() => dispatch({ type: "move", after: 10 })}>Leave Wi-Fi after packet 10</PgButton>
          <PgButton onClick={() => dispatch({ type: "move", after: 0 })} disabled={st.moveAfter === 0}>Stay on Wi-Fi</PgButton>
          <PgButton onClick={() => dispatch({ type: "lose", on: !st.lose })}>{st.lose ? `Do not lose packet ${LOST}` : `Lose packet ${LOST}`}</PgButton>
        </div>
        <label className="nqu-range"><span>Round trip: {st.rtt} ms</span>
          <input type="range" min={MIN_RTT} max={MAX_RTT} step={20} value={st.rtt} aria-valuetext={`${st.rtt} milliseconds`} onChange={(e) => dispatch({ type: "rtt", ms: Number(e.target.value) })} />
        </label>
        <label className="nqu-range"><span>{st.moveAfter ? `Leaves Wi-Fi after packet ${st.moveAfter} of ${PACKETS}` : "Stays on Wi-Fi"}</span>
          <input type="range" min={0} max={PACKETS - 1} value={st.moveAfter} aria-valuetext={st.moveAfter ? `after packet ${st.moveAfter}` : "never"} onChange={(e) => dispatch({ type: "move", after: Number(e.target.value) })} />
        </label>
      </div>

      <div className="pg-sides">{both.map((r) => <Lane key={r.proto} r={r} st={st} max={max} />)}</div>
      <p className="nqu-key">
        <span><i className="hand" />handshake</span><span><i className="pkt" />packet arrives</span>
        {st.lose && <><span><i className="pkt lost" />copy arrives</span><span><i className="wait" />arrived, must wait</span></>}
        <span><i className="end" />photo complete</span>{st.moveAfter > 0 && <span><i className="cut" />new address</span>}
      </p>

      {(st.revealed || st.lose) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your changes cost</span>
          <p>{summary(st, tcp, quic)}</p>
          <p className="pg-takeaway">{takeaway(st, tcp, quic)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "The Illustrated QUIC Connection", href: "https://quic.xargs.org/" },
        { title: "APNIC on how QUIC changes networks", href: "https://blog.apnic.net/2023/10/02/how-quic-helps-you-seamlessly-connect-to-different-networks/" },
      ]} />
      <p className="pg-note">This is the best case for TCP: the app hears of the new network at once and resends nothing. Without that notice it waits for a timeout first. After a change, both also start again with a small congestion window, which the model leaves out.</p>
    </PgFrame>
  );
}

function summary(st: State, tcp: Run, quic: Run): string {
  const parts = [`At ${st.rtt} ms per round trip, the photos were complete after ${total(tcp)} ms on TCP and ${total(quic)} ms on QUIC.`];
  if (tcp.moved !== null) parts.push(`The change of network silenced TCP for ${tcp.silent} ms and QUIC for ${quic.silent} ms.`);
  if (st.lose) parts.push(`The lost packet delayed ${names(delayed(tcp, st)) || "no photo"} on TCP and ${names(delayed(quic, st)) || "no photo"} on QUIC.`);
  return parts.join(" ");
}

function takeaway(st: State, tcp: Run, quic: Run): string {
  const saved = total(tcp) - total(quic), trips = Math.round((saved / st.rtt) * 10) / 10;
  if (tcp.moved !== null && !st.lose) return `QUIC was ${saved} ms faster, which is ${trips} round trips: one at the start, and those of the connection it did not have to open again.`;
  if (delayed(tcp, st).length > delayed(quic, st).length) return "One order for everything makes everything wait. An order per stream keeps the damage in one photo.";
  if (tcp.moved !== null) return `TCP was silent for ${tcp.silent} ms while it opened a new connection. QUIC kept its connection, and with it the streams and the keys.`;
  if (st.lose) return "The copy came back before the photos were finished, so the loss cost little. Try a longer round trip.";
  return `QUIC was ${saved} ms faster, which is ${trips} round trip${trips === 1 ? "" : "s"}. Without a loss or a change of network, that is all it saves.`;
}

const CSS = `
.nqu-range { display: grid; gap: 4px; font-family: var(--f-code); font-size: .76rem; }
.nqu-range input { width: 100%; accent-color: var(--accent); min-height: 24px; }
.nqu-chart { position: relative; display: grid; gap: 3px; }
.nqu-row { display: grid; grid-template-columns: 62px minmax(0, 1fr); align-items: center; font-family: var(--f-code); font-size: .66rem; }
.nqu-row b { font-weight: 500; color: var(--ink-2); }
.nqu-lane { position: relative; height: 15px; background: var(--surface); }
.nqu-lane i { position: absolute; top: 3px; height: 9px; }
.nqu-lane .hand, .nqu-key .hand { background: var(--ink-2); border-right: 2px solid var(--bg); }
.nqu-lane .pkt, .nqu-key .pkt { width: 3px; background: var(--accent); }
.nqu-lane .pkt.lost, .nqu-key .pkt.lost { background: var(--pain); }
.nqu-lane .wait, .nqu-key .wait { background: var(--pain-bg); border-bottom: 2px solid var(--pain); }
.nqu-lane .end { top: 0; height: 15px; border-left: 2px solid var(--good); margin-left: 4px; }
.nqu-over { position: absolute; top: 0; bottom: 0; left: 62px; right: 0; pointer-events: none; }
.nqu-over i { position: absolute; top: 0; bottom: 0; border-left: 1px dashed var(--ink); }
.nqu-num { font-size: .84rem; }
.nqu-num b { font-family: var(--f-code); font-size: .78rem; }
.nqu-id { border-top: 1px solid var(--line); padding-top: 6px; display: grid; gap: 2px; }
.nqu-id code { background: none; padding: 0; font-size: .7rem; overflow-wrap: anywhere; }
.nqu-id .bad { color: var(--pain); }
.nqu-id .good { color: var(--good); }
.nqu-key { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0; font-size: .82rem; color: var(--ink-2); }
.nqu-key span { display: inline-flex; align-items: center; gap: 6px; }
.nqu-key i { display: inline-block; height: 10px; }
.nqu-key .hand, .nqu-key .wait { width: 18px; }
.nqu-key .end { border-left: 2px solid var(--good); }
.nqu-key .cut { border-left: 1px dashed var(--ink); }
`;
