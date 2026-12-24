"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  HOUR_DRIFT, MAX_OFFSET, SERVERS, WORK, canDrift, clock, init, stampOrder, step, wall,
  type Goal, type Save, type Server, type Value,
} from "./model";

const NAME: Record<Server, string> = { a: "Server A", b: "Server B" };
const signed = (ms: number) => `${ms > 0 ? "+" : ""}${ms} ms`;
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

const GOALS: { id: Goal; title: string; note: string }[] = [
  { id: "lost", title: "Make the timestamp store drop the newer save", note: "its server's clock was behind, so the newer save looked older" },
  { id: "negative", title: "Make a save take less than zero time", note: "the clock was set back between the two readings" },
  { id: "conflict", title: "Make the version store refuse a save", note: "the page was out of date, and the user is told so" },
];

/** Left: real order. Right: order by timestamp. Lines that cross are saves in the wrong order. */
function Orders({ saves }: { saves: Save[] }) {
  const real = saves.slice(-5);
  const byStamp = stampOrder(real);
  const y = (i: number) => 34 + i * 28;
  return (
    <svg className="dsclk-svg" viewBox={`0 0 340 ${40 + real.length * 28}`} role="img"
      aria-label={`Real order: ${real.map((s) => s.id).join(", ")}. Order by timestamp: ${byStamp.map((s) => s.id).join(", ")}.`}>
      <text x={8} y={14} className="dsclk-cap">Real order</text>
      <text x={196} y={14} className="dsclk-cap">Timestamp order</text>
      {real.map((s, i) => {
        const j = byStamp.indexOf(s);
        const cls = s.kept ? "" : " bad";
        return (
          <g key={s.id}>
            <line x1={104} y1={y(i)} x2={192} y2={y(j)} className={"dsclk-link" + cls} />
            <rect x={6} y={y(i) - 11} width={98} height={22} className={"dsclk-box" + cls} />
            <text x={12} y={y(i) + 4} className="dsclk-txt">#{s.id} {s.server.toUpperCase()} SMS {s.value}</text>
            <rect x={192} y={y(j) - 11} width={142} height={22} className={"dsclk-box" + cls} />
            <text x={198} y={y(j) + 4} className="dsclk-txt">#{s.id} {clock(s.stamp)}</text>
          </g>
        );
      })}
    </svg>
  );
}

export default function PhysicalClocksPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Value | null>(null);
  const [stale, setStale] = useState(false);
  const [midway, setMidway] = useState(false);
  const revealed = st.done.includes("lost");
  const last = st.saves[st.saves.length - 1];
  const dropped = st.saves.filter((s) => !s.kept).length;
  const refused = st.saves.filter((s) => !s.accepted).length;
  const worst = st.saves.reduce<Save | null>((w, s) => (!w || Math.abs(s.wallMs - WORK) > Math.abs(w.wallMs - WORK) ? s : w), null);

  const save = (server: Server, value: Value) => {
    dispatch({ type: "save", server, value, stale, stepMidway: midway });
    setStale(false);
    setMidway(false);
  };

  return (
    <PgFrame title="Two servers, two clocks" onReset={() => { setGuess(null); setStale(false); setMidway(false); dispatch({ type: "reset" }); }}>
      <PgPredict<Value>
        question="Server A's clock is 1.5 s ahead. A customer switches SMS on through A. One second later they switch it off through B. The database keeps the save with the highest timestamp. What does it hold?"
        options={[{ value: "off", label: "SMS off, the last thing they did" }, { value: "on", label: "SMS on" }]}
        value={guess} onChange={setGuess} revealed={revealed} answer="on"
        explain={<>The newer save carried the lower timestamp, so the database took it for an old one and dropped it. No error, no log line. The customer keeps getting texts.</>}
      />

      <div className="pg-sides">
        {SERVERS.map((s) => (
          <section key={s} className="pg-side" aria-label={NAME[s]}>
            <header><h4>{NAME[s]}</h4><code className="dsclk-time">{clock(wall(st, s))}</code></header>
            <label className="dsclk-slider">
              <span className="pg-place">Clock error {signed(st.offset[s])}</span>
              <input type="range" min={-MAX_OFFSET} max={MAX_OFFSET} step={20} value={st.offset[s]}
                onChange={(e) => dispatch({ type: "offset", server: s, ms: Number(e.target.value) })} />
            </label>
            <div className="pg-actions">
              <PgButton primary={s === "a"} onClick={() => save(s, "on")}>Save SMS on</PgButton>
              <PgButton primary={s === "b"} onClick={() => save(s, "off")}>Save SMS off</PgButton>
            </div>
          </section>
        ))}
      </div>

      <div className="pg-req">
        <span className="label">Break it</span>
        <label className="dsclk-check"><input type="checkbox" checked={midway} onChange={(e) => setMidway(e.target.checked)} /><span>Time sync sets the server&apos;s clock right in the middle of the next save</span></label>
        <label className="dsclk-check"><input type="checkbox" checked={stale} onChange={(e) => setStale(e.target.checked)} /><span>The next save comes from a page opened before the previous save</span></label>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "sync" })}>Sync both clocks</PgButton>
          <PgButton onClick={() => dispatch({ type: "hour" })} disabled={!canDrift(st)}>Run 1 hour without sync</PgButton>
        </div>
        <p className="dsclk-small muted">One hour adds {HOUR_DRIFT} ms of error to each clock: A runs fast and B runs slow by 200 millionths, the worst case Google&apos;s Spanner plans for. Saves are 1 s apart in real time.</p>
      </div>

      <div className="pg-sides" aria-live="polite">
        <section className={"pg-side" + (last && !last.kept ? " dsclk-bad" : "")}>
          <header><h4>Highest timestamp wins</h4></header>
          <p className="dsclk-value">SMS {st.byStamp.value}</p>
          <p className="dsclk-small">{!last ? "No saves yet." : last.kept ? `Save #${last.id} kept.` : `Save #${last.id} dropped, and the server was told "ok".`}</p>
        </section>
        <section className="pg-side">
          <header><h4>Version check</h4></header>
          <p className="dsclk-value">SMS {st.byVersion.value}</p>
          <p className="dsclk-small">{!last ? "At version 1." : last.accepted ? `Save #${last.id} is version ${last.version}.` : `Save #${last.id} refused: the page was out of date. The user sees a message and can retry.`}</p>
        </section>
      </div>

      {st.saves.length > 0 && (
        <div className="pg-req">
          <span className="label">The same saves, in two orders</span>
          <Orders saves={st.saves} />
          <table className="dsclk-table">
            <thead><tr><th>Save</th><th>Wall clock says it took</th><th>Monotonic clock says</th></tr></thead>
            <tbody>{st.saves.slice(-5).map((s) => (
              <tr key={s.id}><td>#{s.id} on {s.server.toUpperCase()}</td><td className={s.wallMs !== WORK ? "bad" : ""}>{s.wallMs} ms</td><td>{s.monoMs} ms</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}

      <div className="pg-req">
        <span className="label">Find all three: {st.done.length} of {GOALS.length}</span>
        <ul className="dsclk-list">{GOALS.map((g) => {
          const got = st.done.includes(g.id);
          return <li key={g.id} className={got ? "got" : ""}><span aria-hidden="true">{got ? "■" : "□"}</span> {g.title}{got && <span className="muted"> · {g.note}.</span>}</li>;
        })}</ul>
      </div>

      {st.saves.length >= 2 && worst && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your clocks did</span>
          <p>You made {n(st.saves.length, "save")}. The timestamp store silently dropped {dropped}. The version store refused {refused}, and said so. Every save took {WORK} ms; the wall clock reported {worst.wallMs === WORK ? "the same, because no clock was corrected during a save" : `${worst.wallMs} ms for save #${worst.id}`}.</p>
          <p className="pg-takeaway">A wall clock tells people what time it is. To measure how long something took, subtract two monotonic readings on one machine. To decide which write came last, let one place count versions.</p>
        </div>
      )}

      <PgSources links={[
        { title: "Kingsbury, The trouble with timestamps", href: "https://aphyr.com/posts/299-the-trouble-with-timestamps" },
        { title: "the Spanner paper's TrueTime section", href: "https://research.google/pubs/pub39966/" },
      ]} />
      <style>{`
        .dsclk-small { font-size: .88rem; margin: 0; }
        .dsclk-time { font-variant-numeric: tabular-nums; }
        .dsclk-slider { display: grid; gap: 4px; }
        .dsclk-slider input { width: 100%; accent-color: var(--accent); }
        .dsclk-check { display: flex; gap: 8px; align-items: flex-start; font-size: .9rem; }
        .dsclk-value { font-size: 1.2rem; font-weight: 600; margin: 0; }
        .dsclk-bad { border-color: var(--pain) !important; background: var(--pain-bg); }
        .dsclk-svg { width: 100%; max-width: 520px; height: auto; display: block; }
        .dsclk-cap { font-family: var(--f-code); font-size: 9px; letter-spacing: .06em; text-transform: uppercase; fill: var(--ink-2); }
        .dsclk-txt { font-family: var(--f-code); font-size: 10px; fill: var(--ink); }
        .dsclk-box { fill: var(--surface); stroke: var(--line); }
        .dsclk-box.bad { fill: var(--pain-bg); stroke: var(--pain); }
        .dsclk-link { stroke: var(--accent); stroke-width: 1.3; }
        .dsclk-link.bad { stroke: var(--pain); }
        .dsclk-table { width: 100%; border-collapse: collapse; font-size: .85rem; }
        .dsclk-table th, .dsclk-table td { border: 1px solid var(--line); padding: 4px 6px; text-align: left; font-variant-numeric: tabular-nums; }
        .dsclk-table th { font-weight: 400; color: var(--ink-2); }
        .dsclk-table td.bad { color: var(--pain); font-weight: 600; }
        .dsclk-list { list-style: none; padding-left: 0 !important; }
        .dsclk-list li.got { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
