"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ALL, init, IP, MAC, NAME, outward, PORTS, stale, step, type Frame, type Lan, type State } from "./model";

const KIND: Record<Frame["kind"], string> = { ask: "ARP question", answer: "ARP answer", packet: "IP packet", announce: "announcement" };

function Machine({ d, st }: { d: Lan; st: State }) {
  const gateway = d === "gwa" || d === "gwb";
  const off = gateway && st.active !== d;
  const cache = Object.entries(st.caches[d]);
  return (
    <div className={"nea-dev" + (off ? " off" : "")}>
      <b>{NAME[d]}</b>
      <code>{gateway ? (off ? "no address" : IP.gateway) : IP[d]}</code>
      <code>MAC {MAC[d]}</code>
      <span className="label">ARP cache</span>
      {off ? <em>{st.active === "gwb" ? "switched off" : "standby"}</em> : cache.length === 0 ? <em>empty</em> : cache.map(([ip, mac]) => (
        <code key={ip} className={d === "app" && ip === IP.gateway && stale(st) ? "old" : ""}>{ip} → {mac}</code>
      ))}
    </div>
  );
}

export default function EthernetPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const t = st.trip;

  return (
    <PgFrame title="Who gets the frame?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The app sends a packet to the ledger, 10.0.2.30, which is behind the gateway. Which MAC address does the packet carry when it leaves the app?"
        options={[{ value: "ledger", label: "The ledger's" }, { value: "gateway", label: "The gateway's" }, { value: "switch", label: "The switch's" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="gateway"
        explain="The MAC names the next machine on this link. The ledger is on another link, so the app cannot even ask for its MAC. The switch passes frames on and is not named in them."
      />

      <div className="pg-card">
        <span className="label">One switch, four ports</span>
        <div className="nea-lan">{PORTS.map((d) => <Machine key={d} d={d} st={st} />)}</div>
        <div className="nea-switch">
          <span className="label">The switch&apos;s table</span>
          {PORTS.map((d, i) => <code key={d} className={st.table[MAC[d]] ? "" : "none"}>port {i + 1} {NAME[d]}: {st.table[MAC[d]] ? MAC[d] : "?"}</code>)}
        </div>
        <p className="pg-note">The ledger, {IP.ledger}, is behind the gateway. Its MAC ends in {MAC.ledger.slice(1)}.</p>
        <div className="pg-actions" role="group" aria-label="Send from the app">
          <PgButton primary onClick={() => dispatch({ type: "send", to: "ledger" })}>Send to the ledger</PgButton>
          <PgButton onClick={() => dispatch({ type: "send", to: "db" })}>Send to the database</PgButton>
        </div>
        <div className="pg-actions" role="group" aria-label="Forget">
          <PgButton onClick={() => dispatch({ type: "forgetSwitch" })}>The switch forgets</PgButton>
          <PgButton onClick={() => dispatch({ type: "forgetApp" })}>The app forgets</PgButton>
        </div>
        <div className="nea-move">
          <PgButton onClick={() => dispatch({ type: "move" })}>Move {IP.gateway} to {st.active === "gwa" ? "gw-b" : "gw-a"}</PgButton>
          <PgChoice<string> label="What the new gateway does" value={st.announce ? "yes" : "no"} options={[{ value: "no", label: "Say nothing" }, { value: "yes", label: "Announce it" }]} onChange={(v) => dispatch({ type: "announce", on: v === "yes" })} />
        </div>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">Frames of the last action</span>
        {!t && <p className="pg-note">Send something to see its frames.</p>}
        {t && t.frames.length === 0 && <p className="pg-note">No frame was sent. The address moved, and only {NAME[st.active]} knows.</p>}
        {t && t.frames.length > 0 && (
          <ol className="nea-frames">
            {t.frames.map((f, i) => (
              <li key={i} className={f.kind + (f.lost ? " lost" : "")}>
                <span className="nea-kind">{KIND[f.kind]}<em>{f.link === "lan" ? "this link" : "beyond the gateway"}</em></span>
                <span className="nea-head"><code className={f.dst === ALL ? "all" : ""}>to {f.dst}</code><code>from {f.src}</code></span>
                <span className="nea-body">{f.text}</span>
                <span className="nea-who">
                  {f.lost ? "Nobody takes it. " : ""}
                  {f.link === "far" ? `Reaches ${NAME[f.copies[0]]}` : f.dst === ALL ? `Copies to all: ${f.copies.map((c) => NAME[c]).join(", ")}` : f.flooded ? `Port unknown, so copies to ${f.copies.map((c) => NAME[c]).join(", ")}` : `Only to the port of ${NAME[f.copies[0]]}`}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>

      {t && (
        <div className="pg-result" aria-live="polite">
          <span className="label">{t.what === "move" ? "After the move" : t.ok ? "It arrived, and so did the reply" : "It got lost"}</span>
          <p>{summary(st)}</p>
          <p className="pg-takeaway">{takeaway(st)}</p>
          <p className="pg-note">So far: {st.frames} {st.frames === 1 ? "frame" : "frames"}, {st.floods} flooded for an unknown MAC, {st.lost} {st.lost === 1 ? "packet" : "packets"} lost.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the MAC address learning simulator of Engineers Universe", href: "https://engineersuniverse.com/labs/engineering/networking/mac-address-learning" },
        { title: "Practical Networking on ARP", href: "https://www.practicalnetworking.net/series/arp/traditional-arp/" },
      ]} />
      <p className="pg-note">Here an entry lasts until you clear it or a frame corrects it. Real entries also expire, after seconds to minutes. The MACs are shortened to their last byte.</p>
    </PgFrame>
  );
}

function summary(st: State): string {
  const t = st.trip!;
  if (t.what === "move") return st.announce
    ? `${NAME[st.active]} sent ${t.frames.length} frames, one on each side. ${st.caches.app[IP.gateway] ? "The app's entry for the gateway is right again." : "The app has no entry for the gateway yet, so there was nothing to correct."}`
    : stale(st) ? `The app still believes that ${IP.gateway} is at ${st.caches.app[IP.gateway]}, a machine that is off now.` : "The app has no wrong entry, so its next packet will find the new gateway.";
  const macs = outward(t).map((f) => f.dst);
  if (!t.ok) return `The frame went to ${macs[0]}, as the app's table says. That machine is off. The packet's IP addresses were right all the time.`;
  return t.what === "ledger"
    ? `Your packet for ${IP.ledger} was in ${macs.length} frames on its way: first to MAC ${macs[0]}, then to ${macs[1]}. The IP addresses inside never changed.`
    : `The database is on the same link, so one frame to MAC ${macs[0]} was enough. No gateway was involved.`;
}

function takeaway(st: State): string {
  const t = st.trip!;
  if (t.what === "move") return st.announce ? "An address that moves has to be announced, because every neighbour keeps its own table." : "Moving an address changes one machine. The tables of its neighbours stay as they were.";
  if (!t.ok) return "The IP address was right and the MAC was old. Let the app forget, or move the gateway again and announce it.";
  if (t.frames.some((f) => f.flooded)) return "The switch did not know the port and sent copies everywhere. It learns a port when that machine sends.";
  if (t.what === "ledger") return "The MAC leads to the next machine. The IP address leads to the last one.";
  return "On one link, the next machine is the last one.";
}

const CSS = `
.nea-lan { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.nea-dev { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 1px; align-content: start; min-width: 0; }
.nea-dev b { font-family: var(--f-code); font-size: .84rem; text-transform: uppercase; }
.nea-dev code, .nea-switch code { background: none; padding: 0; font-size: .7rem; overflow-wrap: anywhere; }
.nea-dev .label { margin-top: 4px; }
.nea-dev em { font-style: normal; font-size: .8rem; color: var(--ink-2); }
.nea-dev.off { border-style: dashed; opacity: .75; }
.nea-dev code.old { color: var(--pain); background: var(--pain-bg); }
.nea-switch { border: 1px solid var(--accent); background: var(--surface); padding: 6px 8px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 2px 8px; }
.nea-switch .label { grid-column: 1 / -1; }
.nea-switch code.none { color: var(--ink-2); }
.nea-move { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.nea-frames { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.nea-frames li { border: 1px solid var(--line); border-left: 3px solid var(--ink-2); background: var(--surface); padding: 6px 8px; display: grid; grid-template-columns: 8.5em minmax(0, 1fr); gap: 2px 10px; font-size: .84rem; }
.nea-frames li.packet { border-left-color: var(--accent); }
.nea-frames li.lost { border-color: var(--pain); background: var(--pain-bg); }
.nea-kind { grid-row: span 3; font-weight: 600; }
.nea-kind em { display: block; font-style: normal; font-weight: 400; font-size: .76rem; color: var(--ink-2); }
.nea-head { display: flex; flex-wrap: wrap; gap: 4px; }
.nea-head code { font-size: .72rem; border: 1px solid var(--line); background: var(--bg); padding: 1px 6px; }
.nea-head code.all { border-color: var(--accent); }
.nea-body { font-family: var(--f-code); font-size: .74rem; overflow-wrap: anywhere; }
.nea-who { font-size: .8rem; color: var(--ink-2); }
@media (max-width: 620px) {
  .nea-lan, .nea-switch { grid-template-columns: 1fr 1fr; }
  .nea-frames li { grid-template-columns: 1fr; }
  .nea-kind { grid-row: auto; }
  .nea-kind em { display: inline; margin-left: 8px; }
}
`;
