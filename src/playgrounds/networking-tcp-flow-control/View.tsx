"use client";
import { useEffect, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  APP_RATE, BUFS, HISTORY, MAX_RATE, SEND_BUF, TICK_MS, advertised, inFlight, inReceiveBuffer, inSendBuffer, init, step, stuck,
  type Action, type State,
} from "./model";

const perSec = (kbPerTick: number) => `${Math.round(kbPerTick * (1000 / TICK_MS))} KB/s`;
const ms = (ticks: number) => `${ticks * TICK_MS} ms`;

function Bar({ label, value, max, tone, note }: { label: string; value: number; max: number; tone?: string; note: string }) {
  return (
    <div className="nfc-bar">
      <span className="label">{label}</span>
      <span className="nfc-track"><i className={tone} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} /></span>
      <span className="nfc-val">{note}</span>
    </div>
  );
}

function Chart({ st }: { st: State }) {
  const W = 320, H = 96, y = (v: number) => H - (v / st.buf) * (H - 6), x = (i: number) => (i / (HISTORY - 1)) * W;
  const h = st.history;
  const line = (k: "fill" | "wnd") => h.map((p, i) => `${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(" ");
  return (
    <svg className="nfc-chart" viewBox={`0 0 ${W} ${H + 8}`} role="img" aria-label={`Last ${ms(h.length)}: the window is ${advertised(st)} KB and the receive buffer holds ${inReceiveBuffer(st)} KB.`}>
      {h.map((p, i) => p.blocked && <rect key={i} x={x(i)} y={H + 2} width={W / HISTORY + 0.5} height={6} className="nfc-blk" />)}
      <line x1={0} x2={W} y1={y(st.buf)} y2={y(st.buf)} className="nfc-max" />
      {h.length > 1 && <polygon className="nfc-area" points={`0,${H} ${line("fill")} ${x(h.length - 1)},${H}`} />}
      {h.length > 1 && <polyline className="nfc-line" points={line("wnd")} />}
    </svg>
  );
}

function status(st: State): { text: string; bad: boolean } {
  if (stuck(st) && !st.probes) return { text: "Deadlock. The receiver has room again, but its update was lost and the sender never asks. Both sides wait forever.", bad: true };
  if (stuck(st)) return { text: "The reader has emptied its buffer, but the update that said so was lost. The sender's next probe will find out.", bad: true };
  if (advertised(st) === 0 && st.blocked) return { text: `Window 0. The sender's kernel may not send, its own buffer is full, and write() is blocked. ${st.probesSent} ${st.probesSent === 1 ? "probe" : "probes"} sent so far.`, bad: true };
  if (st.blocked) return { text: "The sender may send only as much as the reader frees, so write() keeps blocking for a moment.", bad: false };
  if (st.rate < APP_RATE && st.t) return { text: "The reader is behind. The difference collects in the buffers and the window shrinks.", bad: false };
  return { text: "The reader keeps up. The window stays open and write() returns at once.", bad: false };
}

export default function FlowControlPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => dispatch({ type: "tick", n: 1 }), 70);
    return () => window.clearInterval(id);
  }, [playing, dispatch]);

  const change = (a: Action) => { dispatch(a); if (!reduced) setPlaying(true); };
  const s = status(st);
  const held = st.written - st.read;

  return (
    <PgFrame title="A reader that falls behind" onReset={() => { setPlaying(false); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict
        question="An export service streams rows over TCP. The program on the other end stops reading, but its connection stays open. What happens to the exporter's write() calls?"
        options={[{ value: "error", label: "They fail with an error" }, { value: "blocks", label: "They succeed for a while, then block" }, { value: "lost", label: "They succeed and the rows are dropped" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="blocks"
        explain="Two buffers fill first, the receiver's and then the sender's. After that write() has nowhere to put the bytes and waits. No error and no loss: the slow reader has slowed the writer down."
      />

      <div className="pg-card">
        <label className="nfc-range">
          <span>The reader takes <b>{st.rate ? perSec(st.rate) : "nothing"}</b> · the sender writes {perSec(APP_RATE)}</span>
          <input type="range" min={0} max={MAX_RATE} step={1} value={st.rate} onChange={(e) => change({ type: "rate", rate: Number(e.target.value) })} />
        </label>
        <div className="pg-actions">
          <PgButton primary onClick={() => setPlaying((p) => !p)}>{playing ? "Pause" : st.t ? "Resume" : "Play"}</PgButton>
          <PgButton onClick={() => { setPlaying(false); dispatch({ type: "tick", n: 50 }); }}>Skip 500 ms</PgButton>
          <PgButton onClick={() => change({ type: "rate", rate: st.rate ? 0 : MAX_RATE })}>{st.rate ? "Stop the reader" : "Let it read again"}</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <Bar label="Send buffer" value={inSendBuffer(st)} max={SEND_BUF} tone={st.blocked ? "bad" : ""} note={`${inSendBuffer(st)} of ${SEND_BUF} KB`} />
        <Bar label="On the wire" value={inFlight(st)} max={SEND_BUF} note={`${inFlight(st)} KB`} />
        <Bar label="Receive buffer" value={inReceiveBuffer(st)} max={st.buf} tone={advertised(st) === 0 ? "bad" : ""} note={`${inReceiveBuffer(st)} of ${st.buf} KB`} />
        <Bar label="Window" value={advertised(st)} max={st.buf} tone="wnd" note={`${advertised(st)} KB`} />
        <Chart st={st} />
        <p className="nfc-key"><i className="a" /> receive buffer <i className="w" /> window <i className="b" /> write() blocked</p>
        <p className={"nfc-note" + (s.bad ? " bad" : "")} aria-live="polite">{s.text}</p>
        <dl className="pg-stats">
          <div><dt>Written</dt><dd>{st.written} KB</dd></div>
          <div><dt>Read</dt><dd>{st.read} KB</dd></div>
          <div className={st.blockedTicks ? "bad" : ""}><dt>write() blocked</dt><dd>{ms(st.blockedTicks)}</dd></div>
          <div><dt>Bytes lost</dt><dd>0</dd></div>
        </dl>
      </div>

      <div className="pg-card">
        <span className="label">Receive buffer · changing it starts the run again</span>
        <PgChoice label="Receive buffer" value={String(st.buf)} options={BUFS.map((b) => ({ value: String(b), label: `${b} KB` }))} onChange={(v) => change({ type: "buf", buf: Number(v) })} />
        <span className="label">Break it</span>
        <label className="nfc-check"><input type="checkbox" checked={st.loseUpdates} onChange={(e) => dispatch({ type: "loseUpdates", on: e.target.checked })} /> Lose every window update the receiver sends</label>
        <label className="nfc-check"><input type="checkbox" checked={!st.probes} onChange={(e) => dispatch({ type: "probes", on: !e.target.checked })} /> Turn off the sender&apos;s zero-window probes</label>
      </div>

      {st.t > 0 && (
        <div className="pg-result">
          <span className="label">What your reader did</span>
          <p>
            In {ms(st.t)} the sender wrote {st.written} KB and the reader took {st.read} KB. The other {held} KB {held === 1 ? "is" : "are"} waiting in buffers or on the wire.{" "}
            {st.blockedAfter !== null ? `With a ${st.buf} KB buffer, write() first blocked ${ms(st.blockedAfter)} after you last changed the reader's speed.` : "write() has not blocked since you last changed the reader's speed."}
          </p>
          <p className="pg-takeaway">A closed window is the receiver&apos;s limit reaching the sender. A bigger buffer postpones it, and only a faster reader removes it.</p>
        </div>
      )}

      <PgSources links={[
        { title: "the TU Berlin flow control animation", href: "https://www.tkn.tu-berlin.de/teaching/rn/animations/flow/" },
        { title: "RFC 9293 on managing the window", href: "https://www.rfc-editor.org/rfc/rfc9293.html#section-3.8.6" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.nfc-range { display: grid; gap: 4px; font-size: .95rem; }
.nfc-range input { width: 100%; accent-color: var(--accent); }
.nfc-bar { display: grid; grid-template-columns: 8.5em minmax(0, 1fr) 7.5em; gap: 8px; align-items: center; }
.nfc-track { height: 14px; border: 1px solid var(--line); background: var(--surface); overflow: hidden; }
.nfc-track i { display: block; height: 100%; background: var(--ink-2); transition: width .07s linear; }
.nfc-track i.bad { background: var(--pain); }
.nfc-track i.wnd { background: var(--accent); }
.nfc-val { font-family: var(--f-code); font-size: .7rem; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.nfc-chart { width: 100%; height: auto; display: block; border: 1px solid var(--line); background: var(--surface); }
.nfc-area { fill: var(--ink-2); opacity: .25; }
.nfc-line { fill: none; stroke: var(--accent); stroke-width: 2; }
.nfc-max { stroke: var(--line); stroke-dasharray: 3 3; }
.nfc-blk { fill: var(--pain); }
.nfc-key { margin: 0; font-size: .8rem; color: var(--ink-2); }
.nfc-key i { display: inline-block; width: 12px; height: 8px; margin: 0 2px 0 8px; }
.nfc-key i.a { background: var(--ink-2); opacity: .4; margin-left: 0; } .nfc-key i.w { background: var(--accent); } .nfc-key i.b { background: var(--pain); }
.nfc-note { margin: 0; padding: 6px 10px; border-left: 3px solid var(--accent); font-size: .95rem; min-height: 3.2em; }
.nfc-note.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.nfc-check { display: flex; gap: 6px; align-items: flex-start; font-size: .92rem; }
.nfc-check input { margin-top: 4px; }
@media (max-width: 520px) { .nfc-bar { grid-template-columns: minmax(0, 1fr) auto; } .nfc-track { grid-column: 1 / -1; grid-row: 2; } }
@media (prefers-reduced-motion: reduce) { .nfc-track i { transition: none; } }
`;
