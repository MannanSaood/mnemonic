"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, CHALLENGES, HASHES, MAX_EVENTS, UNITS, init, simulate, step, type Block, type Find, type Guess, type Hold, type Room } from "./model";

const CSS = `
.rust-collections-b { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; }
.rust-collections-b.live { border-color: var(--accent); }
.rust-collections-b.old { border-style: dashed; }
.rust-collections-b.hit { border-color: var(--pain); background: var(--pain-bg); }
.rust-collections-b > b { font-family: var(--f-code); font-size: .74rem; }
.rust-collections-b ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); }
.rust-collections-b li { border: 1px solid var(--line); background: var(--bg); padding: 4px 6px; font-family: var(--f-code); font-size: .72rem; min-height: 2.9em; }
.rust-collections-b li.free { border-style: dashed; opacity: .55; }
.rust-collections-b li.held { outline: 2px solid var(--accent); }
.rust-collections-b.hit li.held { outline-color: var(--pain); }
.rust-collections-b li span { display: block; color: var(--ink-2); }
.rust-collections-new { animation: pg-hop .3s var(--ease) both; }
.rust-collections-err { border-left: 3px solid var(--pain); background: var(--pain-bg); padding: 8px 10px; font-size: .88rem; }
.rust-collections-err p { margin: 0; overflow-wrap: anywhere; }
.rust-collections-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-collections-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rust-collections-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rust-collections-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .rust-collections-new { animation: none; } }
`;

const HOLD: { value: Hold; label: string }[] = [
  { value: "raw", label: "a reference, nobody checks" }, { value: "checked", label: "a reference, with rustc" }, { value: "index", label: "its slot number, 0" },
];
const FIND: { value: Find; label: string }[] = [
  { value: "contains", label: "contains_key, insert, index" }, { value: "get", label: "get, then insert" }, { value: "entry", label: "entry" },
];
const ROOM: { value: Room; label: string }[] = [{ value: "full", label: "4 slots, all used" }, { value: "spare", label: "8 slots, 4 used" }];
const pl = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function BlockView({ b, live, target, fresh }: { b: Block; live: boolean; target: boolean; fresh: boolean }) {
  return (
    <div className={`rust-collections-b ${live ? "live" : "old"}${target && !live ? " hit" : ""}${fresh ? " rust-collections-new" : ""}`}>
      <b>{b.name}, {live ? `in use: length ${b.counters.length}, capacity ${b.cap}` : `freed${target ? ". The reference still points here" : ""}`}</b>
      <ol>
        {b.counters.map((c, i) => <li key={c.who} className={i === 0 && target ? "held" : ""}><span>{i}: {c.who}</span>{c.units}</li>)}
        {live && Array.from({ length: b.cap - b.counters.length }, (_, i) => <li key={`f${i}`} className="free"><span>free</span></li>)}
      </ol>
    </div>
  );
}

export default function RustCollections() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const run = simulate(st);
  const full = st.events.length >= MAX_EVENTS;
  const other = simulate({ ...st, hold: "index" });
  return (
    <PgFrame title="A full Vec moves house" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A meter keeps one counter per customer in a <code>Vec&lt;u64&gt;</code>. Counter 0 collects events that name no customer, and
        the loop keeps hold of it. Send events of {UNITS} units. <b>Watch where counter 0 is after a new customer arrives.</b>
      </p>

      <PgPredict<Guess>
        question="The Vec has 4 slots, all used. You hold a reference to counter 0, and a new customer is pushed. If nothing stopped you, where would the reference point?"
        options={[{ value: "new", label: "To counter 0, wherever it is now" }, { value: "old", label: "To the old block, already freed" }, { value: "none", label: "Nothing moves" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="A reference is an address. The push copied the counters to a bigger block and freed the old one, and the address did not change. rustc refuses this program."
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Send an event</span>
          <div className="pg-actions">
            <PgButton primary disabled={full} onClick={() => dispatch({ type: "fresh" })}>New customer</PgButton>
            <PgButton disabled={full} onClick={() => dispatch({ type: "anon" })}>No customer</PgButton>
            <PgButton disabled={full} onClick={() => dispatch({ type: "known" })}>Known customer</PgButton>
            <PgButton disabled={!st.events.length} onClick={() => dispatch({ type: "undo" })}>Undo</PgButton>
          </div>
          <p className="pg-note">{st.events.length ? st.events.map((e) => e.customer ?? "none").join(", ") : "No events yet."}{full ? ". The batch is full." : ""}</p>
        </div>
        <div className="pg-card">
          <span className="label">The loop holds counter 0 as</span>
          <PgChoice<Hold> label="How the loop holds counter 0" value={st.hold} options={HOLD} onChange={(hold) => dispatch({ type: "hold", hold })} />
          <span className="label">The Vec starts with</span>
          <PgChoice<Room> label="Starting capacity" value={st.room} options={ROOM} onChange={(room) => dispatch({ type: "room", room })} />
        </div>
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">Memory</span>
        {run.compiles ? (
          <>
            {run.old.map((b) => <BlockView key={b.name} b={b} live={false} target={run.target === b.name} fresh={false} />)}
            <BlockView key={run.live.name} b={run.live} live target={run.target === run.live.name} fresh={run.moves > 0 && !reduced} />
            <p className="pg-note">
              {run.lost > 0 ? `Counter 0 shows ${run.live.counters[0].units}. It should show ${run.sent0}. The other ${run.lost} units were written to memory that the Vec gave back.`
                : run.target && run.old.some((b) => b.name === run.target) ? "The Vec moved. Now send an event with no customer."
                : run.target && run.pushes > 0 ? "There was room, so nothing moved, and the reference happens to be right."
                : run.moves > 0 ? `The Vec moved, and slot 0 is still counter 0. It shows ${run.live.counters[0].units}, as it should.`
                : "Nothing has moved yet."}
            </p>
          </>
        ) : (
          <div className="rust-collections-err">
            <p><b>error[E0499]: cannot borrow `self.units` as mutable more than once at a time</b></p>
            <p>The loop still needs the reference when it calls push. push takes &amp;mut self, and rustc goes by that. {st.room === "spare" ? "It does not look at the capacity, so the free slots do not help." : "It does not wait to see whether the Vec is full."} No event was processed.</p>
          </div>
        )}
      </div>

      <div className="pg-card">
        <span className="label">The map from customer to slot</span>
        <PgChoice<Find> label="How the slot is found" value={st.find} options={FIND} onChange={(find) => dispatch({ type: "find", find })} />
        <p className="pg-note" aria-live="polite">
          Each known customer costs {pl(HASHES[st.find][0], "lookup")}, each new one {HASHES[st.find][1]}. Your events: {pl(other.hashes[st.find], "lookup")}{st.find === "entry" ? `, against ${other.hashes.contains} with contains_key.` : `, against ${other.hashes.entry} with entry.`}
        </p>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rust-collections-goals">{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      {other.pushes > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>
            Your {pl(st.events.length, "event")} added {pl(other.pushes, "customer")}. The Vec {other.moves ? `moved ${pl(other.moves, "time")} and copied ${pl(other.copied, "counter")}` : "did not move"}.{" "}
            A reference kept across that would have lost {simulate({ ...st, hold: "raw" }).lost} units. A slot number loses 0.
          </p>
          <p className="pg-takeaway">
            A push may move everything in the Vec, so no reference into it may live across one. Keep the slot number and look again.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Aquascope", href: "https://cel.cs.brown.edu/aquascope/" },
        { title: "RustViz", href: "https://github.com/fplab/rustviz" },
      ]} />
    </PgFrame>
  );
}
