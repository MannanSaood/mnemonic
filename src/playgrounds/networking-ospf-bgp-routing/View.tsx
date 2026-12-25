"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ALL, LINKS, NODES, init, outcome, step, type As, type Claim, type Rules } from "./model";

const FROM = { own: "its own", customer: "a customer", peer: "a peer", provider: "its provider" } as const;

export default function RoutingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const c = st.config;
  const o = outcome(c);
  const on = (a: As, b: As) => o.path.some((p, i) => i > 0 && ((p === a && o.path[i - 1] === b) || (p === b && o.path[i - 1] === a)));
  const cut = (a: As, b: As) => !c.peering && a === "alpha" && b === "beta";
  const others = ALL.filter((a) => a !== "pay" && a !== "lab");
  const good = others.filter((a) => o.reach[a] === "pay").length;
  const stolen = others.filter((a) => o.reach[a] === "lab").length;
  const viaOffice = o.end === "pay" && o.path.includes("office");

  return (
    <PgFrame title="Who carries your packet?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The link between the carriers alpha and beta breaks. There is still a working line from north through the office network to south. Can the shop reach pay?"
        options={[{ value: "short", label: "Yes, through the office" }, { value: "long", label: "Yes, on another long way" }, { value: "none", label: "No" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="none"
        explain="The office is a customer of both and pays them. It has no reason to carry their traffic, so it never tells north that it can reach pay. The line is there, and nobody offers it."
      />

      <div className="pg-card">
        <svg className="obr-map" viewBox="0 0 600 262" role="img" aria-label={`The packet goes ${o.path.join(", ")} and ${o.end === "lost" ? "has no route from there" : `ends at ${o.end}`}`}>
          {LINKS.map(([a, b, k]) => (
            <line key={a + b} x1={NODES[a].x} y1={NODES[a].y} x2={NODES[b].x} y2={NODES[b].y}
              className={["obr-link", k, on(a, b) ? (o.end === "lab" ? "bad" : "on") : "", cut(a, b) ? "cut" : ""].join(" ")} />
          ))}
          {!c.peering && <text x="315" y="28" textAnchor="middle" className="obr-cut">broken</text>}
          {ALL.map((a) => (
            <g key={a} className={"obr-node" + (o.path.includes(a) ? " on" : "") + (a === "lab" && c.claim !== "none" ? " bad" : "")}>
              <rect x={NODES[a].x - 42} y={NODES[a].y - 17} width="84" height="34" />
              <text x={NODES[a].x} y={NODES[a].y + 5} textAnchor="middle">{NODES[a].name}</text>
            </g>
          ))}
        </svg>
        <p className="pg-note">Upper networks sell transit to the ones below them. alpha and beta are equals and exchange the traffic of their customers.</p>
        <p className="obr-path" aria-live="polite"><b>shop → pay:</b> <code>{o.path.join(" → ")}</code> <span className={o.end === "pay" ? "ok" : "bad"}>{o.end === "lost" ? "no route" : o.end === "lab" ? "wrong network" : "arrived"}</span></p>
      </div>

      <div className="pg-card">
        <div className="obr-sets">
          <div><span className="label">How networks choose</span>
            <PgChoice<Rules> label="How networks choose" value={c.rules} options={[{ value: "policy", label: "Each by its policy (BGP)" }, { value: "map", label: "Shortest on one map (OSPF)" }]} onChange={(value) => dispatch({ type: "rules", value })} /></div>
          <div><span className="label">lab announces pay&apos;s addresses</span>
            <PgChoice<Claim> label="What the lab announces" value={c.claim} options={[{ value: "none", label: "No" }, { value: "same", label: "The same /22" }, { value: "specific", label: "A /24 inside it" }]} onChange={(value) => dispatch({ type: "claim", value })} /></div>
        </div>
        <div className="pg-actions">
          <PgButton primary={c.peering} onClick={() => dispatch({ type: "peering" })}>{c.peering ? "Break alpha – beta" : "Repair alpha – beta"}</PgButton>
          <PgButton onClick={() => dispatch({ type: "leak" })} disabled={c.rules === "map"}>{c.leak ? "Restore the office filter" : "Office forgets its filter"}</PgButton>
          <PgButton onClick={() => dispatch({ type: "checked" })}>{c.checked ? "Stop checking origins" : "All check origins (RPKI)"}</PgButton>
        </div>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">What you see now</span>
        <p>
          {o.why ? <>north is the shop&apos;s only way out. The packet crosses {o.path.length - 1} links on a route for the {o.why.prefix}. </> : "The shop has no route at all, and its packet goes nowhere. "}
          Of {others.length} networks, {good} reach pay{stolen ? `, and ${stolen} send their packets to the lab` : ""}{others.length - good - stolen ? `, and ${others.length - good - stolen} have no route` : ""}.
        </p>
        <p className="pg-takeaway">
          {o.end === "lab"
            ? c.claim === "specific"
              ? "The /24 is more specific than pay's /22, so it wins in every router that hears it. Nobody asked whether the lab may announce it."
              : `The same prefix from two places splits the world. alpha hears it from ${FROM.customer} and prefers that to a peer, so its side goes to the lab.`
            : c.claim !== "none" && c.checked
              ? "The lab still announces the addresses. Its number is not the one that pay has signed for them, so the others drop the route."
              : o.end === "lost"
                ? "A path between networks is a line plus somebody's consent. The line through the office is up, and there is no consent."
                : c.rules === "map"
                  ? viaOffice ? "On one shared map the shortest line wins, and a small office now carries the traffic of two carriers. Inside one company that is right. Between companies nobody would agree to it." : "One map, one shortest path."
                  : viaOffice
                    ? "The office passes on what it heard from its providers. north prefers a customer's route, so it takes the short way and floods a small line. This is a route leak."
                    : "The way over the carriers has five links, and the one through the office has four. Between networks the shorter one is not even on offer."}
        </p>
      </div>

      <PgSources links={[
        { title: "RIPE NCC, BGPlay", href: "https://labs.ripe.net/author/massimo_candela/real-time-bgp-visualisation-with-bgplay" },
        { title: "Ivan Pepelnjak, Valley-Free Routing", href: "https://blog.ipspace.net/2018/09/valley-free-routing/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.obr-map { display: block; width: 100%; height: auto; }
.obr-link { stroke: var(--line); stroke-width: 2; }
.obr-link.peer { stroke-dasharray: 7 4; }
.obr-link.on { stroke: var(--accent); stroke-width: 5; stroke-dasharray: none; }
.obr-link.bad { stroke: var(--pain); stroke-width: 5; stroke-dasharray: none; }
.obr-link.cut { stroke: var(--pain); stroke-width: 1.5; stroke-dasharray: 2 7; }
.obr-cut { fill: var(--pain); font-family: var(--f-code); font-size: 13px; }
.obr-node rect { fill: var(--surface); stroke: var(--line); stroke-width: 1.5; }
.obr-node text { fill: var(--ink); font-family: var(--f-code); font-size: 16px; }
.obr-node.on rect { stroke: var(--accent); stroke-width: 2.5; }
.obr-node.bad rect { stroke: var(--pain); stroke-width: 2.5; fill: var(--pain-bg); }
.obr-path { margin: 0; font-size: .95rem; overflow-wrap: anywhere; }
.obr-path code { background: none; padding: 0; font-size: .8rem; }
.obr-path .ok { color: var(--good); font-weight: 600; }
.obr-path .bad { color: var(--pain); font-weight: 600; }
.obr-sets { display: grid; gap: 10px; }
.obr-sets > div { display: grid; gap: 5px; justify-items: start; min-width: 0; }
`;
