"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CASES, current, extraOpen, init, letIn, path, solved, step, works, type Side } from "./model";

type Guess = "works" | "still";
const POINT = { there: "Way there", door: "Firewall", back: "Way back" };
const n = (x: number) => x.toLocaleString("en-US");
const Table = ({ side, port }: { side: Side; port?: number }) => (
  <div className="dcn-side">
    <b>{side.name}</b><code>{side.ip}</code>
    <span className="label">Routes</span>
    <ul>{side.routes.map((r) => <li key={r.to + r.via}>{r.to} → {r.via}</li>)}</ul>
    {side.rules && port && <><span className="label">Lets in</span><ul>{side.rules.map((r, i) => <li key={i} className={r.from === "0.0.0.0/0" && r.port === 5432 ? "wide" : ""}>{r.from}, port {r.port}</li>)}</ul></>}
  </div>
);

export default function CloudNetworksPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const c = CASES[s.at], net = current(s), hops = path(net), ok = works(net), fix = c.fixes.find((f) => f.id === s.fix[c.id]);
  const opened = letIn(net) - letIn(c.net), done = solved(s), extra = extraOpen(s);
  return (
    <PgFrame title="Five timeouts" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="The report job times out on the database. You allow the whole world on the database's port. Does it work now?"
        options={[{ value: "works", label: "Yes, the door is open" }, { value: "still", label: "No, still a timeout" }]}
        value={guess} onChange={setGuess} revealed={s.wideTried} answer="still"
        explain="The packet was already let in. The answer has no way back, and a wider door does not change that."
      />
      <div className="dcn-cases" role="group" aria-label="Choose a case">
        {CASES.map((x, i) => <button key={x.id} aria-pressed={i === s.at} onClick={() => dispatch({ type: "case", value: i })}>{works(current(s, i)) ? "✓ " : `${i + 1}. `}{x.title}</button>)}
      </div>
      <div className="dcn-pair"><Table side={net.from} /><Table side={net.to} port={net.port} /></div>
      <ol className="dcn-path" aria-live="polite">
        {hops.map((h) => <li key={h.point} className={h.ok === null ? "idle" : h.ok ? "ok" : "bad"}><b>{POINT[h.point]}{h.ok === null ? "" : h.ok ? " ✓" : " ✗"}</b><span>{h.ok === null ? "not reached" : h.text}</span></li>)}
      </ol>
      <div className="pg-card">
        <span className="label">Your repair</span>
        <div className="dcn-fixes">{c.fixes.map((f) => <PgButton key={f.id} primary={fix?.id === f.id} onClick={() => dispatch({ type: "fix", id: f.id })}>{f.label}</PgButton>)}{fix && <button className="pg-btn ghost" onClick={() => dispatch({ type: "undo" })}>Take it back</button>}</div>
        <p className="pg-note" aria-live="polite">{!fix ? "Read the path, then choose." : fix.refused ? fix.refused : ok ? <>Connected. {c.lesson}{opened > 256 ? <> You let in <b>{n(opened)}</b> addresses. A smaller repair works too.</> : ""}</> : <>Still a timeout.{opened > 256 ? <> And <b>{n(opened)}</b> more addresses may now knock at the door.</> : " This was not the point that fails."}</>}</p>
      </div>
      <div className="pg-result" aria-live="polite">
        <span className="label">Your evening</span>
        <p>You solved <b>{done} of {CASES.length}</b> cases with <b>{s.tries}</b> {s.tries === 1 ? "change" : "changes"}. Your repairs that are active now let in <b>{n(extra)}</b> additional addresses.</p>
        <p className="pg-takeaway">{extra > 100000 ? "An opening to the world stays when the evening is over. Take it back, and look for the point that fails." : done === CASES.length ? "Five timeouts that looked the same, with five reasons, and none of them needed the whole world." : "A timeout says that no answer came. It does not say why. Way there, door, way back: the first ✗ is the reason."}</p>
      </div>
      <PgSources links={[{ title: "how a VPC works", href: "https://docs.aws.amazon.com/vpc/latest/userguide/how-it-works.html" }, { title: "the limits of joining two networks", href: "https://docs.aws.amazon.com/vpc/latest/peering/vpc-peering-basics.html" }]} />
      <style>{`
        .dcn-cases, .dcn-fixes { display: grid; gap: 5px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); }
        .dcn-cases button { text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 5px 9px; font-size: .84rem; }
        .dcn-cases button[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
        .dcn-fixes .pg-btn { text-align: left; }
        .dcn-pair { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); }
        .dcn-side { border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; display: grid; gap: 4px; align-content: start; font-size: .88rem; }
        .dcn-side code { justify-self: start; }
        .dcn-side ul { list-style: none; margin: 0; padding: 0; font-family: var(--f-code); font-size: .74rem; display: grid; gap: 2px; overflow-wrap: anywhere; }
        .dcn-side .wide { color: var(--pain); font-weight: 700; }
        .dcn-path { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); }
        .dcn-path li { border: 1px solid var(--line); border-top: 4px solid var(--line); background: var(--surface); padding: 6px 10px; display: grid; gap: 3px; align-content: start; font-size: .84rem; }
        .dcn-path .ok { border-top-color: var(--good); }
        .dcn-path .bad { border-top-color: var(--pain); background: var(--pain-bg); }
        .dcn-path .idle { opacity: .65; }
      `}</style>
    </PgFrame>
  );
}
