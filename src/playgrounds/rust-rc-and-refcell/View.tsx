"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CHALLENGES, MAX_SESSIONS, MAX_SUBS, OUTBOX_KIB, init, leaked, step, topicOf,
  type Action, type Back, type Flag, type Guess, type Scope, type Session, type State,
} from "./model";

const CSS = `
.rust-rc-and-refcell-list { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr)); }
.rust-rc-and-refcell-s { border: 1px solid var(--line); background: var(--surface); padding: 8px 10px; display: grid; gap: 6px; align-content: start; min-width: 0; }
.rust-rc-and-refcell-s.leaked { border-color: var(--pain); background: var(--pain-bg); }
.rust-rc-and-refcell-s.freed { border-style: dashed; opacity: .6; }
.rust-rc-and-refcell-s header { display: flex; justify-content: space-between; gap: 8px; font-family: var(--f-code); font-size: .74rem; }
.rust-rc-and-refcell-s header b { color: var(--ink); }
.rust-rc-and-refcell-s.leaked header span { color: var(--pain); font-weight: 700; }
.rust-rc-and-refcell-c { font-family: var(--f-code); font-size: .8rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.rust-rc-and-refcell-refs { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; font-family: var(--f-code); font-size: .7rem; }
.rust-rc-and-refcell-refs li { border-left: 3px solid var(--accent); padding-left: 6px; }
.rust-rc-and-refcell-refs li.weak { border-left-style: dashed; color: var(--ink-2); }
.rust-rc-and-refcell-refs li.gone { border-left-color: var(--line); text-decoration: line-through; color: var(--ink-2); }
.rust-rc-and-refcell-s .pg-btn { padding: 3px 8px; font-size: .78rem; }
.rust-rc-and-refcell-trace { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.rust-rc-and-refcell-trace li { display: grid; grid-template-columns: 6.4em minmax(0, 1fr); gap: 2px 8px; align-items: baseline; border-left: 3px solid var(--line); background: var(--surface); padding: 3px 8px; font-size: .8rem; }
.rust-rc-and-refcell-trace code { background: none; padding: 0; font-size: .72rem; overflow-wrap: anywhere; }
.rust-rc-and-refcell-trace small { grid-column: 2; color: var(--ink-2); font-size: .8rem; }
.rust-rc-and-refcell-flag { font-family: var(--f-code); font-size: .64rem; text-transform: uppercase; letter-spacing: .04em; color: var(--ink-2); }
.rust-rc-and-refcell-trace li.reading, .rust-rc-and-refcell-trace li.writing { border-left-color: var(--accent); }
.rust-rc-and-refcell-trace li.writing .rust-rc-and-refcell-flag { color: var(--ink); font-weight: 700; }
.rust-rc-and-refcell-trace li.panic { border-left-color: var(--pain); background: var(--pain-bg); }
.rust-rc-and-refcell-trace li.panic .rust-rc-and-refcell-flag { color: var(--pain); font-weight: 700; }
.rust-rc-and-refcell-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-rc-and-refcell-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rust-rc-and-refcell-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rust-rc-and-refcell-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
.rust-rc-and-refcell-fresh { animation: pg-hop .3s var(--ease) both; }
@media (prefers-reduced-motion: reduce) { .rust-rc-and-refcell-fresh { animation: none; } }
`;

const FLAG: Record<Flag, string> = { free: "free", reading: "1 reader", writing: "1 writer", panic: "panic" };
const GUESSES: { value: Guess; label: string }[] = [
  { value: "0", label: "0: the client is gone" },
  { value: "1", label: "1" },
  { value: "2", label: "2" },
];
const pl = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

function SessionCard({ s, st, dispatch }: { s: Session; st: State; dispatch: (a: Action) => void }) {
  const n = st.heap[s.id];
  const state = s.open ? "connected" : n.alive ? "leaked" : "freed";
  const act = s.open && !st.down;
  return (
    <div className={"rust-rc-and-refcell-s " + state}>
      <header><b>{s.id}</b><span>{state === "leaked" ? `leaked ${OUTBOX_KIB} KiB` : state}</span></header>
      <span className="rust-rc-and-refcell-c">strong {n.strong} · weak {n.weak}</span>
      <ul className="rust-rc-and-refcell-refs" aria-label={`References to ${s.id}`}>
        <li className={s.open ? "" : "gone"}>table: Rc</li>
        {s.subs.map((x) => <li key={x} className={!st.heap[x].alive ? "gone" : st.back === "weak" ? "weak" : ""}>{topicOf(x)}: {st.back === "rc" ? "Rc" : "Weak"}</li>)}
      </ul>
      {act && (
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "subscribe", id: s.id })} disabled={s.subs.length >= MAX_SUBS}>Subscribe</PgButton>
          <PgButton onClick={() => dispatch({ type: "publish", id: s.id, slow: false })} disabled={s.subs.length === 0}>Publish</PgButton>
          <PgButton onClick={() => dispatch({ type: "publish", id: s.id, slow: true })} disabled={s.subs.length === 0} title="Publish while this client's outbox is full">Publish, client slow</PgButton>
          <PgButton primary onClick={() => dispatch({ type: "disconnect", id: s.id })}>Disconnect</PgButton>
        </div>
      )}
    </div>
  );
}

function Result({ st }: { st: State }) {
  const { rc, weak, held, short } = st.tally;
  const closed = rc.closed + weak.closed, slow = held.slow + short.slow;
  if (closed === 0 && slow === 0) return null;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      {rc.closed > 0 && <p>With Rc back pointers you closed {pl(rc.closed, "session")} and {rc.leaked} stayed in memory, {rc.leaked * OUTBOX_KIB} KiB that nothing can reach.</p>}
      {weak.closed > 0 && <p>With Weak back pointers you closed {pl(weak.closed, "session")} and {weak.leaked} stayed.</p>}
      {held.slow > 0 && <p>Holding borrow_mut through the loop, {pl(held.slow, "publish", "publishes")} to a slow client crashed the worker {pl(held.panics, "time")}.</p>}
      {short.slow > 0 && <p>With the borrow ended first, {pl(short.slow, "publish", "publishes")} to a slow client crashed it {pl(short.panics, "time")}.</p>}
      <p className="pg-takeaway">
        An Rc back to your owner keeps your owner alive, so point back with Weak. A RefCell borrow lasts as long as its
        guard, so let the guard go before you call code that may borrow again.
      </p>
    </div>
  );
}

export default function RustRcAndRefcell() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const lost = leaked(st);
  return (
    <PgFrame title="Who keeps the session alive" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        One worker of a push gateway. The worker&apos;s table owns each session, the session owns its subscriptions, and{" "}
        <b>each subscription points back at its session</b>. Connect, subscribe, publish and disconnect, and watch the counts.
      </p>

      <PgPredict<Guess>
        question="Session 1 has two subscriptions, and each holds an Rc to the session. The client disconnects and the table drops its Rc. What is the session's strong count now?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="It starts at 3: the table and two subscriptions. Dropping the table's Rc leaves 2. Those two are owned by the session itself, so they can only go away after the session does, and it is waiting for them."
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Subscription points back with</span>
          <PgChoice<Back> label="Back pointer" value={st.back} options={[{ value: "rc", label: "Rc<Session>" }, { value: "weak", label: "Weak<Session>" }]} onChange={(back) => dispatch({ type: "back", back })} />
          <span className="label">publish borrows the list</span>
          <PgChoice<Scope> label="Borrow scope in publish" value={st.scope} options={[{ value: "held", label: "for the whole loop" }, { value: "short", label: "to copy it, then loops" }]} onChange={(scope) => dispatch({ type: "scope", scope })} />
          <p className="pg-note">Changing the code restarts the worker with one new session.</p>
        </div>
        <div className="pg-card">
          <span className="label">Worker</span>
          <dl className="pg-stats">
            <div><dt>Connected</dt><dd>{st.sessions.filter((s) => s.open).length}</dd></div>
            <div className={lost.length ? "bad" : ""}><dt>Leaked</dt><dd>{lost.length}</dd></div>
            <div className={lost.length ? "bad" : ""}><dt>Lost</dt><dd>{lost.length * OUTBOX_KIB} KiB</dd></div>
            <div className={st.down ? "bad" : ""}><dt>Status</dt><dd>{st.down ? "crashed" : "up"}</dd></div>
          </dl>
          <div className="pg-actions">
            <PgButton onClick={() => dispatch({ type: "connect" })} disabled={st.down || st.sessions.length >= MAX_SESSIONS}>Connect a client</PgButton>
            <PgButton primary={st.down} onClick={() => dispatch({ type: "restart" })}>Restart the worker</PgButton>
          </div>
        </div>
      </div>

      <div className="rust-rc-and-refcell-list">
        {st.sessions.map((s) => <SessionCard key={s.id} s={s} st={st} dispatch={dispatch} />)}
      </div>

      <div className="pg-card" aria-live="polite">
        <span className="label">{st.trace.length ? "publish, line by line, with the state of the RefCell" : "What just happened"}</span>
        {st.trace.length > 0 ? (
          <ol className="rust-rc-and-refcell-trace">
            {st.trace.map((t, i) => (
              <li key={`${st.tally.held.slow}-${st.tally.short.slow}-${i}`} className={t.flag + (reduced ? "" : " rust-rc-and-refcell-fresh")} style={{ animationDelay: `${i * 70}ms` }}>
                <span className="rust-rc-and-refcell-flag">{FLAG[t.flag]}</span><code>{t.code}</code><small>{t.note}</small>
              </li>
            ))}
          </ol>
        ) : st.log.length > 0 ? (
          <ul className="rust-rc-and-refcell-refs">{st.log.map((l, i) => <li key={i}>{l}</li>)}</ul>
        ) : <p className="pg-empty">Nothing yet. Disconnect session 1, or publish to it.</p>}
        {st.down && <p className="pg-note">The panic ended the worker&apos;s thread, along with every session on it.</p>}
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rust-rc-and-refcell-goals">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}
        </ul>
      </div>

      <Result st={st} />

      <PgSources links={[
        { title: "The Rust Book, chapter 15.6", href: "https://doc.rust-lang.org/book/ch15-06-reference-cycles.html" },
        { title: "The Rust Book with visualisations (Brown University)", href: "https://rust-book.cs.brown.edu/ch15-06-reference-cycles.html" },
      ]} />
    </PgFrame>
  );
}
