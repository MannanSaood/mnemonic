"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { RATE, SPEED, explain, init, n, revealed, simulate, status, step, type Burst, type Guess, type Reader, type Rec, type Ring } from "./model";

const GUESSES: { value: Guess; label: string }[] = [
  { value: "waits", label: "The kernel waits for the reader" },
  { value: "oldest", label: "The oldest event is overwritten" },
  { value: "new", label: "The new event is thrown away" },
];

export default function RingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const s = st.setup, r = simulate(s);
  const set = (value: Partial<typeof s>) => dispatch({ type: "set", value });
  return (
    <PgFrame title="Survive the deploy" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">An agent writes every program start on a host to an audit log. A deploy starts <b>{n(RATE)} programs a second</b>. The events wait in a ring buffer until the agent takes them out.</p>

      <PgPredict<Guess>
        question="The agent is too slow, and the ring buffer is full. What happens to the next event?"
        options={GUESSES} value={st.guess} onChange={(x) => dispatch({ type: "guess", value: x })} revealed={revealed(st)} answer="new"
        explain="The eBPF program runs in the middle of other kernel work, so it cannot wait. It asks for room, gets none, and the event is gone."
      />

      <div className="pg-card">
        <span className="label">1 · The agent</span>
        <div className="pmb-rows">
          <span>Ring buffer</span>
          <PgChoice label="Ring buffer" value={String(s.ring)} onChange={(x) => set({ ring: Number(x) as Ring })}
            options={[{ value: "256", label: "256 KB" }, { value: "1024", label: "1 MB" }, { value: "4096", label: "4 MB" }]} />
          <span>One record</span>
          <PgChoice label="Record size" value={String(s.rec)} onChange={(x) => set({ rec: Number(x) as Rec })}
            options={[{ value: "256", label: "256 bytes, with the path" }, { value: "64", label: "64 bytes, only ids" }]} />
          <span>Reader</span>
          <PgChoice<Reader> label="Reader" value={s.reader} onChange={(x) => set({ reader: x })}
            options={[{ value: "single", label: `One insert each, ${n(SPEED.single)}/s` }, { value: "batch", label: `Batches, ${n(SPEED.batch)}/s` }]} />
          <span>Lost events</span>
          <PgChoice label="Lost events" value={s.counted ? "y" : "n"} onChange={(x) => set({ counted: x === "y" })}
            options={[{ value: "n", label: "Ignore the error" }, { value: "y", label: "Count them" }]} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">2 · The deploy</span>
        <div className="pg-actions">
          <PgChoice label="Length of the deploy" value={String(s.burst)} onChange={(x) => set({ burst: Number(x) as Burst })}
            options={[{ value: "5", label: "5 seconds" }, { value: "30", label: "30 seconds" }]} />
          <PgButton primary onClick={() => dispatch({ type: "run" })}>Run the deploy</PgButton>
        </div>
        <div className="pmb-fill" role="img" aria-label={st.ran ? `The ring was at most ${Math.round((r.peak / (s.ring * 1024 / s.rec)) * 100)}% full. ${n(r.lost)} events were lost.` : "not run yet"}>
          {r.fill.map((f, i) => <i key={i} className={st.ran ? (r.lossAt[i] ? "bad" : "") : "off"} style={{ height: st.ran ? `${Math.max(3, f * 100)}%` : "3%" }} />)}
        </div>
        <p className="pmb-cap">How full the ring is, from the start of the deploy to its end. <b>Red: events are being lost.</b></p>
        <dl className="pg-stats">
          <div><dt>Program starts</dt><dd>{st.ran ? n(r.produced) : "–"}</dd></div>
          <div><dt>In the log</dt><dd>{st.ran ? n(r.stored) : "–"}</dd></div>
          <div className={st.ran && r.lost ? "bad" : ""}><dt>Lost</dt><dd>{st.ran ? n(r.lost) : "–"}</dd></div>
          <div><dt>Ring full after</dt><dd>{!st.ran ? "–" : r.fullAt === null ? "never" : `${r.fullAt.toFixed(1)} s`}</dd></div>
        </dl>
        {st.ran && <p className="pmb-says">The agent says: <code>{status(s, r)}</code></p>}
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your deploy</span>
        <p>{!st.ran ? "Run the deploy to see what the ring does." : explain(s, r)}{st.ran && r.lost > 0 && !s.counted ? " Nothing in the agent's output shows it." : ""}</p>
        <p className="pg-takeaway">A larger buffer or a smaller record buys time. A reader that is faster than the producer solves it. A counter tells you which of the two you have.</p>
      </div>

      <PgSources links={[
        { title: "Andrii Nakryiko, BPF ring buffer", href: "https://nakryiko.com/posts/bpf-ringbuf/" },
        { title: "Linux kernel, BPF ring buffer", href: "https://docs.kernel.org/bpf/ringbuf.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.pmb-rows { display: grid; grid-template-columns: 7em minmax(0, 1fr); gap: 6px 10px; align-items: center; justify-items: start; font-size: .9rem; }
.pmb-fill { display: flex; align-items: end; gap: 1px; height: 90px; border: 1px solid var(--line); background: var(--surface); padding: 2px; }
.pmb-fill i { flex: 1; background: var(--accent); min-width: 0; transition: height .25s; }
.pmb-fill i.bad { background: var(--pain); }
.pmb-fill i.off { opacity: .25; }
.pmb-cap { margin: 0; font-size: .82rem; color: var(--ink-2); }
.pmb-cap b { color: var(--pain); font-weight: 600; }
.pmb-says { margin: 0; }
.pmb-says code { overflow-wrap: anywhere; }
@media (max-width: 560px) { .pmb-rows { grid-template-columns: 1fr; gap: 3px; } .pmb-rows > .pg-choice { margin-bottom: 6px; } }
@media (prefers-reduced-motion: reduce) { .pmb-fill i { transition: none; } }
`;
