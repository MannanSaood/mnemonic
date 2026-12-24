"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { bitsOf, init, lookup, matches, parseAddr, PRESETS, step, tableOf, TTL, visits, type End, type RouterId, type Trip, type Via } from "./model";

const VIAS = [{ value: "core", label: "core" }, { value: "cloud", label: "cloud" }, { value: "internet", label: "internet" }, { value: "discard", label: "discard" }] as const;
const ENDS: Record<End, { ok: boolean; text: string }> = {
  new: { ok: true, text: "Delivered in the cloud, where the subnet lives now." },
  old: { ok: false, text: "Delivered in the old data centre." },
  outside: { ok: true, text: "Handed to the internet provider." },
  lost: { ok: false, text: "Handed to the internet provider, who has no route for a private address." },
  discarded: { ok: false, text: "Thrown away on purpose by a discard route." },
  noroute: { ok: false, text: "No route matches. The edge drops it and reports that the destination is unreachable." },
  ttl: { ok: false, text: `Thrown away when its TTL reached zero.` },
};
const SITES: { id: RouterId; note: string }[] = [
  { id: "edge", note: "the table you edit" },
  { id: "core", note: "old data centre" },
  { id: "cloud", note: "new site" },
];

export default function RoutingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const addr = parseAddr(st.dst);
  const winner = st.trip && addr !== null ? lookup(st.routes, addr) : null;

  return (
    <PgFrame title="One table, one packet" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="The payments subnet moved to the cloud, and somebody just added the last row of the edge router's table. All three rows match 10.20.7.9. Which one is used?"
        options={[{ value: "internet", label: "The first row" }, { value: "core", label: "The /8" }, { value: "cloud", label: "The /24, the last row" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.sent > 0}
        answer="cloud"
        explain="A router compares lengths. /24 says more about this address than /8 or /0, so it wins from any position."
      />

      <div className="pg-card">
        <div className="nfr-row">
          <label className="nfr-field"><span className="label">Packet for</span>
            <input value={st.dst} inputMode="decimal" spellCheck={false} maxLength={18} onChange={(e) => dispatch({ type: "dst", value: e.target.value })} />
          </label>
          <PgButton primary onClick={() => dispatch({ type: "send" })}>Send it to the edge</PgButton>
        </div>
        <div className="pg-actions" role="group" aria-label="Choose a destination">
          {PRESETS.map((p) => <PgButton key={p.addr} onClick={() => dispatch({ type: "dst", value: p.addr })}>{p.label} {p.addr.replace(/^10\.20/, "")}</PgButton>)}
        </div>

        <div className="pg-line"><span className="label">Table of the edge router</span><PgButton onClick={() => dispatch({ type: "reverse" })}>Reverse the order</PgButton></div>
        <ol className="nfr-table">
          {st.routes.map((r) => {
            const hit = st.trip !== null && addr !== null && matches(r, addr);
            const won = winner?.prefix === r.prefix;
            return (
              <li key={r.prefix} className={won ? "won" : hit ? "hit" : ""}>
                <code>{r.prefix}</code><b>→ {r.via}</b>
                <span>{!st.trip ? `${bitsOf(r)} bits` : won ? "longest match" : hit ? "matches" : "no match"}</span>
                <button className="nfr-x" aria-label={`Remove route ${r.prefix}`} onClick={() => dispatch({ type: "remove", prefix: r.prefix })}>×</button>
                <i aria-hidden="true"><u style={{ width: `${(bitsOf(r) / 32) * 100}%` }} /></i>
              </li>
            );
          })}
          {st.routes.length === 0 && <li className="empty">No routes</li>}
        </ol>
        <div className="nfr-row">
          <label className="nfr-field"><span className="label">New route</span>
            <input value={st.newPrefix} spellCheck={false} maxLength={18} onChange={(e) => dispatch({ type: "newPrefix", value: e.target.value })} />
          </label>
          <PgChoice<Exclude<Via, "local">> label="Next hop of the new route" value={st.newVia} options={[...VIAS]} onChange={(value) => dispatch({ type: "newVia", value })} />
          <PgButton onClick={() => dispatch({ type: "add" })}>Add</PgButton>
        </div>
        {st.problem && <p className="pg-note nfr-problem" role="alert">{st.problem}</p>}
      </div>

      <div className="pg-card">
        <div className="nfr-map">
          {SITES.map(({ id, note }) => {
            const n = st.trip ? visits(st.trip, id) : 0;
            const local = tableOf(st, id).filter((r) => r.via === "local");
            return (
              <div key={id} className={`nfr-site ${id}${n ? " seen" : ""}${n > 1 ? " loop" : ""}`}>
                <b>{id}</b><span>{note}</span>
                {id !== "edge" && <code>{local.map((r) => `${r.prefix} here`).join("") || "no subnet here"}<br />rest → edge</code>}
                <em>{n ? `saw it ${n === 1 ? "once" : `${n} times`}` : " "}</em>
              </div>
            );
          })}
        </div>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "attach", on: !st.attached })}>{st.attached ? "Detach 10.20.7.0/24 from the cloud" : "Attach 10.20.7.0/24 to the cloud"}</PgButton>
        </div>
        {st.trip
          ? <p className="nfr-path"><span className="label">Its way</span> <code>{pathText(st.trip)}</code></p>
          : <p className="pg-note">Send a packet to see which way it goes.</p>}
      </div>

      {st.trip && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What happened to {st.trip.dst}</span>
          <p>
            {st.trip.matched} of {st.routes.length} routes at the edge matched{winner ? `, and ${winner.prefix} was the longest.` : "."} {ENDS[st.trip.end].text}
            {st.trip.end === "ttl" && ` ${st.trip.hops.length} routers handled it, each with a valid route, and nobody delivered it.`}
          </p>
          {winner && st.trip.first && st.trip.first.prefix !== winner.prefix && <p>A table that stops at the first match would have used {st.trip.first.prefix} → {st.trip.first.via}.</p>}
          <p className="pg-takeaway">{takeaway(st.trip)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "the INET framework's routing table visualiser", href: "https://inet.omnetpp.org/docs/showcases/visualizer/canvas/routingtable/doc/index.html" },
      ]} />
    </PgFrame>
  );
}

function pathText(t: Trip): string {
  const names = t.hops.map((h) => h.router as string);
  const exit = { new: "subnet", old: "subnet", outside: "internet", lost: "internet", discarded: "dropped", noroute: "dropped", ttl: "dropped" }[t.end];
  return names.length > 6 ? `${names.slice(0, 4).join(" → ")} → … → ${names.at(-1)} → dropped (TTL ${TTL} to 0)` : [...names, exit].join(" → ");
}

function takeaway(t: Trip): string {
  if (t.end === "ttl") return "Each router was right by its own table. No router sees the whole path, so only the TTL ends a loop.";
  const bits = t.hops[0].route ? bitsOf(t.hops[0].route) : 0;
  if (t.end === "noroute") return "Without a default route, a router drops everything it does not know.";
  if (bits === 32) return "One /32 decides for one address and leaves its neighbours alone. That makes it useful, and easy to forget.";
  return "The longest matching prefix decides, wherever it stands in the table.";
}

const CSS = `
.nfr-row { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: end; }
.nfr-field { display: grid; gap: 4px; flex: 1 1 160px; max-width: 240px; }
.nfr-field input { font-family: var(--f-code); font-size: 1rem; padding: 6px 8px; border: 1px solid var(--line); background: var(--surface); color: inherit; width: 100%; min-width: 0; }
.nfr-table { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.nfr-table li { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto auto; gap: 2px 8px; align-items: center; border: 1px solid var(--line); background: var(--surface); padding: 4px 4px 6px 8px; font-size: .84rem; }
.nfr-table li.hit { border-style: dashed; border-color: var(--accent); }
.nfr-table li.won { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.nfr-table li.empty { color: var(--ink-2); padding: 8px; }
.nfr-table code { background: none; padding: 0; font-size: .8rem; }
.nfr-table b { font-family: var(--f-code); font-size: .78rem; }
.nfr-table span { font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); text-align: right; }
.nfr-table li > i { grid-column: 1 / -1; height: 3px; background: var(--line); margin-right: 4px; }
.nfr-table u { display: block; height: 100%; background: var(--ink-2); }
.nfr-table .won u { background: var(--accent); }
.nfr-x { border: 1px solid var(--line); background: none; color: inherit; width: 32px; height: 32px; font-size: 1rem; cursor: pointer; }
.nfr-problem { color: var(--pain); }
.nfr-map { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.nfr-site { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 1px; font-size: .8rem; min-width: 0; }
.nfr-site.edge { grid-column: 1 / -1; }
.nfr-site.seen { border-color: var(--good); }
.nfr-site.loop { border-color: var(--pain); background: var(--pain-bg); }
.nfr-site b { font-family: var(--f-code); text-transform: uppercase; }
.nfr-site span { color: var(--ink-2); }
.nfr-site code { background: none; padding: 0; font-size: .68rem; overflow-wrap: anywhere; }
.nfr-site em { font-family: var(--f-code); font-style: normal; font-size: .7rem; min-height: 1.4em; }
.nfr-path code { background: none; padding: 0; font-size: .8rem; overflow-wrap: anywhere; }
`;
