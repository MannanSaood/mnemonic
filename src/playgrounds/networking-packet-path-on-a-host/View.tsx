"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CASES, ERRORS, STATIONS, dump, init, step, suspects, travel, type Fault, type Side } from "./model";

const SIDES: { id: Side; label: string }[] = [
  { id: "client", label: "Client host" }, { id: "wire", label: "Between" }, { id: "server", label: "Server host" },
];
const nameOf = (f: Fault) => STATIONS.find((s) => s.id === f)?.name ?? "";

export default function PacketPathPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const { passed, stop } = travel(st.fault);
  const inCase = st.caseNo !== null, hidden = inCase && !st.guess;
  const err = ERRORS[st.fault], left = suspects(st.fault, st.looked);
  const done = st.caseNo === CASES.length - 1 && st.guess !== null;
  const right = st.solved.filter((s) => s.right).length, looks = st.solved.reduce((n, s) => n + s.looks, 0);

  return (
    <PgFrame title="Where did the packet stop?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A firewall rule on the server drops everything for port 9000. You run tcpdump on that server while a client connects. What does it print?"
        options={[{ value: "syn", label: "The client's SYN, again and again" }, { value: "nothing", label: "Nothing" }, { value: "reject", label: "A rejection" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="syn"
        explain="On the way in, tcpdump gets its copy before the firewall looks at the packet. So a packet in the dump has reached the host, and may still never reach the program."
      />

      <div className="pg-card">
        {!inCase && <>
          <span className="label">Break one station</span>
          <PgChoice<Fault> label="What is broken" value={st.fault} onChange={(value) => dispatch({ type: "fault", value })}
            options={[{ value: "none", label: "Nothing" }, ...STATIONS.filter((s) => s.broken).map((s) => ({ value: s.id as Fault, label: `${s.name}: ${s.broken}` }))]} />
        </>}
        {inCase && <p className="pps-case"><b>Case {st.caseNo! + 1} of {CASES.length}.</b> The client reports <code>{err.code}</code> {err.when}. Something on the way is broken. Look, then name the station.</p>}

        <div className="pps-path">
          {SIDES.map((side) => (
            <div key={side.id} className="pps-side">
              <span className="label">{side.label}</span>
              <ol>
                {STATIONS.filter((s) => s.side === side.id).map((s) => {
                  const tap = s.id === "tapA" || s.id === "tapB" ? s.id : null;
                  const shown = tap ? !hidden || st.looked.includes(tap) : !hidden;
                  const cls = !shown ? "hide" : stop === s.id ? "stop" : passed.includes(s.id) ? "pass" : "never";
                  return (
                    <li key={s.id} className={`pps-st ${cls}${tap ? " tap" : ""}`}>
                      <b>{s.name}</b>
                      <span>{tap && shown ? dump(tap, st.fault) : stop === s.id && shown ? s.broken : s.job}</span>
                      {hidden && tap && !st.looked.includes(tap) && <button className="pg-btn" onClick={() => dispatch({ type: "look", tap })}>Run it here</button>}
                      {hidden && !tap && <button className="pg-btn ghost" onClick={() => dispatch({ type: "guess", value: s.id as Fault })}>It stops here</button>}
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
        <div className="pg-actions">
          {!inCase && <PgButton primary onClick={() => dispatch({ type: "case" })}>Hide the fault, let me find it</PgButton>}
          {inCase && !done && <PgButton primary disabled={hidden} onClick={() => dispatch({ type: "case" })}>Next case</PgButton>}
          {inCase && <PgButton onClick={() => dispatch({ type: "open" })}>Back to breaking things</PgButton>}
        </div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">{inCase ? "What you know" : "What the program sees"}</span>
        {hidden ? <>
          <p>{left.length === 1 ? "One station fits" : `${left.length} stations fit`} the error{st.looked.length ? ` and your ${st.looked.length === 1 ? "dump" : "two dumps"}` : ""}.</p>
          <p className="pg-takeaway">{left.length > 1 ? "The error alone cannot tell them apart. A dump at the edge of a host does." : "Nothing else is left. Name it."}</p>
        </> : inCase ? <>
          <p>{st.guess === st.fault ? "Right" : `It was ${nameOf(st.fault)}`}: {STATIONS.find((s) => s.id === st.fault)!.broken}.{" "}
            {done && <>You named {right} of {CASES.length} and ran {looks} dump{looks === 1 ? "" : "s"}.</>}</p>
          <p className="pg-takeaway">
            {st.fault === "input" ? "The server's dump shows the SYN and the program never gets it. What is between the two is the input filter."
              : st.fault === "output" ? "The client's dump shows nothing at all, and there was no error about a route or a neighbour. The output filter comes before tcpdump."
              : "It left the client and did not arrive at the server. No setting on either host explains that."}
            {done && " Three causes gave the same timeout, and two dumps were enough to separate them."}
          </p>
        </> : <>
          <p><code>{err.code}</code> {err.when}. {stop ? `The first packet passed ${passed.filter((p) => !p.startsWith("tap")).length} of 6 stations.` : "The first packet passed all 6 stations."}</p>
          <p className="pg-takeaway">
            {st.fault === "none" ? "Every packet takes this way, in this order. Break a station and see how it looks from the program."
              : err.code === "ETIMEDOUT" ? "Three different faults give this same timeout. The program cannot say which, and the two dumps can."
              : st.fault === "socket" ? "A refusal is good news about the path: the packet went all the way, and the server's kernel answered."
              : "The client's own kernel noticed, so the error names the station. Nothing left this host for the server."}
          </p>
        </>}
      </div>

      <PgSources links={[
        { title: "Packet flow in Netfilter (Jan Engelhardt)", href: "https://commons.wikimedia.org/wiki/File:Netfilter-packet-flow.svg" },
        { title: "Julia Evans, What's a network interface?", href: "https://jvns.ca/blog/2017/09/03/network-interfaces/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pps-case { margin: 0; overflow-wrap: anywhere; }
.pps-path { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; margin-top: 10px; }
.pps-side ol { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 6px; }
.pps-st { border: 1.5px solid var(--line); background: var(--surface); padding: 7px 9px; display: grid; gap: 2px; margin: 0; }
.pps-st b { font-family: var(--f-code); font-size: .8rem; }
.pps-st span { font-size: .8rem; overflow-wrap: anywhere; }
.pps-st.tap { border-style: dashed; }
.pps-st.pass { border-color: var(--accent); }
.pps-st.stop { border-color: var(--pain); background: var(--pain-bg); }
.pps-st.stop span { color: var(--pain); font-weight: 600; }
.pps-st.never { opacity: .55; }
.pps-st button { justify-self: start; margin-top: 3px; }
`;
