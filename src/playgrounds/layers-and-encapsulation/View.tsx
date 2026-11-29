"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BODIES, CATS, CAT_NAME, CLIENT_TIMEOUT_MS, ETH_FCS, ETH_HEADER, IP_HEADER, TCP_HEADER, TCP_TIMESTAMPS, TUNNEL_MTU, UDP_HEADER,
  clampedMss, goals, init, step,
  type Body, type Cat, type Ip, type Level, type Packet, type PathKind, type Run, type Scheme, type Transport,
} from "./model";

const fmt = (n: number) => n.toLocaleString("en-US");
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const plural = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;

const LEVELS = ["Application", "TLS", "Transport", "Network", "Link"] as const;

/* ---------------- one row per layer, revealed as the message is wrapped ---------------- */

function layerRows(r: Run): { key: string; name: string; what: string; adds: string; skipped?: boolean }[] {
  const c = r.cfg;
  const udp = c.transport === "udp";
  const units = r.frames;
  const unit = udp ? (r.packets[0].fragment ? "fragment" : "datagram") : "segment";
  return [
    {
      key: "app", name: "Application",
      what: udp ? `${fmt(c.body)} B of JSON, one datagram's worth` : `HTTP request: ${fmt(r.httpHeadBytes)} B head + ${fmt(c.body)} B JSON`,
      adds: udp ? "no head" : `+${fmt(r.httpHeadBytes)} B`,
    },
    {
      key: "tls", name: "TLS",
      what: udp || c.scheme === "http" ? "not used" : `${plural(r.tlsRecords, "record")} of at most 16 KiB`,
      adds: udp || c.scheme === "http" ? "+0 B" : `+${r.tlsRecords * 22} B (5 header, 1 type, 16 tag)`,
      skipped: udp || c.scheme === "http",
    },
    {
      key: "l4", name: udp ? "Transport · UDP" : "Transport · TCP",
      what: udp ? `one ${fmt(r.streamBytes)} B datagram` : `${plural(units, "segment")} of ≤ ${fmt(r.payloadPerPacket)} B (MSS ${fmt(r.mss!)} − 12 B timestamps)`,
      adds: udp ? `+${UDP_HEADER} B once` : `+${TCP_HEADER + TCP_TIMESTAMPS} B each`,
    },
    {
      key: "l3", name: c.ip === "v4" ? "Network · IPv4" : "Network · IPv6",
      what: udp && r.packets[0].fragment
        ? `${plural(units, "fragment")}: the datagram is cut at ${fmt(r.payloadPerPacket)} B${c.ip === "v6" ? " plus an 8 B fragment header" : ""}`
        : `${plural(units, "packet")}, one per ${unit}${c.ip === "v4" && !udp ? ", DF set" : ""}`,
      adds: `+${IP_HEADER[c.ip]}${udp && c.ip === "v6" && r.packets[0].fragment ? " + 8" : ""} B each`,
    },
    {
      key: "l2", name: "Link · Ethernet",
      what: `${plural(units, "frame")}, each ≤ ${fmt(r.linkMtu + ETH_HEADER + ETH_FCS)} B`,
      adds: `+${ETH_HEADER + ETH_FCS} B each`,
    },
  ];
}

function Layers({ r, level, reduced }: { r: Run; level: Level; reduced: boolean }) {
  const rows = layerRows(r);
  return (
    <ol className="le-layers" aria-label="Layers wrapped so far">
      {rows.map((row, i) => (
        <li key={row.key} className={"le-layer " + row.key + (i > level ? " pending" : "") + (row.skipped ? " skipped" : "") + (i === level && !reduced ? " fresh" : "")}>
          <span className="le-lname">{row.name}</span>
          <span className="le-lwhat">{i > level ? "not wrapped yet" : row.what}</span>
          <span className="le-ladds">{i > level ? "" : row.adds}</span>
        </li>
      ))}
    </ol>
  );
}

/* ---------------- the frames themselves, bytes coloured by layer ---------------- */

const visibleAt = (level: Level): Cat[] => (["body", "http", "tls", "l4", "l3", "l2"] as Cat[]).slice(0, [2, 3, 4, 5, 6][level]);

function Bar({ bytes, size, scale, level }: { bytes: Record<Cat, number>; size: number; scale: number; level: Level }) {
  const show = visibleAt(level);
  return (
    <span className="le-bar" style={{ width: `${Math.max(2, (size / scale) * 100)}%` }}>
      {CATS.filter((k) => show.includes(k) && bytes[k] > 0).map((k) => (
        <i key={k} className={"le-c " + k} style={{ flexGrow: bytes[k] }} title={`${CAT_NAME[k]}: ${bytes[k]} B`} />
      ))}
    </span>
  );
}

const FATE: Record<Packet["fate"], string> = { delivered: "arrived", dropped: "dropped", held: "arrived, held", resent: "resent, arrived" };

function Frames({ r, level }: { r: Run; level: Level }) {
  const shown = (p: Packet) => {
    const s = visibleAt(level);
    return CATS.filter((k) => s.includes(k)).reduce((a, k) => a + p.bytes[k], 0);
  };
  if (level < 2) {
    const body = r.byCat.body, http = r.byCat.http, tls = level === 1 ? r.byCat.tls : 0;
    const len = body + http + tls;
    return (
      <div className="le-frames">
        <div className="le-row">
          <span className="le-tag">{level === 0 ? "message" : "TLS stream"}</span>
          <Bar bytes={{ body, http, tls, l4: 0, l3: 0, l2: 0 }} size={1} scale={1} level={level} />
          <span className="le-size">{fmt(len)} B</span>
        </div>
        <p className="muted le-hint">One piece so far. The transport layer is the one that cuts it up.</p>
      </div>
    );
  }
  const scale = r.linkMtu + ETH_HEADER + ETH_FCS;
  const tunnel = r.cfg.path === "tunnel";
  const unit = level === 2 ? (r.cfg.transport === "udp" ? "dgram" : "seg") : level === 3 ? "pkt" : "frame";
  const rows = r.cfg.transport === "udp" && level === 2 ? r.packets.slice(0, 1) : r.packets;
  return (
    <div className="le-frames">
      {tunnel && level >= 3 && (
        <div className="le-mtu" style={{ left: `calc(var(--le-tag) + 6px + (100% - var(--le-tag) - var(--le-size) - 12px) * ${(TUNNEL_MTU + (level === 4 ? ETH_HEADER + ETH_FCS : 0)) / scale})` }} aria-hidden="true">
          <span>tunnel {TUNNEL_MTU}</span>
        </div>
      )}
      {rows.map((p) => {
        const size = r.cfg.transport === "udp" && level === 2 ? r.streamBytes : shown(p);
        const bytes = r.cfg.transport === "udp" && level === 2 ? { ...r.byCat, l3: 0, l2: 0 } : p.bytes;
        return (
          <div key={p.n} className={"le-row " + p.fate}>
            <span className="le-tag">{unit} {p.n}{p.fragment && level >= 3 ? `/${p.fragment.of}` : ""}</span>
            <Bar bytes={bytes} size={size} scale={scale} level={level} />
            <span className="le-size">{fmt(size)} B{level >= 3 && p.fate !== "delivered" ? ` · ${FATE[p.fate]}` : ""}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- the path: only drawn for the tunnel ---------------- */

function PathView({ r }: { r: Run }) {
  if (r.cfg.path !== "tunnel") {
    return <p className="muted">Path: sender → {r.linkMtu === 9000 ? "jumbo-frame" : "ordinary"} Ethernet ({fmt(r.linkMtu)} MTU) all the way → partner.</p>;
  }
  const icmpName = r.cfg.ip === "v4" ? "ICMP Fragmentation Needed, next-hop MTU 1400" : "ICMPv6 Packet Too Big, MTU 1400";
  return (
    <div className="le-path" aria-label="Path through the tunnel">
      <div className="le-hop">sender<small>link MTU 1500</small></div>
      <div className={"le-hop" + (r.cfg.icmpBlocked ? " bad" : "")}>firewall<small>{r.cfg.icmpBlocked ? "drops inbound ICMP" : "lets ICMP in"}</small></div>
      <div className={"le-hop" + (r.tooBig > 0 ? " bad" : " ok")}>tunnel router<small>MTU {TUNNEL_MTU}{r.cfg.clamp ? ` · clamps MSS to ${clampedMss(r.cfg.ip)}` : ""}</small></div>
      <div className="le-hop">partner<small>link MTU 1500</small></div>
      <p className="le-icmp">
        {r.tooBig === 0
          ? "No packet was bigger than the tunnel, so no ICMP was needed."
          : r.icmp === "blocked"
            ? <>The router dropped {plural(r.tooBig, "packet")} and sent back <b>{icmpName}</b>. Your firewall dropped that reply. The sender never learned why.</>
            : <>The router dropped {plural(r.tooBig, "packet")} and sent back <b>{icmpName}</b>. The sender lowered its path MTU and resent the bytes in smaller segments.</>}
      </p>
    </div>
  );
}

/* ---------------- the reader's own result ---------------- */

function Result({ runs }: { runs: Run[] }) {
  const r = runs[runs.length - 1];
  const c = r.cfg;
  const udp = c.transport === "udp";
  const parts: string[] = [];
  parts.push(
    `Your ${fmt(c.body)} B JSON body became ${udp ? `a ${fmt(r.streamBytes)} B UDP datagram` : `${fmt(r.appBytes)} B of HTTP${c.scheme === "https" ? `, ${fmt(r.streamBytes)} B of TLS` : ""}`}, ` +
    `${plural(r.frames, udp ? (r.packets[0].fragment ? "IP fragment" : "IP packet") : "TCP segment")} and ${plural(r.frames, "Ethernet frame")} totalling ${fmt(r.frameBytes)} B: ` +
    `${pct(r.bodyShare)} of the frame bytes are your JSON, the rest is headers.`,
  );
  if (r.outcome === "hung") {
    const small = runs.find((x) => x.cfg.path === "tunnel" && x.cfg.icmpBlocked && !x.cfg.clamp && x.outcome === "delivered");
    parts.push(
      `Through the ${TUNNEL_MTU}-byte tunnel with ICMP blocked, ${plural(r.tooBig, "full-size packet")} vanished; the first was sent ${r.sendsOfFirstDropped} times before the ${CLIENT_TIMEOUT_MS / 1000} s timeout.` +
      (small ? ` Your ${fmt(small.cfg.body)} B webhook on the same path arrived, because its one packet was ${fmt(small.packets[0].ipSize)} B.` : " Try a 900 B body on the same path."),
    );
  } else if (r.outcome === "late") {
    parts.push(`The tunnel dropped ${plural(r.tooBig, "packet")}, ICMP told the sender the MTU was ${TUNNEL_MTU}, and it resent them smaller: ${r.sent} frames sent in all and about one extra round trip.`);
  } else if (c.path === "tunnel" && c.clamp) {
    parts.push(`With the MSS clamped to ${r.mss} in the handshake, the largest packet was ${fmt(Math.max(...r.packets.map((p) => p.ipSize)))} B and fit the tunnel first time, with ICMP still blocked.`);
  }
  const prev = [...runs].reverse().find((x) => x !== r && x.cfg.body === c.body && x.outcome !== "hung" && (x.cfg.path !== c.path || x.cfg.ip !== c.ip || x.cfg.transport !== c.transport));
  if (prev && r.outcome !== "hung")
    parts.push(`Run ${prev.n} sent the same body as ${plural(prev.frames, "frame")} (${pct(prev.bodyShare)} JSON).`);
  return <p className="pg-takeaway">{parts.join(" ")}</p>;
}

/* ---------------- the playground ---------------- */

type G1 = "1" | "8" | "9" | "12";
type G2 = "frag" | "late" | "hang" | "error";

const PATHS: { value: PathKind; label: string; note: string }[] = [
  { value: "lan", label: "Ethernet 1500", note: "Both ends and every hop: 1500-byte MTU" },
  { value: "jumbo", label: "Jumbo 9000", note: "Both ends on a 9000-byte jumbo-frame network" },
  { value: "tunnel", label: "1500 + tunnel 1400", note: "An IPsec tunnel in the middle carries at most 1400-byte packets" },
];

export default function LayersAndEncapsulation() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [g1, setG1] = useState<G1 | null>(null);
  const [g2, setG2] = useState<G2 | null>(null);
  const r = st.runs[st.runs.length - 1];
  const c = st.cfg;
  const g = goals(st.runs);
  const p1 = st.runs.find((x) => x.cfg.body === 12000 && x.cfg.scheme === "https" && x.cfg.transport === "tcp" && x.cfg.ip === "v4" && x.cfg.path === "lan");
  const hung = st.runs.find((x) => x.outcome === "hung");
  const reset = () => { setG1(null); setG2(null); dispatch({ type: "reset" }); };
  const stale = r && JSON.stringify(r.cfg) !== JSON.stringify(c);

  return (
    <PgFrame title="One webhook, wrapped into frames" onReset={reset}>
      <PgPredict<G1>
        question="A payout webhook: 12,000 B of JSON, HTTPS, IPv4, ordinary 1500-byte Ethernet. How many Ethernet frames carry the request?"
        options={[{ value: "1", label: "1" }, { value: "8", label: "8" }, { value: "9", label: "9" }, { value: "12", label: "12" }]}
        value={g1} onChange={setG1} revealed={!!p1} answer="9"
        explain={<>TCP cuts the {fmt(p1?.streamBytes ?? 12320)} B TLS stream into segments of {p1?.payloadPerPacket ?? 1448} B: the MSS of 1460 (1500 − 20 IP − 20 TCP) minus 12 B of timestamps on every segment. That makes 9, and each one gets its own TCP, IP and Ethernet header.</>}
      />
      {p1 && (
        <PgPredict<G2>
          question="Now pick the path through the 1400-byte tunnel. Your firewall drops inbound ICMP. A 900 B webhook arrives fine. What happens to a 3,000 B one?"
          options={[{ value: "frag", label: "Routers fragment it; it arrives" }, { value: "late", label: "One extra round trip, then it arrives" }, { value: "hang", label: "It hangs until the client times out" }, { value: "error", label: "The client gets an error at once" }]}
          value={g2} onChange={setG2} revealed={!!hung} answer="hang"
          explain={<>TCP sets Don&apos;t Fragment, so the tunnel router drops the 1500 B packets and replies with ICMP. Your firewall eats the reply, so the sender resends the same size, {hung?.sendsOfFirstDropped ?? 8} times, until the {CLIENT_TIMEOUT_MS / 1000} s timeout. The handshake and the 900 B request were small enough to pass. Allow ICMP, or clamp the MSS, and send again.</>}
        />
      )}

      <div className="le-controls">
        <div><span className="label">JSON body</span>
          <PgChoice<`${Body}`> label="JSON body size" value={`${c.body}` as `${Body}`} options={BODIES.map((b) => ({ value: `${b}` as `${Body}`, label: `${fmt(b)} B` }))} onChange={(v) => dispatch({ type: "body", body: Number(v) as Body })} />
        </div>
        <div><span className="label">Security</span>
          <PgChoice<Scheme> label="HTTPS or plain HTTP" value={c.scheme} options={[{ value: "https", label: "HTTPS" }, { value: "http", label: "HTTP" }]} disabledOptions={c.transport === "udp" ? ["https", "http"] : []} onChange={(v) => dispatch({ type: "scheme", scheme: v })} />
        </div>
        <div><span className="label">Transport</span>
          <PgChoice<Transport> label="Transport protocol" value={c.transport} options={[{ value: "tcp", label: "TCP" }, { value: "udp", label: "UDP", note: "The JSON as one datagram, as a log or metrics shipper sends it" }]} onChange={(v) => dispatch({ type: "transport", transport: v })} />
        </div>
        <div><span className="label">IP</span>
          <PgChoice<Ip> label="IP version" value={c.ip} options={[{ value: "v4", label: "IPv4" }, { value: "v6", label: "IPv6" }]} onChange={(v) => dispatch({ type: "ip", ip: v })} />
        </div>
        <div><span className="label">Path</span>
          <PgChoice<PathKind> label="Network path" value={c.path} options={PATHS} onChange={(v) => dispatch({ type: "path", path: v })} />
        </div>
      </div>
      {c.transport === "udp" && <p className="muted">UDP carries the JSON body alone, with no HTTP or TLS. The tunnel path is TCP-only here.</p>}
      {c.path === "tunnel" && (
        <div className="pg-actions" role="group" aria-label="Break and fix the tunnel">
          <button className="pg-btn le-toggle" aria-pressed={c.icmpBlocked} onClick={() => dispatch({ type: "icmp" })}>{c.icmpBlocked ? "✓ Firewall drops ICMP" : "Firewall lets ICMP in"}</button>
          <button className="pg-btn le-toggle fix" aria-pressed={c.clamp} onClick={() => dispatch({ type: "clamp" })}>{c.clamp ? `✓ Clamp MSS to ${clampedMss(c.ip)}` : "Clamp MSS at the tunnel"}</button>
        </div>
      )}
      <div className="pg-actions">
        <PgButton primary onClick={() => dispatch({ type: "send" })}>Send webhook ▶</PgButton>
        {r && <PgButton onClick={() => dispatch({ type: "unwrap" })} disabled={st.level === 0}>◀ Unwrap</PgButton>}
        {r && <PgButton onClick={() => dispatch({ type: "wrap" })} disabled={st.level === 4}>Wrap next layer ▶</PgButton>}
        {stale && <span className="muted">Settings changed: send again to see them.</span>}
      </div>

      {r ? (
        <div className="le-grid">
          <div className="le-panel">
            <span className="label">Run {r.n} · wrapped down to: {LEVELS[st.level]}</span>
            <Layers r={r} level={st.level} reduced={reduced} />
          </div>
          <div className="le-panel">
            <span className="label">{st.level < 2 ? "The message" : st.level === 4 ? "Frames on the sender's link" : st.level === 3 ? "IP packets" : r.cfg.transport === "udp" ? "The datagram" : "TCP segments"}</span>
            <Frames r={r} level={st.level} />
            <ul className="le-legend" aria-label="Colour key">
              {visibleAt(st.level).map((k) => <li key={k}><i className={"le-c " + k} />{CAT_NAME[k]} · {fmt(r.byCat[k])} B</li>)}
            </ul>
          </div>
        </div>
      ) : <p className="pg-empty">Answer the question, then send the webhook.</p>}

      {r && <PathView r={r} />}

      {r && (
        <dl className="pg-stats">
          <div><dt>Frames</dt><dd>{r.frames}{r.sent > r.frames ? ` (${r.sent} sent)` : ""}</dd></div>
          <div><dt>Frame bytes</dt><dd>{fmt(r.frameBytes)} B</dd></div>
          <div><dt>JSON share</dt><dd>{pct(r.bodyShare)}</dd></div>
          <div className={r.outcome === "hung" ? "bad" : ""}><dt>Outcome</dt><dd>{r.outcome === "delivered" ? "arrived" : r.outcome === "late" ? "arrived, +1 RTT" : `hung ${CLIENT_TIMEOUT_MS / 1000} s`}</dd></div>
        </dl>
      )}
      {r && <p className="muted le-wire">On the copper or fibre each frame also costs 20 B of preamble and gap: {fmt(r.wireBytes)} B, so {pct(r.cfg.body / r.wireBytes)} of the line time carries JSON.</p>}

      {r && (
        <div className="pg-result">
          <span className="label">What your runs show</span>
          <Result runs={st.runs} />
        </div>
      )}

      {st.runs.length > 1 && (
        <div className="le-table" role="region" aria-label="Your runs" tabIndex={0}>
          <table>
            <thead><tr><th>Run</th><th>Body</th><th>Stack</th><th>Path</th><th>Frames</th><th>JSON</th><th>Result</th></tr></thead>
            <tbody>
              {st.runs.slice(-6).map((x) => (
                <tr key={x.n} className={x.outcome}>
                  <td>{x.n}</td><td>{fmt(x.cfg.body)}</td>
                  <td>{x.cfg.transport === "udp" ? "UDP" : x.cfg.scheme === "https" ? "HTTPS" : "HTTP"}/{x.cfg.ip === "v4" ? "IPv4" : "IPv6"}</td>
                  <td>{x.cfg.path === "tunnel" ? `tunnel${x.cfg.clamp ? " +clamp" : ""}${x.cfg.icmpBlocked ? "" : " +ICMP"}` : fmt(x.linkMtu)}</td>
                  <td>{x.frames}</td><td>{pct(x.bodyShare)}</td>
                  <td>{x.outcome === "hung" ? "hung" : x.outcome === "late" ? "+1 RTT" : "ok"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="le-goals">
          <li className={g.split ? "done" : ""}>{g.split ? "✓" : "○"} Send one request that leaves as more than 5 frames.</li>
          <li className={g.efficient ? "done" : ""}>{g.efficient ? "✓" : "○"} Get your JSON above 95% of the frame bytes.</li>
          <li className={g.hole ? "done" : ""}>{g.hole ? "✓" : "○"} Find the black hole: one webhook hangs on the tunnel while a smaller one arrives.</li>
          <li className={g.fixed ? "done" : ""}>{g.fixed ? "✓" : "○"} Get a multi-frame webhook through the tunnel with ICMP still blocked.</li>
        </ul>
      </div>

      <PgSources links={[
        { title: "Daniil Baturin's visual packet size calculator", href: "https://baturin.org/tools/encapcalc/" },
        { title: "Cloudflare's MTU and MSS reference", href: "https://developers.cloudflare.com/magic-transit/reference/mtu-mss/" },
      ]} />

      <style>{`
        .le-controls { display: flex; flex-wrap: wrap; gap: 12px 20px; }
        .le-controls > div { display: grid; gap: 4px; }
        .le-toggle[aria-pressed="true"] { border-color: var(--pain); color: var(--pain); background: var(--pain-bg); }
        .le-toggle.fix[aria-pressed="true"] { border-color: var(--good); color: var(--good); background: var(--good-bg); }
        .le-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); gap: 12px; align-items: start; }
        .le-panel { border: 1px solid var(--line); background: var(--bg); padding: 8px; display: grid; gap: 8px; min-width: 0; }
        .le-layers { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
        .le-layer { display: grid; grid-template-columns: 1fr auto; gap: 0 8px; border: 1px solid var(--line); border-left: 4px solid var(--accent); background: var(--surface); padding: 4px 8px; font-size: .82rem; }
        .le-layer.pending { opacity: .45; border-left-style: dashed; }
        .le-layer.skipped { opacity: .6; }
        .le-layer.fresh { animation: pg-hop .3s var(--ease) both; }
        .le-lname { font-family: var(--f-code); font-size: .66rem; text-transform: uppercase; letter-spacing: .06em; }
        .le-ladds { font-family: var(--f-code); font-size: .72rem; color: var(--ink-2); text-align: right; }
        .le-lwhat { grid-column: 1 / -1; }
        .le-layer.app { border-left-color: var(--le-body); } .le-layer.tls { border-left-color: var(--le-tls); }
        .le-layer.l4 { border-left-color: var(--le-l4); } .le-layer.l3 { border-left-color: var(--le-l3); } .le-layer.l2 { border-left-color: var(--le-l2); }
        .le-frames { --le-tag: 62px; --le-size: 118px; position: relative; display: grid; gap: 3px; }
        .le-row { display: grid; grid-template-columns: var(--le-tag) minmax(0, 1fr) var(--le-size); gap: 6px; align-items: center; font-family: var(--f-code); font-size: .7rem; }
        .le-row > .le-bar { grid-column: 2; }
        .le-tag { color: var(--ink-2); text-transform: uppercase; letter-spacing: .04em; white-space: nowrap; }
        .le-size { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
        .le-row.dropped .le-bar { outline: 2px solid var(--pain); outline-offset: 1px; opacity: .55; }
        .le-row.dropped .le-size { color: var(--pain); font-weight: 600; }
        .le-row.held .le-size { color: var(--ink-2); }
        .le-row.resent .le-size { color: var(--good); }
        .le-bar { display: flex; height: 16px; min-width: 4px; background: var(--surface-2); transition: width .25s var(--ease); justify-self: start; }
        .le-c { display: block; min-width: 1px; }
        .le-frames, .le-legend, .le-layers {
          --le-body: var(--accent); --le-http: color-mix(in srgb, var(--accent) 40%, var(--surface)); --le-tls: var(--ink);
          --le-l4: var(--good); --le-l3: var(--pain); --le-l2: color-mix(in srgb, var(--ink-2) 55%, var(--surface));
        }
        .le-c.body { background: var(--le-body); } .le-c.http { background: var(--le-http); } .le-c.tls { background: var(--le-tls); }
        .le-c.l4 { background: var(--le-l4); } .le-c.l3 { background: var(--le-l3); } .le-c.l2 { background: var(--le-l2); }
        .le-mtu { position: absolute; top: -4px; bottom: -4px; border-left: 2px dashed var(--pain); pointer-events: none; z-index: 1; }
        .le-mtu span { position: absolute; top: -14px; left: 2px; font-family: var(--f-code); font-size: .6rem; color: var(--pain); text-transform: uppercase; white-space: nowrap; }
        .le-hint { font-size: .8rem; }
        .le-legend { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: .74rem; font-family: var(--f-code); }
        .le-legend i { display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; }
        .le-path { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
        .le-hop { border: 1px solid var(--line); background: var(--surface); padding: 4px 6px; font-family: var(--f-code); font-size: .7rem; text-transform: uppercase; display: grid; }
        .le-hop small { text-transform: none; color: var(--ink-2); font-size: .7rem; }
        .le-hop.bad { border-color: var(--pain); background: var(--pain-bg); }
        .le-hop.ok { border-color: var(--good); }
        .le-icmp { grid-column: 1 / -1; margin: 0; font-size: .88rem; }
        .le-wire { font-size: .8rem; }
        .le-table { overflow-x: auto; }
        .le-table table { border-collapse: collapse; width: 100%; font-size: .76rem; font-family: var(--f-code); }
        .le-table th, .le-table td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; white-space: nowrap; }
        .le-table th { font-size: .6rem; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); }
        .le-table tr.hung td { color: var(--pain); }
        .le-goals { list-style: none; padding-left: 0 !important; }
        .le-goals li.done { color: var(--good); }
        @media (max-width: 720px) {
          .le-grid { grid-template-columns: minmax(0, 1fr); }
          .le-path { grid-template-columns: 1fr 1fr; }
          .le-frames { --le-tag: 52px; --le-size: 96px; }
        }
        @media (prefers-reduced-motion: reduce) { .le-layer.fresh { animation: none; } .le-bar { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
