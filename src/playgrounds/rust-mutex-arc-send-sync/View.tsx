"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CHALLENGES, LOGINS, compiles, init, runOf, simulate, step, typeName, verdict,
  type Cell, type Guard, type Guess, type Handle, type LoginMs, type Partner, type Run, type State,
} from "./model";

const CSS = `
.rust-mutex-arc-send-sync-v { border-left: 3px solid var(--good); background: var(--good-bg); padding: 8px 10px; display: grid; gap: 4px; }
.rust-mutex-arc-send-sync-v.no { border-left-color: var(--pain); background: var(--pain-bg); }
.rust-mutex-arc-send-sync-v code { background: none; padding: 0; font-size: .76rem; overflow-wrap: anywhere; }
.rust-mutex-arc-send-sync-v p { margin: 0; font-size: .92rem; }
.rust-mutex-arc-send-sync-tl { display: grid; gap: 6px; }
.rust-mutex-arc-send-sync-row { display: grid; grid-template-columns: 7.5em minmax(0, 1fr) 5.5em; gap: 8px; align-items: center; font-family: var(--f-code); font-size: .7rem; }
.rust-mutex-arc-send-sync-row > span:last-child { text-align: right; font-variant-numeric: tabular-nums; }
.rust-mutex-arc-send-sync-row .late { color: var(--pain); font-weight: 700; }
.rust-mutex-arc-send-sync-bar { position: relative; height: 20px; border: 1px solid var(--line); background: var(--surface); }
.rust-mutex-arc-send-sync-bar i { position: absolute; top: 0; bottom: 0; min-width: 3px; }
.rust-mutex-arc-send-sync-bar .wait, .rust-mutex-arc-send-sync-key .wait { background: repeating-linear-gradient(45deg, var(--pain) 0 2px, var(--pain-bg) 2px 6px); }
.rust-mutex-arc-send-sync-bar .hold, .rust-mutex-arc-send-sync-key .hold { background: var(--accent); }
.rust-mutex-arc-send-sync-bar .login, .rust-mutex-arc-send-sync-key .login { background: var(--bg); border: 1px solid var(--ink-2); }
.rust-mutex-arc-send-sync-bar .locked { background: var(--accent); border: 0; }
.rust-mutex-arc-send-sync-grow { transform-origin: left; animation: rust-mutex-arc-send-sync-grow .5s var(--ease) both; }
@keyframes rust-mutex-arc-send-sync-grow { from { transform: scaleX(0); } }
.rust-mutex-arc-send-sync-key { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .8rem; color: var(--ink-2); }
.rust-mutex-arc-send-sync-key i { display: inline-block; width: 14px; height: 10px; margin-right: 5px; }
.rust-mutex-arc-send-sync-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-mutex-arc-send-sync-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rust-mutex-arc-send-sync-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rust-mutex-arc-send-sync-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (max-width: 560px) { .rust-mutex-arc-send-sync-row { grid-template-columns: minmax(0, 1fr) auto; } .rust-mutex-arc-send-sync-bar { grid-column: 1 / -1; grid-row: 2; } }
@media (prefers-reduced-motion: reduce) { .rust-mutex-arc-send-sync-grow { animation: none; } }
`;

const GUESSES: { value: Guess; label: string }[] = [
  { value: "none", label: "Not at all: its token is cached" },
  { value: "login", label: "Until acme's login is done" },
  { value: "error", label: "It gets an error" },
];
const PARTNERS: Partner[] = ["acme", "birch", "cedar"];

function Timeline({ run, reduced }: { run: Run; reduced: boolean }) {
  const pct = (n: number) => `${(n / run.end) * 100}%`;
  return (
    <div className="rust-mutex-arc-send-sync-tl">
      {run.lanes.map((l) => (
        <div key={l.id} className="rust-mutex-arc-send-sync-row">
          <span>thread {l.id} · {l.partner}</span>
          <div className="rust-mutex-arc-send-sync-bar" role="img" aria-label={`Arrives at ${l.at} ms, waits ${l.waited} ms, done at ${l.end} ms`}>
            {l.segments.map((s, i) => (
              <i key={i} className={`${s.kind}${s.locked ? " locked" : ""}${reduced ? "" : " rust-mutex-arc-send-sync-grow"}`} title={`${s.kind} ${s.to - s.from} ms`}
                style={{ left: pct(s.from), width: pct(s.to - s.from), animationDelay: `${(s.from / run.end) * 500}ms` }} />
            ))}
          </div>
          <span className={l.waited > 0 ? "late" : ""}>wait {l.waited} ms</span>
        </div>
      ))}
      <div className="rust-mutex-arc-send-sync-key">
        <span><i className="wait" />waiting for the lock</span><span><i className="hold" />holding the lock</span><span><i className="login" />login, no lock held</span>
      </div>
    </div>
  );
}

function Result({ st }: { st: State }) {
  if (!st.ran) return null;
  const now = runOf(st);
  const other = simulate(st.guard === "held" ? "short" : "held", st.cached, st.loginMs);
  const [held, short] = st.guard === "held" ? [now, other] : [other, now];
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        With the guard kept to the end, the lock was taken for {held.locked} ms, the longest wait was {held.worst} ms, and there{" "}
        {held.logins === 1 ? "was 1 login" : `were ${held.logins} logins`}. With the guard dropped first: {short.locked} ms, {short.worst} ms and {short.logins}.
      </p>
      {short.logins > held.logins && <p>The extra login is the price. The second acme request looked before the first had stored its token.</p>}
      <p className="pg-takeaway">
        The types decide whether threads may share the map at all. How long the others wait is decided by where the guard
        is dropped, so let it go before anything slow.
      </p>
    </div>
  );
}

export default function RustMutexArcSendSync() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const v = verdict(st.handle, st.cell);
  const ok = compiles(st);
  return (
    <PgFrame title="Share one map between four threads" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Four request threads use one cache of partner tokens. <b>First find types the compiler accepts.</b> Then run the
        threads and see who waits for the lock.
      </p>

      <div className="pg-card">
        <span className="label">1 · The type each thread gets</span>
        <div className="pg-actions">
          <PgChoice<Handle> label="Shared owner" value={st.handle} options={[{ value: "Rc", label: "Rc" }, { value: "Arc", label: "Arc" }]} onChange={(handle) => dispatch({ type: "handle", handle })} />
          <PgChoice<Cell> label="Around the map" value={st.cell} options={[{ value: "plain", label: "just the map" }, { value: "RefCell", label: "RefCell" }, { value: "Mutex", label: "Mutex" }]} onChange={(cell) => dispatch({ type: "cell", cell })} />
        </div>
        <div className={"rust-mutex-arc-send-sync-v" + (v.ok ? "" : " no")} aria-live="polite">
          <code>{v.ok ? `${typeName(st.handle, st.cell)} compiles` : `error[${v.code}]: ${v.error}`}</code>
          <p>{v.why}</p>
        </div>
      </div>

      <PgPredict<Guess>
        question={`Thread 1 finds acme's token expired and logs in, which is slow. Its guard lives to the end of the function. Thread 2 wants birch's token, which is in the cache. How long does thread 2 wait?`}
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="The token is there, but the only way to it is through the lock, and thread 1 has the lock for the whole login. The compiler accepts this: it is slow, and it is safe."
      />

      <div className="pg-card">
        <span className="label">2 · The run</span>
        <PgChoice<Guard> label="When the guard is dropped" value={st.guard} onChange={(guard) => dispatch({ type: "guard", guard })}
          options={[{ value: "held", label: "guard kept through the login" }, { value: "short", label: "guard dropped before the login" }]} />
        <PgChoice label="How long a login takes" value={String(st.loginMs)} onChange={(x) => dispatch({ type: "loginMs", ms: Number(x) as LoginMs })}
          options={LOGINS.map((n) => ({ value: String(n), label: `login ${n} ms` }))} />
        <div className="pg-actions">
          {PARTNERS.map((p) => (
            <PgButton key={p} onClick={() => dispatch({ type: "token", partner: p })} title={`Change ${p}'s token`}>{p}: {st.cached[p] ? "cached" : "expired"}</PgButton>
          ))}
        </div>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "run" })} disabled={!ok || st.ran}>Run the four threads</PgButton>
        </div>
        {st.ran ? <Timeline run={runOf(st)} reduced={reduced} /> : <p className="pg-empty">{ok ? "Ready. They arrive 50 ms apart." : "Nothing to run until the types compile."}</p>}
        <p className="pg-note">Threads get the lock in the order they asked. The real Mutex does not promise an order.</p>
      </div>

      <Result st={st} />

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rust-mutex-arc-send-sync-goals">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}
        </ul>
      </div>

      <PgSources links={[
        { title: "ThreadMentor: visualizing mutex locks", href: "https://pages.mtu.edu/~shene/NSF-3/e-Book/MUTEX/VISUAL/VISUAL-mutex.html" },
        { title: "The Rust Book, chapter 16.3", href: "https://doc.rust-lang.org/book/ch16-03-shared-state.html" },
      ]} />
    </PgFrame>
  );
}
