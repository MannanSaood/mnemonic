"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  A_IP, B_IP, FAR_IP, GATEWAY, MAX_BITS, MIN_BITS, PAYMENTS, PEER_MAX, PEER_MIN, RULER, STARTS,
  bitsOf, contains, init, ping, range, shared, size, step, toIp, type Leg, type Start, type Target,
} from "./model";

const n = (v: number) => v.toLocaleString("en-US");
const span = (ip: string, bits: number) => { const r = range(ip, bits); return `${toIp(r.first)} to ${toIp(r.last)}`; };

/** 32 bits with the border drawn after the prefix. */
function Bits({ ip, bits }: { ip: string; bits: number }) {
  const b = bitsOf(ip);
  return (
    <div className="nip-bits" aria-hidden="true">
      {[...b].map((x, i) => <i key={i} className={(i < bits ? "net" : "") + (i === bits ? " edge" : "") + (i % 8 === 0 && i ? " oct" : "")}>{x}</i>)}
    </div>
  );
}

function Host({ name, ip, bits, others, onChange }: { name: string; ip: string; bits: number; others: string[]; onChange: (b: number) => void }) {
  return (
    <div className="pg-side">
      <header><h4>{name}</h4><code>{ip}/{bits}</code></header>
      <Bits ip={ip} bits={bits} />
      <label className="nip-range">
        <span>Prefix length /{bits}</span>
        <input type="range" min={MIN_BITS} max={MAX_BITS} value={bits} onChange={(e) => onChange(Number(e.target.value))} aria-valuetext={`slash ${bits}, ${n(size(bits))} addresses`} />
      </label>
      <p className="pg-note">Neighbours: {span(ip, bits)}, {n(size(bits))} addresses.</p>
      <ul className="nip-nb">
        {others.map((o) => <li key={o} className={contains(ip, bits, o) ? "in" : ""}><code>{o}</code>{contains(ip, bits, o) ? "neighbour" : "elsewhere"}</li>)}
      </ul>
    </div>
  );
}

const HOP = { direct: "straight across", router: "by way of the router", none: "no route" };
function LegRow({ label, leg }: { label: string; leg: Leg | null }) {
  return (
    <li className={leg ? (leg.ok ? "ok" : "bad") : "idle"}>
      <b>{label}</b>
      <span>{leg ? <><code>{leg.from} → {leg.to}</code> {leg.ok ? HOP[leg.hop] : leg.hop === "none" ? "no route" : "nobody answers"}<br /><small>{leg.why}</small></> : "Nothing arrived, so there is nothing to answer."}</span>
    </li>
  );
}

export default function CidrPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = ping(st.aBits, st.bBits, st.target);
  const over = shared(st.start, st.peerBits);
  const p = range(PAYMENTS.ip, PAYMENTS.bits), o = range(st.start, st.peerBits), w = range(RULER.ip, RULER.bits);
  const pos = (x: { first: number; last: number }) => ({ left: `${((x.first - w.first) / size(RULER.bits)) * 100}%`, width: `max(3px, ${((x.last - x.first + 1) / size(RULER.bits)) * 100}%)` });

  return (
    <PgFrame title="Who is my neighbour?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Orders and ledger are plugged into the same link. Orders was moved to /23. Ledger still says /24. Orders pings ledger. What happens?"
        options={[{ value: "works", label: "It works: same cable" }, { value: "half", label: "Ledger gets it, orders hears nothing" }, { value: "nothing", label: "Nothing reaches ledger" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="half"
        explain="Each host decides with its own prefix. For orders, ledger is a neighbour. For ledger, orders is elsewhere, and its router is elsewhere too, so the answer has no way out."
      />

      <div className="pg-card">
        <span className="label">One link: two hosts and the router {GATEWAY}</span>
        <div className="pg-sides">
          <Host name="orders" ip={A_IP} bits={st.aBits} others={[B_IP, GATEWAY, FAR_IP]} onChange={(bits) => dispatch({ type: "a", bits })} />
          <Host name="ledger" ip={B_IP} bits={st.bBits} others={[A_IP, GATEWAY]} onChange={(bits) => dispatch({ type: "b", bits })} />
        </div>
        <PgChoice<Target> label="Ping target" value={st.target} options={[{ value: "B", label: "ledger, same link" }, { value: "far", label: "reports, behind the router" }]} onChange={(target) => dispatch({ type: "target", target })} />
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "ping" })}>Ping from orders</PgButton></div>
        <ul className="nip-legs" aria-live="polite">
          {st.sent ? <><LegRow label="Out" leg={r.out} /><LegRow label="Back" leg={r.back} /></> : <li className="idle"><b>Ready</b><span>Move a border or send the ping.</span></li>}
        </ul>
      </div>

      <div className="pg-card">
        <span className="label">Later: join the payments and analytics networks</span>
        <p className="pg-line"><span>payments</span><code>{PAYMENTS.ip}/{PAYMENTS.bits}</code></p>
        <PgChoice<Start> label="Analytics network starts at" value={st.start} options={STARTS.map((v) => ({ value: v, label: v }))} onChange={(start) => dispatch({ type: "start", start })} />
        <label className="nip-range">
          <span>analytics {toIp(o.first)}/{st.peerBits}, {n(size(st.peerBits))} addresses</span>
          <input type="range" min={PEER_MIN} max={PEER_MAX} value={st.peerBits} onChange={(e) => dispatch({ type: "peerBits", bits: Number(e.target.value) })} aria-valuetext={`slash ${st.peerBits}`} />
        </label>
        <div className="nip-ruler" role="img" aria-label={over ? `The networks share ${n(over)} addresses` : "The networks share no addresses"}>
          <i className="pay" style={pos(p)} /><i className={"ana" + (over ? " bad" : "")} style={pos(o)} />
        </div>
        <p className="pg-line nip-ends"><code>{toIp(w.first)}</code><code>{toIp(w.last)}</code></p>
        <p className={"nip-peer " + (over ? "bad" : "good")} aria-live="polite">
          {over
            ? `Peering refused. ${n(over)} addresses exist in both networks, so a router could not tell which side ${toIp(Math.max(p.first, o.first))} means.`
            : "Peering allowed. Every address belongs to one side only."}
        </p>
      </div>

      {st.sent && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your borders did</span>
          <p>
            Orders with /{st.aBits} sees {n(size(st.aBits))} neighbour addresses and ledger with /{st.bBits} sees {n(size(st.bBits))}.{" "}
            {r.outcome === "answered" ? "The ping was answered." : r.outcome === "lost-back" ? "The ping arrived and the answer was lost." : "The ping never arrived."}
            {" "}The two networks you drew share {over ? n(over) : "no"} addresses.
          </p>
          <p className="pg-takeaway">
            {r.outcome === "answered"
              ? "The prefix length decides who is a neighbour, and every host applies its own. Check both ends, and check ranges for overlap before you need to join them."
              : "No cable changed. One number decided who counts as a neighbour. Move a border until both directions work."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "the CIDR subnet MicroSim by Dan McCreary", href: "https://dmccreary.github.io/networking/sims/cidr-subnet-calculator/" },
        { title: "Visual Subnet Calculator", href: "https://github.com/ckabalan/visualsubnetcalc" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.nip-bits { display: grid; grid-template-columns: repeat(32, minmax(0, 1fr)); font-family: var(--f-code); font-size: .56rem; border: 1px solid var(--line); }
.nip-bits i { font-style: normal; text-align: center; padding: 3px 0; color: var(--ink-2); overflow: hidden; }
.nip-bits i.oct { border-left: 1px solid var(--line); }
.nip-bits i.net { background: var(--hl); color: var(--ink); }
.nip-bits i.edge { border-left: 2px solid var(--accent); }
.nip-range { display: grid; gap: 4px; font-family: var(--f-code); font-size: .76rem; }
.nip-range input { width: 100%; accent-color: var(--accent); min-height: 24px; }
.nip-nb { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-size: .84rem; }
.nip-nb li { display: flex; justify-content: space-between; gap: 8px; border-left: 3px solid var(--line); padding-left: 8px; color: var(--ink-2); }
.nip-nb li.in { border-left-color: var(--accent); color: var(--ink); }
.nip-nb code, .nip-legs code { font-size: .74rem; }
.nip-legs { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; min-height: 7em; align-content: start; }
.nip-legs li { display: grid; grid-template-columns: 3.4em minmax(0, 1fr); gap: 8px; border-left: 3px solid var(--line); background: var(--surface); padding: 6px 8px; font-size: .92rem; }
.nip-legs li.ok { border-left-color: var(--good); }
.nip-legs li.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.nip-legs small { color: var(--ink-2); font-size: .86rem; }
.nip-ruler { position: relative; height: 44px; border: 1px solid var(--line); background: var(--surface); }
.nip-ruler i { position: absolute; height: 18px; transition: left .25s var(--ease), width .25s var(--ease); }
.nip-ruler .pay { top: 2px; background: var(--accent); }
.nip-ruler .ana { bottom: 2px; background: var(--good); }
.nip-ruler .ana.bad { background: var(--pain); }
.nip-ends code { font-size: .68rem; }
.nip-peer { margin: 0; border-left: 3px solid var(--good); padding: 4px 8px; }
.nip-peer.bad { border-left-color: var(--pain); }
@media (prefers-reduced-motion: reduce) { .nip-ruler i { transition: none; } }
`;
