"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { COMMON, found, halfway, init, LARGE, LINK, PING_HEADERS, PLAIN_PING, SITES, SMALL, step, type Fix, type Site } from "./model";

const num = (n: number) => n.toLocaleString("en-US");
const FIX_NAME: Record<Fix, string> = { none: "Nothing changed", icmp: "ICMP let through", clamp: "MSS clamped", probe: "TCP probing on" };
const SHOWN = { reply: "answered", silence: "no answer", told: "too big" } as const;

export default function MtuPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const known = found(st), last = st.pings.at(-1), t = st.transfer;
  const pct = (v: number) => `${(Math.min(v, LINK) / LINK) * 100}%`;
  const next = halfway(st);

  return (
    <PgFrame title="Find the narrow link" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Ping is answered and the connection opens. Now the client asks for a report of 48 KB. How much of it arrives?"
        options={[{ value: "slow", label: "All of it, slowly" }, { value: "part", label: "The first part" }, { value: "nothing", label: "Nothing" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="nothing"
        explain="The report leaves in full packets of 1,500 bytes, and one link on the way carries less. All of them are dropped, the first one included. Ping and the handshake use small packets, so they never met the limit."
      />

      <div className="pg-card">
        <span className="label">The API sends to</span>
        <PgChoice<Site> label="Site" value={st.site} options={[{ value: "office", label: "Office" }, { value: "depot", label: "Depot" }, { value: "shop", label: "Shop" }]} onChange={(value) => dispatch({ type: "site", value })} />
        <div className="nmf-path" aria-hidden="true">
          <div><b>API</b><span>1,500</span></div>
          <div className="narrow"><b>gateway</b><span>{known ? num(st.low) : "limit ?"}</span></div>
          <div><b>{st.site}</b><span>1,500</span></div>
        </div>
        <p className="pg-note">{st.fix === "icmp" ? "The gateway's \"too big\" message reaches the API." : "A firewall drops the gateway's \"too big\" message before it reaches the API."}</p>
      </div>

      <div className="pg-card">
        <span className="label">1 · Measure with ping, no splitting allowed</span>
        <div className="nmf-size">
          <label htmlFor="nmf-size">Packet size</label>
          <input id="nmf-size" type="range" min={PLAIN_PING} max={LINK} value={st.size} onChange={(e) => dispatch({ type: "size", value: Number(e.target.value) })} />
          <output htmlFor="nmf-size">{num(st.size)} B</output>
        </div>
        <div className="pg-actions" role="group" aria-label="Ping">
          <PgButton primary onClick={() => dispatch({ type: "ping", size: st.size })}>Ping {num(st.size)}</PgButton>
          <PgButton onClick={() => dispatch({ type: "ping", size: PLAIN_PING })}>Plain ping ({PLAIN_PING})</PgButton>
          <PgButton onClick={() => dispatch({ type: "ping", size: next })} disabled={known}>{known ? "Limit found" : `Halfway: ${num(next)}`}</PgButton>
        </div>
        <div className="pg-actions" role="group" aria-label="Common sizes">
          {COMMON.map((c) => <PgButton key={c} onClick={() => dispatch({ type: "ping", size: c })}>{num(c)}</PgButton>)}
          <span className="pg-note nmf-hint">common limits</span>
        </div>
        <div className="nmf-bar" role="img" aria-label={`Sizes up to ${st.low} pass, sizes from ${st.high} do not`}>
          <i className="ok" style={{ width: pct(st.low) }} />
          {st.high <= LINK && <i className="no" style={{ left: pct(st.high - 1), right: 0 }} />}
          {st.pings.map((p, i) => <u key={i} className={p.result === "reply" ? "ok" : "no"} style={{ left: pct(p.size) }} />)}
        </div>
        <p className="nmf-out" aria-live="polite">
          {last
            ? <><code>ping -M do -s {last.size - PING_HEADERS}</code> <b>{SHOWN[last.result]}</b>{last.result === "told" ? `, the limit is ${num(st.low)}. One ping was enough.` : last.result === "silence" ? ". No error either, which is what makes this fault hard to see." : ` at ${num(last.size)} bytes.`}</>
            : "Nothing sent yet. Start with a plain ping."}
        </p>
      </div>

      <div className="pg-card">
        <span className="label">2 · Send the report</span>
        <PgChoice<Fix> label="Fix" value={st.fix} options={(Object.keys(FIX_NAME) as Fix[]).map((value) => ({ value, label: FIX_NAME[value] }))} onChange={(value) => dispatch({ type: "fix", value })} />
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "report", bytes: LARGE })}>Ask for the 48 KB report</PgButton>
          <PgButton onClick={() => dispatch({ type: "report", bytes: SMALL })}>Ask for a 900 B status</PgButton>
        </div>
        {t && (
          <div className={"pg-entry" + (t.got ? "" : " fail")} aria-live="polite">
            <p><b>{t.got ? `Arrived after ${t.ms < 1000 ? `${t.ms} ms` : `${(t.ms / 1000).toFixed(1)} s`}.` : "0 bytes after 30 s. The client gives up."}</b> {t.note}</p>
          </div>
        )}
      </div>

      {(st.pings.length > 0 || t) && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What you found out</span>
          <p>
            {st.pings.length === 0 ? "You have not measured the path yet." : known
              ? `The path to the ${st.site} carries ${num(SITES[st.site])} bytes. You needed ${st.pings.length} ping${st.pings.length === 1 ? "" : "s"} to know it.`
              : st.high > LINK ? `${st.pings.length} ping${st.pings.length === 1 ? "" : "s"}, all answered. The largest had ${num(st.low)} bytes, and nothing bigger was tried.`
                : `The limit lies between ${num(st.low)} and ${num(st.high - 1)} bytes after ${st.pings.length} pings.`}
            {st.worked.length > 0 && ` The report arrived with: ${st.worked.map((f) => FIX_NAME[f].toLowerCase()).join(", ")}.`}
          </p>
          <p className="pg-takeaway">
            {st.worked.length
              ? "The report never changed. The packets got small enough for the narrowest link, and that is what each of these fixes does."
              : st.high <= LINK
                ? "Small packets pass and big ones vanish. That points at the size, and away from the server, the port and the name."
                : "A ping proves only the size it was sent with. Test with packets as big as the ones that fail."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Marek Majkowski, Path MTU discovery in practice", href: "https://blog.cloudflare.com/path-mtu-discovery-in-practice/" },
        { title: "RFC 2923, TCP problems with path MTU discovery", href: "https://www.rfc-editor.org/rfc/rfc2923" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.nmf-path { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, 1fr); align-items: center; }
.nmf-path div { border: 1px solid var(--line); background: var(--surface); padding: 12px 6px; display: grid; justify-items: center; font-size: .84rem; }
.nmf-path .narrow { padding: 4px 6px; border-color: var(--accent); border-left: 0; border-right: 0; }
.nmf-path span { font-family: var(--f-code); font-size: .7rem; color: var(--ink-2); }
.nmf-size { display: grid; grid-template-columns: auto minmax(0, 1fr) 5em; gap: 8px; align-items: center; font-size: .9rem; }
.nmf-size input { width: 100%; accent-color: var(--accent); }
.nmf-size output { font-family: var(--f-code); font-size: .8rem; text-align: right; }
.nmf-hint { align-self: center; }
.nmf-bar { position: relative; height: 18px; border: 1px solid var(--line); background: var(--surface); }
.nmf-bar i { position: absolute; top: 0; bottom: 0; }
.nmf-bar i.ok { left: 0; background: var(--good-bg); }
.nmf-bar i.no { background: var(--pain-bg); }
.nmf-bar u { position: absolute; top: 2px; bottom: 2px; width: 2px; margin-left: -1px; }
.nmf-bar u.ok { background: var(--good); }
.nmf-bar u.no { background: var(--pain); }
.nmf-out { margin: 0; font-size: .95rem; }
`;
