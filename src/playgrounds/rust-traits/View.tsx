"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, BATCH, CHALLENGES, DESIGNS, EVENTS, SINKS, build, current, init, pair, step,
  type Design, type Guess, type State,
} from "./model";

const CSS = `
.rust-traits-grid { border-collapse: collapse; width: 100%; table-layout: fixed; }
.rust-traits-grid th { font-family: var(--f-code); font-size: .64rem; font-weight: 600; color: var(--ink-2); padding: 3px 2px; text-align: center; overflow-wrap: anywhere; }
.rust-traits-grid th[scope="row"] { text-align: left; color: var(--ink); }
.rust-traits-grid th:first-child { width: 34%; }
.rust-traits-grid td { padding: 2px; }
.rust-traits-grid button { width: 100%; min-height: 30px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-2); font-family: var(--f-code); font-size: .72rem; }
.rust-traits-grid button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
.rust-traits-grid button.bad { background: var(--pain-bg); border-color: var(--pain); color: var(--pain); }
.rust-traits-fns { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.rust-traits-fns li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; border-left: 3px solid var(--accent); background: var(--surface); padding: 2px 8px; font-family: var(--f-code); font-size: .7rem; }
.rust-traits-fns li span:first-child { overflow-wrap: anywhere; }
.rust-traits-fns li span:last-child { color: var(--ink-2); }
.rust-traits-err { margin: 0; padding: 8px 10px; border: 1px solid var(--pain); background: var(--pain-bg); font-family: var(--f-code); font-size: .76rem; overflow-wrap: anywhere; }
.rust-traits-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-traits-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rust-traits-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rust-traits-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
.rust-traits-cmp { border-collapse: collapse; width: 100%; font-size: .84rem; }
.rust-traits-cmp th, .rust-traits-cmp td { border-bottom: 1px solid var(--line); padding: 4px 6px; text-align: left; }
.rust-traits-cmp tr.on td { font-weight: 700; }
.rust-traits-fresh { animation: pg-hop .3s var(--ease) both; }
@media (prefers-reduced-motion: reduce) { .rust-traits-fresh { animation: none; } }
`;

const NAME: Record<Design, string> = { generic: "Generic", mixed: "Generic event, dyn sink", dyn: "All dyn" };
const signature = (d: Design, bound: boolean) => {
  const e = bound ? "E: Event" : "E";
  if (d === "generic") return `fn export<${e}, S: Sink>(events: &[E], sink: &mut S)`;
  if (d === "mixed") return `fn export<${e}>(events: &[E], sink: &mut dyn Sink)`;
  return "fn export(events: &[&dyn Event], sink: &mut dyn Sink)";
};
const n = (x: number) => x.toLocaleString("en-US");

const GUESSES: { value: Guess; label: string }[] = [
  { value: "one", label: "1: it is one function" },
  { value: "sum", label: "7: one per type" },
  { value: "product", label: "12: one per pair" },
];

function Result({ st }: { st: State }) {
  const b = current(st);
  if (b.error || st.calls.length < 4) return null;
  const rows = DESIGNS.map((d) => ({ d, b: build(st.calls, d, true, st.legacyImpl) }));
  const [g, m] = [rows[0].b, rows[1].b];
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your {st.calls.length} calls under three signatures</span>
      <table className="rust-traits-cmp">
        <thead><tr><th>Signature</th><th>Functions</th><th>Lines compiled</th><th>Lookups per batch</th></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.d} className={r.d === st.design ? "on" : ""}><td>{NAME[r.d]}</td><td>{r.b.fns.length}</td><td>{r.b.lines}</td><td>{n(r.b.lookups)}</td></tr>)}
        </tbody>
      </table>
      <p>
        Fully generic, your {st.calls.length} calls ask the compiler for {g.fns.length} copies and {g.lines} lines. With a dyn sink
        it compiles {m.fns.length} functions and {m.lines} lines, and pays {m.lookups} lookups for a batch of {n(BATCH)} events.
      </p>
      <p className="pg-takeaway">
        Generic parameters multiply copies. A dyn parameter costs one lookup per call instead. Keep the generic where the
        call runs once per event, and use dyn where it runs once per batch.
      </p>
    </div>
  );
}

export default function RustTraits() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const b = current(st);
  return (
    <PgFrame title="Count the copies" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        <code>export</code> encodes a batch of events and sends it to a sink. <b>Each cell you click is a call</b> somewhere in the
        program. Watch what the compiler has to produce for it.
      </p>

      <PgPredict<Guess>
        question="export is generic over the event and the sink. The program exports 3 event types to 4 sinks, 12 calls in all. How many copies of export does the compiler make?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="One copy for each combination of types that is used, so 3 times 4. A fifth sink would add three more. Now change the signature and see which copies go away."
      />

      <div className="pg-card">
        <span className="label">The function</span>
        <PgChoice<Design> label="Signature" value={st.design} options={DESIGNS.map((d) => ({ value: d, label: NAME[d] }))} onChange={(design) => dispatch({ type: "design", design })} />
        <div className="pgc">
          <div className={"pgc-line head" + (b.error?.where === "function" ? " bad" : "")}><code>{signature(st.design, st.bound)}</code></div>
          <div className={"pgc-line" + (b.error?.where === "function" ? " bad" : "")}><code>{"    for e in events { e.encode(&mut batch); }   // once per event"}</code></div>
          <div className="pgc-line"><code>{(st.design === "mixed" ? "    send(&batch, sink)" : "    sink.write(&batch), sink.flush(), retry") + "   // once per batch"}</code></div>
        </div>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "toggleBound" })} disabled={st.design === "dyn"} title="The bound promises that E has encode">{st.bound ? "Delete" : "Restore"} the bound : Event</PgButton>
          <PgButton onClick={() => dispatch({ type: "toggleImpl" })}>{st.legacyImpl ? "Delete" : "Write"} impl Event for LegacyRow</PgButton>
        </div>
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Calls in the program</span>
          <table className="rust-traits-grid">
            <thead><tr><th scope="col">event</th>{SINKS.map((s) => <th key={s} scope="col">{s}</th>)}</tr></thead>
            <tbody>
              {EVENTS.map((e) => (
                <tr key={e}>
                  <th scope="row">{e}</th>
                  {SINKS.map((s) => {
                    const on = st.calls.includes(pair(e, s));
                    const bad = on && e === "LegacyRow" && !st.legacyImpl;
                    return (
                      <td key={s}>
                        <button aria-pressed={on} className={bad ? "bad" : ""} onClick={() => dispatch({ type: "toggleCall", event: e, sink: s })}
                          aria-label={`${on ? "Remove" : "Add"} the call that exports ${e} to ${s}`}>{bad ? "✕" : on ? "call" : "+"}</button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div><PgButton primary onClick={() => dispatch({ type: "wireAll" })}>Export 3 events to all 4 sinks</PgButton></div>
        </div>

        <div className="pg-card" aria-live="polite">
          <span className="label">Compiled functions</span>
          {b.error
            ? <p className="rust-traits-err">{b.error.text}</p>
            : b.fns.length === 0
              ? <p className="pg-empty">{st.design === "generic" ? "No calls, so no copies. A generic that is never used produces no machine code." : "No calls yet."}</p>
              : <ul className="rust-traits-fns">
                  {b.fns.map((f) => <li key={f.name} className={reduced ? "" : "rust-traits-fresh"}><span>{f.name}</span><span>{f.lines} lines</span></li>)}
                </ul>}
          <dl className="pg-stats">
            <div><dt>Calls</dt><dd>{st.calls.length}</dd></div>
            <div className={b.error ? "bad" : ""}><dt>Functions</dt><dd>{b.error ? "error" : b.fns.length}</dd></div>
            <div><dt>Lines</dt><dd>{b.lines}</dd></div>
            <div><dt>Lookups</dt><dd>{n(b.lookups)}</dd></div>
          </dl>
          <p className="pg-note">Lookups are for one batch of {n(BATCH)} events. The optimiser may later inline or merge copies.</p>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rust-traits-goals">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}
        </ul>
      </div>

      <Result st={st} />

      <PgSources links={[
        { title: "The Rust Book, chapter 10.1", href: "https://doc.rust-lang.org/book/ch10-01-syntax.html" },
        { title: "Monomorphization in the rustc dev guide", href: "https://rustc-dev-guide.rust-lang.org/backend/monomorph.html" },
      ]} />
    </PgFrame>
  );
}
