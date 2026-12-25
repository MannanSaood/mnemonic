"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  EVENTS, FIXES, busy, callsPerEvent, capacity, idle, init, lateMs, sorted, step, table, trace,
  type Call, type Fix, type Guess, type State, type Step,
} from "./model";

const FIX: Record<Fix, string> = {
  prefetch: "Take 100 events per read", secret: "Read the secret once", reuse: "Keep the connection", fsync: "No fsync for the access log",
};
const GUESSES: { value: Guess; label: string }[] = [
  { value: "slow", label: "The network is slow" },
  { value: "idle", label: "The relay has little to do" },
  { value: "often", label: "It calls epoll_wait too often" },
];
const num = (n: number) => (n >= 1000 ? Math.round(n).toLocaleString("en") : n >= 10 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, ""));
const dur = (us: number) => (us >= 1000 ? `${(us / 1000).toFixed(1)} ms` : us < 1 ? "under 1 µs" : `${Math.round(us)} µs`);
const tone = (s: Step) => (s.call === null ? "own" : s.call === "fsync" ? "disk" : s.call === "epoll_wait" ? "net" : "short");

function Strip({ st }: { st: State }) {
  const steps = trace(st.fixes), free = idle(st.fixes, st.rate), total = busy(st.fixes) + free;
  return (
    <>
      <div className="psca-strip" role="img" aria-label={`One event: ${dur(busy(st.fixes))} of work and ${dur(free)} with nothing to do`}>
        {steps.map((s, i) => <i key={i} className={`psca-${tone(s)}`} style={{ width: `${(100 * s.us) / total}%` }} />)}
        {free > 0 && <i className="psca-free" style={{ width: `${(100 * free) / total}%` }}><span>no event</span></i>}
      </div>
      <ol className="psca-trace">
        {steps.map((s, i) => (
          <li key={i} className={s.call !== null && s.call === st.row ? "hit" : ""}>
            <code>{s.call ?? "your code"}</code><span>{s.n < 1 ? "every 100th event: " : ""}{s.why}</span><b>{dur(s.us)}</b>
          </li>
        ))}
        {free > 0 && <li className={"free" + (st.row === "epoll_wait" ? " hit" : "")}><code>epoll_wait</code><span>wait until there is a next event</span><b>{dur(free)}</b></li>}
      </ol>
    </>
  );
}

function rowNote(st: State, call: Call): string {
  const r = table(st.fixes, st.rate).find((x) => x.call === call)!;
  const uses = trace(st.fixes).filter((s) => s.call === call);
  const what = `${uses.length} use${uses.length > 1 ? "s" : ""} per event: ${uses.map((u) => u.why).join("; ")}.`;
  if (r.idleMs > 0) return `${Math.round((100 * r.idleMs) / r.ms)}% of this row is waiting for the next event, and no event is late because of it. ${what}`;
  return what;
}

export default function SyscallTablePlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const rows = sorted(table(st.fixes, st.rate), st.sort);
  const all = rows.reduce((a, r) => a + r.ms, 0);
  const cap = capacity(st.fixes), ok = cap >= st.rate, late = lateMs(st.fixes, st.rate);
  const has = (f: Fix) => st.fixes.includes(f);

  return (
    <PgFrame title="Read the syscall table" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A relay takes events from a queue, <b>one at a time and in order</b>. It signs each one, forwards it and logs it. Today it gets
        50 events a second. Next month it will get <b>200</b>. Here is what it asked the kernel for during {EVENTS.toLocaleString("en")} events.
      </p>

      <PgPredict<Guess>
        question="At 50 events a second, epoll_wait is at the top of the table by a wide margin. What does that tell you?"
        options={GUESSES} value={st.guess} onChange={(v) => dispatch({ type: "guess", value: v })}
        revealed={st.traced} answer="idle"
        explain="Each event keeps the relay busy for 6.7 ms, and the next one comes after 20 ms. In between it sleeps in epoll_wait. A quiet program always has its waiting call at the top."
      />

      <div className="pg-card">
        <div className="psca-line">
          <PgChoice label="Load" value={String(st.rate)} onChange={(v) => dispatch({ type: "rate", value: v === "200" ? 200 : 50 })}
            options={[{ value: "50", label: "50 events a second" }, { value: "200", label: "200 events a second" }]} />
          <PgChoice label="Sort" value={st.sort} onChange={(v) => dispatch({ type: "sort", value: v })}
            options={[{ value: "time", label: "Sort by time" }, { value: "calls", label: "Sort by calls" }]} />
        </div>
        <div className="psca-head" aria-hidden="true"><span>call</span><span>share of time</span><span>calls</span><span>per event</span></div>
        <div className="psca-table">
          {rows.map((r) => (
            <button key={r.call} className={"psca-tr" + (st.row === r.call ? " on" : "")} aria-pressed={st.row === r.call}
              aria-label={`${r.call}: ${num(r.ms)} ms, ${num(r.calls)} calls`} onClick={() => dispatch({ type: "row", value: r.call })}>
              <code>{r.call}</code>
              <span className="psca-bar">
                <i className="psca-real" style={{ width: `${(100 * (r.ms - (st.traced ? r.idleMs : 0))) / all}%` }} />
                {st.traced && r.idleMs > 0 && <i className="psca-free" style={{ width: `${(100 * r.idleMs) / all}%` }} />}
                <em>{num(r.ms)} ms</em>
              </span>
              <b>{num(r.calls)}</b>
              <b>{num(r.calls / EVENTS)}</b>
            </button>
          ))}
        </div>
        <p className="psca-note" aria-live="polite">{st.row ? <><b>{st.row}. </b>{rowNote(st, st.row)}</> : "Press a row to see what the relay wanted with it."}</p>
        {!st.traced && <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "trace" })}>Follow one event</PgButton></div>}
      </div>

      {st.traced && (
        <div className="pg-card">
          <span className="label">One event, call by call</span>
          <Strip st={st} />
        </div>
      )}

      <div className="pg-card">
        <span className="label">Change the code until it can take 200 a second</span>
        <div className="pg-actions">
          {FIXES.map((f) => (
            <button key={f} className={"pg-btn" + (has(f) ? " primary" : "")} aria-pressed={has(f)} onClick={() => dispatch({ type: "fix", value: f })}>{FIX[f]}</button>
          ))}
        </div>
        <dl className="pg-stats">
          <div><dt>Calls per event</dt><dd>{num(callsPerEvent(st.fixes))}</dd></div>
          <div><dt>Time per event</dt><dd>{dur(busy(st.fixes))}</dd></div>
          <div className={cap < 200 ? "bad" : ""}><dt>Most it can do</dt><dd>{Math.floor(cap)} a second</dd></div>
          <div className={ok ? "" : "bad"}><dt>Last event is late by</dt><dd>{ok ? "0 s" : `${(late / 1000).toFixed(1)} s`}</dd></div>
        </dl>
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">Your relay</span>
        <p>
          {st.fixes.length === 0
            ? `You have not changed the code. It makes ${callsPerEvent([])} calls per event and can do ${Math.floor(capacity([]))} events a second.`
            : `Your ${st.fixes.length} change${st.fixes.length > 1 ? "s" : ""} took the calls per event from ${callsPerEvent([])} to ${num(callsPerEvent(st.fixes))}, and the limit from ${Math.floor(capacity([]))} to ${Math.floor(cap)} events a second. ${cap >= 200 ? "That is enough for next month." : "Next month needs 200."}`}
        </p>
        <p className="pg-takeaway">
          {has("secret") && !has("fsync") && !has("reuse")
            ? "You removed five calls per event and gained almost nothing. Many calls are not the same as much time. Look for the time that belongs to an event."
            : cap >= 200
              ? "The row that mattered was neither the longest nor the most frequent. It was the longest one that an event had to wait for."
              : "Divide the table by the number of events. Then ask of each row which line of code wants it, and if an event waits for it."}
        </p>
      </div>

      <PgSources links={[
        { title: "Brendan Gregg, strace Wow Much Syscall", href: "https://www.brendangregg.com/blog/2014-05-11/strace-wow-much-syscall.html" },
        { title: "Julia Evans, How to spy on your programs with strace", href: "https://jvns.ca/strace-zine-v3.pdf" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.psca-line { display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; }
.psca-head, .psca-tr { display: grid; grid-template-columns: 6.8em minmax(0, 1fr) 4em 4.6em; gap: 8px; align-items: center; width: 100%; }
.psca-head { font-family: var(--f-code); font-size: .62rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); padding: 0 8px; }
.psca-head span:nth-child(n+3) { text-align: right; }
.psca-table { display: grid; gap: 3px; }
.psca-tr { border: 1px solid var(--line); background: var(--surface); padding: 3px 8px; text-align: left; }
.psca-tr.on { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
.psca-tr code { font-size: .76rem; background: none; padding: 0; }
.psca-tr b { font-family: var(--f-code); font-size: .76rem; text-align: right; font-variant-numeric: tabular-nums; }
.psca-bar { position: relative; display: flex; height: 20px; background: var(--bg); overflow: hidden; }
.psca-bar i { display: block; height: 100%; flex: none; }
.psca-bar em { position: absolute; right: 4px; top: 0; line-height: 20px; font-style: normal; font-family: var(--f-code); font-size: .7rem; color: var(--ink); background: var(--bg); padding: 0 4px; }
.psca-real, .psca-net { background: var(--accent); }
.psca-disk { background: var(--pain); }
.psca-own { background: var(--good); }
.psca-short { background: var(--ink-2); }
.psca-free { background: repeating-linear-gradient(45deg, var(--line) 0 3px, transparent 3px 7px); }
.psca-note { margin: 0; min-height: 3em; }
.psca-strip { display: flex; height: 30px; border: 1px solid var(--line); overflow: hidden; background: var(--surface); }
.psca-strip i { display: block; height: 100%; flex: none; font-style: normal; overflow: hidden; }
.psca-strip span { background: var(--surface); font-family: var(--f-code); font-size: .7rem; padding: 0 5px; margin: 5px; display: inline-block; white-space: nowrap; }
.psca-trace { list-style: none; margin: 0; padding: 0; display: grid; }
.psca-trace li { display: grid; grid-template-columns: 6.8em minmax(0, 1fr) 5.4em; gap: 8px; border-bottom: 1px solid var(--line); padding: 1px 6px; font-size: .92rem; }
.psca-trace li.hit { background: var(--hl); }
.psca-trace code { font-size: .74rem; background: none; padding: 0; align-self: center; }
.psca-trace b { font-family: var(--f-code); font-size: .74rem; text-align: right; align-self: center; white-space: nowrap; }
@media (max-width: 560px) {
  .psca-head, .psca-tr { grid-template-columns: 5.6em minmax(0, 1fr) 3.2em 2.6em; gap: 5px; }
  .psca-head { font-size: .54rem; }
  .psca-trace li { grid-template-columns: 5.6em minmax(0, 1fr) 4.8em; font-size: .86rem; }
}
`;
