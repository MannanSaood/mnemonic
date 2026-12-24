"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { NAMES, PACKETS, PRESETS, PROTO_NAME, RESPONSES, all, init, owner, ready, step, type Preset, type Summary } from "./model";

const PRESET_LABEL: Record<Preset, string> = { none: "No loss", one: "Lose packet 11", three: "Lose three", burst: "Lose 9 to 16" };
const QUEUE = { h1: "a queue per connection", h2: "one queue for all", h3: "a queue per response" };

function Waterfall({ s, max, t }: { s: Summary; max: number; t: number }) {
  const pc = (v: number) => `${(v / max) * 100}%`;
  return (
    <div className="pg-side">
      <header><h4>{PROTO_NAME[s.proto]}</h4><span className={"pg-status" + (s.late.length ? "" : " done")}>{s.late.length ? `${s.late.length} of ${RESPONSES} late` : "none late"}</span></header>
      <p className="pg-note">{QUEUE[s.proto]}</p>
      <div className="nhe-fall" role="img" aria-label={`${PROTO_NAME[s.proto]}: ${s.responses.map((r, i) => `${NAMES[i]} complete at ${r.done} ms`).join(", ")}`}>
        {s.responses.map((r, i) => (
          <div key={i} className={"nhe-row" + (r.done <= t ? " done" : "")}>
            <b>{NAMES[i]}</b>
            <div className="nhe-lane">
              {r.asked > 0 && <i className="queued" style={{ left: 0, width: pc(r.asked) }} />}
              {r.packets.map((p) => p.deliver > p.arrive && <i key={`h${p.n}`} className="held" style={{ left: pc(p.arrive), width: pc(p.deliver - p.arrive) }} />)}
              {r.packets.map((p) => <i key={p.n} className={"pkt" + (p.lost ? " lost" : "")} style={{ left: pc(p.arrive) }} />)}
              <i className="end" style={{ left: pc(r.done) }} />
            </div>
          </div>
        ))}
        <i className="nhe-now" style={{ left: `calc(1.4em + (100% - 1.4em) * ${Math.min(1, t / max)})` }} />
      </div>
      <p className="pg-line nhe-num"><span>complete at {t} ms</span><b>{ready(s, t)} of {RESPONSES}</b></p>
      <p className="pg-line nhe-num"><span>all complete</span><b>{s.end} ms</b></p>
    </div>
  );
}

export default function HttpPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const runs = all(st);
  const [h1, h2, h3] = runs;
  const max = Math.max(...runs.map((r) => r.end)) + 8;
  const t = Math.min(st.t, max);

  return (
    <PgFrame title="One lost packet, three protocols" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Eight responses, A to H, share one HTTP/2 connection and take turns. Packet 11, which carries part of C, is lost. Which responses arrive late?"
        options={[{ value: "one", label: "Only C" }, { value: "after", label: "C and a few after it" }, { value: "all", label: "All eight" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="all"
        explain="TCP hands bytes over in order and knows nothing about responses. With packet 11 missing, everything behind it waits, and each of the eight still has packets behind it."
      />

      <div className="pg-card">
        <span className="label">Packets on the link · press one to lose it</span>
        <div className="nhe-link">
          {Array.from({ length: PACKETS }, (_, i) => i + 1).map((n) => (
            <button key={n} className={st.lost.includes(n) ? "lost" : ""} aria-pressed={st.lost.includes(n)} onClick={() => dispatch({ type: "toggle", n })}
              aria-label={`Packet ${n}, part of ${owner(n)} on HTTP/2 and HTTP/3: ${st.lost.includes(n) ? "lost" : "arrives"}`}>
              <b>{n}</b><span>{owner(n)}</span>
            </button>
          ))}
        </div>
        <div className="pg-actions" role="group" aria-label="Loss presets">
          {(Object.keys(PRESETS) as Preset[]).map((p) => <PgButton key={p} primary={p === "one"} onClick={() => dispatch({ type: "preset", preset: p })}>{PRESET_LABEL[p]}</PgButton>)}
        </div>
        <p className="pg-note">The letter is the response it carries on HTTP/2 and HTTP/3. On HTTP/1.1 the same numbers are lost, and they carry whatever is on the link at that moment.</p>
        <span className="label">HTTP/1.1 connections</span>
        <PgChoice<string> label="HTTP/1.1 connections" value={String(st.conns)} options={[{ value: "6", label: "Six, like a browser" }, { value: "1", label: "One" }]} onChange={(v) => dispatch({ type: "conns", conns: v === "1" ? 1 : 6 })} />
      </div>

      <div className="pg-card">
        <div className="nhe-three">{runs.map((s) => <Waterfall key={s.proto} s={s} max={max} t={t} />)}</div>
        <label className="nhe-time">
          <span>Look at the moment {t} ms</span>
          <input type="range" min={0} max={max} value={t} onChange={(e) => dispatch({ type: "time", t: Number(e.target.value) })} aria-valuetext={`${t} milliseconds`} />
        </label>
        <p className="nhe-key"><span><i className="pkt" />packet arrives</span><span><i className="pkt lost" />its copy arrives</span><span><i className="held" />arrived, but must wait</span><span><i className="queued" />request not sent yet</span></p>
      </div>

      {st.lost.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your loss did</span>
          <p>
            You lost {st.lost.length} of {PACKETS} packets. That made {h1.late.length} responses late on HTTP/1.1, {h2.late.length} on HTTP/2 and {h3.late.length} on HTTP/3.
            {" "}On HTTP/2, {h2.held} packets had arrived and still waited. On HTTP/3 it was {h3.held}.
          </p>
          <p className="pg-takeaway">
            {h3.late.length === RESPONSES
              ? "Your loss hit every response, so separate queues could not help. HTTP/3 limits the damage to the responses that lost something."
              : h2.late.length > h3.late.length
                ? `Everything in one ordered queue waits together. HTTP/3 saved ${h2.late.length - h3.late.length} responses from waiting for data that was not theirs. The last response is no faster.`
                : "This loss came so late that little was left behind it. Lose an earlier packet to see the shared queue stall."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Robin Marx, Head-of-line blocking in QUIC and HTTP/3", href: "https://calendar.perfplanet.com/2020/head-of-line-blocking-in-quic-and-http-3-the-details/" },
        { title: "HTTP/3 explained", href: "https://http3-explained.haxx.se/en/why-quic/why-tcphol" },
      ]} />
      <p className="pg-note">The model starts with open connections and leaves out congestion control, which slows all three after a loss.</p>
    </PgFrame>
  );
}

const CSS = `
.nhe-link { display: grid; grid-template-columns: repeat(16, minmax(0, 1fr)); gap: 3px; }
.nhe-link button { display: grid; justify-items: center; border: 1px solid var(--line); background: var(--surface); padding: 5px 0; min-height: 40px; font-family: var(--f-code); font-size: .66rem; min-width: 0; }
.nhe-link button span { color: var(--ink-2); }
.nhe-link button.lost { border: 1px dashed var(--pain); background: var(--pain-bg); }
.nhe-link button.lost b { text-decoration: line-through; color: var(--pain); }
.nhe-three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.nhe-fall { position: relative; display: grid; gap: 2px; }
.nhe-row { display: grid; grid-template-columns: 1.4em minmax(0, 1fr); align-items: center; font-family: var(--f-code); font-size: .66rem; color: var(--ink-2); }
.nhe-row.done b { color: var(--good); }
.nhe-lane { position: relative; height: 13px; background: var(--surface); }
.nhe-lane i { position: absolute; top: 2px; height: 9px; }
.nhe-lane .pkt, .nhe-key .pkt { width: 3px; background: var(--accent); }
.nhe-lane .pkt.lost, .nhe-key .pkt.lost { background: var(--pain); }
.nhe-lane .held, .nhe-key .held { background: var(--pain-bg); border-bottom: 2px solid var(--pain); }
.nhe-lane .queued, .nhe-key .queued { background: repeating-linear-gradient(90deg, var(--line) 0 2px, transparent 2px 5px); }
.nhe-lane .end { top: 0; height: 13px; width: 0; border-left: 2px solid var(--good); margin-left: 4px; }
.nhe-now { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1px dashed var(--ink); pointer-events: none; }
.nhe-num { font-size: .84rem; }
.nhe-num b { font-family: var(--f-code); font-size: .78rem; }
.nhe-time { display: grid; gap: 4px; font-family: var(--f-code); font-size: .76rem; }
.nhe-time input { width: 100%; accent-color: var(--accent); min-height: 24px; }
.nhe-key { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0; font-size: .82rem; color: var(--ink-2); }
.nhe-key span { display: inline-flex; align-items: center; gap: 6px; }
.nhe-key i { display: inline-block; height: 10px; }
.nhe-key .held, .nhe-key .queued { width: 18px; }
@media (max-width: 720px) {
  .nhe-three { grid-template-columns: 1fr; }
  .nhe-link { grid-template-columns: repeat(8, minmax(0, 1fr)); }
}
`;
