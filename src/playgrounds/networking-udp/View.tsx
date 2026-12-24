"use client";
import { useEffect, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHANGES, DESIGNS, DESIGN_NAME, LATER, TCP_READ, arrivals, count, init, payload, receive, step, tcpReads, truth,
  type Action, type Design, type Fault,
} from "./model";

const FAULT_WORD: Record<Fault, string> = { ok: "arrives", lost: "lost", late: "late", twice: "twice" };
const PRESETS = [
  { value: "clean", label: "Clean" }, { value: "lose", label: "Lose 3" }, { value: "swap", label: "Delay 7" },
  { value: "copy", label: "Copy 5" }, { value: "rough", label: "All three" },
] as const;

export default function UdpPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [playing, setPlaying] = useState(false);
  const all = arrivals(st.faults, st.later);
  const got = all.slice(0, st.cursor);
  const done = st.cursor >= all.length;
  const want = truth(st);
  const mine = receive(st.design, got);

  useEffect(() => {
    if (!playing) return;
    if (done) { setPlaying(false); return; }
    const id = window.setTimeout(() => dispatch({ type: "next" }), 450);
    return () => window.clearTimeout(id);
  }, [playing, done, st.cursor, dispatch]);

  const change = (a: Action) => { setPlaying(false); dispatch(a); };
  const play = () => {
    if (reduced) { dispatch({ type: "toEnd" }); return; }
    if (done) dispatch({ type: "rewind" });
    setPlaying((p) => !p);
  };
  const off = (d: Design) => receive(d, all).value - want;
  const lost = count(st.faults, "lost"), late = count(st.faults, "late"), twice = count(st.faults, "twice");

  return (
    <PgFrame title="Eight datagrams, no promises" onReset={() => { setPlaying(false); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict
        question="A pod sends its load as changes (+3, +2, +4 …) over UDP, and one datagram is lost. Many later reports arrive fine. What does the receiver's total show?"
        options={[{ value: "right", label: "The right total: UDP resends it" }, { value: "next", label: "Wrong until the next report" }, { value: "never", label: "Wrong from then on" }]}
        value={st.prediction}
        onChange={(v) => dispatch({ type: "predict", value: v })}
        revealed={st.revealed}
        answer="never"
        explain="Nobody resends a datagram, and no later change contains the missing one. A message that carries the total repairs the gap by itself as soon as the next one lands."
      />

      <div className="pg-card">
        <span className="label">What each message says</span>
        <PgChoice<Design> label="Message design" value={st.design} options={DESIGNS.map((d) => ({ value: d, label: DESIGN_NAME[d] }))} onChange={(design) => dispatch({ type: "design", design })} />
        <span className="label">The link · press a datagram to change its fate</span>
        <div className="nud-sent">
          {CHANGES.map((_, i) => {
            const f = st.faults[i];
            return (
              <button key={i} className={"nud-dg " + f} onClick={() => change({ type: "fault", n: i + 1 })} aria-label={`Datagram ${i + 1}, ${payload(st.design, i + 1)}: ${FAULT_WORD[f]}. Press to change.`}>
                <b>{i + 1}</b><code>{payload(st.design, i + 1)}</code><span>{FAULT_WORD[f]}</span>
              </button>
            );
          })}
        </div>
        <div className="pg-actions" role="group" aria-label="Link presets">
          {PRESETS.map((p) => <PgButton key={p.value} onClick={() => change({ type: "preset", preset: p.value })}>{p.label}</PgButton>)}
        </div>
      </div>

      <div className="pg-card">
        <div className="pg-actions">
          <PgButton primary onClick={play}>{reduced ? "Deliver" : playing ? "Pause" : done ? "Replay" : "Deliver"}</PgButton>
          <PgButton onClick={() => change({ type: "next" })} disabled={done}>Step</PgButton>
          <PgButton onClick={() => change({ type: "another" })} disabled={!done || st.later >= LATER.length}>Send another report</PgButton>
        </div>
        <span className="label">What recvfrom() returned, in order</span>
        <ol className="nud-got" aria-live="polite">
          {got.length === 0 && <li className="nud-empty">Nothing yet. Press Deliver.</li>}
          {got.map((a, i) => (
            <li key={`${a.n}-${a.copy}`} className={mine.steps[i].used ? "" : "skip"}>
              <code>{payload(st.design, a.n)}</code>
              <span>{mine.steps[i].used ? `shows ${mine.steps[i].value}` : "old, ignored"}{a.copy ? " · copy" : ""}</span>
            </li>
          ))}
        </ol>
        <dl className="pg-stats nud-stats">
          <div><dt>Datagrams sent</dt><dd>{CHANGES.length + st.later}</dd></div>
          <div><dt>Reads</dt><dd>{got.length}</dd></div>
          <div><dt>Really in flight</dt><dd>{want}</dd></div>
          <div className={done && mine.value !== want ? "bad" : ""}><dt>Receiver shows</dt><dd>{mine.value}</dd></div>
        </dl>
      </div>

      {done && (
        <div className="pg-card">
          <span className="label">The same arrivals, all three designs</span>
          <ul className="nud-cmp">
            {DESIGNS.map((d) => (
              <li key={d} className={off(d) ? "bad" : "good"}>
                <span>{DESIGN_NAME[d]}</span><b>{receive(d, all).value}</b><span>{off(d) ? `off by ${Math.abs(off(d))}` : "right"}</span>
              </li>
            ))}
          </ul>
          <span className="label">The first eight over TCP · read() with a {TCP_READ}-byte buffer</span>
          <div className="nud-tcp">{tcpReads(st.faults).map((r, i) => <code key={i}>{r}</code>)}</div>
          <p className="pg-note">TCP loses nothing and keeps the order, but it carries bytes. A read can end in the middle of a message, so the program has to look for the line end (↵).</p>
        </div>
      )}

      {done && (
        <div className="pg-result" aria-live="polite">
          <span className="label">What your link did</span>
          <p>
            You lost {lost}, delayed {late} and duplicated {twice} of {CHANGES.length} datagrams. Every one that arrived came out of recvfrom() whole.
            {" "}Sending changes ended {off("change") ? `off by ${Math.abs(off("change"))}` : "right"}, and sending a numbered total ended {off("numbered") ? `off by ${Math.abs(off("numbered"))}` : "right"}{st.later ? ` after ${st.later} more ${st.later === 1 ? "report" : "reports"}` : ""}.
          </p>
          <p className="pg-takeaway">
            {off("numbered")
              ? "The newest datagram was lost, so even the numbered total is behind. Send another report: it catches up, and the sum of changes does not."
              : "UDP kept the message boundaries and nothing else. Whether a lost, late or repeated datagram matters is decided by what you put in it."}
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Gaffer On Games, UDP vs. TCP", href: "https://gafferongames.com/post/udp_vs_tcp/" },
        { title: "Flavio Copes on designing for loss and reordering", href: "https://flaviocopes.com/courses/socket-programming/design-for-loss-and-reordering/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.nud-sent { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
.nud-dg { display: grid; gap: 1px; justify-items: center; border: 1px solid var(--good); background: var(--surface); padding: 5px 2px; min-width: 0; font-family: var(--f-code); font-size: .64rem; }
.nud-dg code { background: none; padding: 0; font-size: .64rem; white-space: nowrap; }
.nud-dg span { color: var(--good); }
.nud-dg.lost { border-style: dashed; border-color: var(--pain); background: var(--pain-bg); }
.nud-dg.lost code { text-decoration: line-through; }
.nud-dg.late, .nud-dg.twice { border-color: var(--pain); }
.nud-dg.lost span, .nud-dg.late span, .nud-dg.twice span { color: var(--pain); }
.nud-got { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); min-height: 5.5em; align-content: start; }
.nud-got li { display: grid; gap: 0; border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; font-size: .84rem; }
.nud-got code { background: none; padding: 0; font-size: .72rem; }
.nud-got li.skip { opacity: .6; border-style: dashed; }
.nud-got .nud-empty { border: 0; background: none; color: var(--ink-2); grid-column: 1 / -1; }
.nud-cmp { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.nud-cmp li { display: grid; grid-template-columns: minmax(0, 1fr) 3em 6em; gap: 8px; align-items: baseline; border-left: 3px solid var(--good); padding: 3px 8px; background: var(--surface); font-size: .95rem; }
.nud-cmp b { font-family: var(--f-code); text-align: right; }
.nud-cmp li.bad { border-left-color: var(--pain); }
.nud-cmp li.bad span:last-child { color: var(--pain); }
.nud-cmp li.good span:last-child { color: var(--good); }
.nud-tcp { display: flex; flex-wrap: wrap; gap: 4px; }
.nud-tcp code { border: 1px solid var(--line); background: var(--surface); padding: 2px 5px; font-size: .68rem; white-space: pre; }
`;
