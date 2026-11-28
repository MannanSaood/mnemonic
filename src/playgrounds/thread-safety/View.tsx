"use client";
import { useMemo } from "react";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, DEVICE, FULL, LINES, SEATS, TIDS, USER, blocked, canStep, explore, finished, init, loggedOut, overSold, revealed,
  seatsUsed, step, type Explore, type Guess, type Mode, type State, type Tid,
} from "./model";

const CSS = `
.ts-stage { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
@media (max-width: 720px) { .ts-stage { grid-template-columns: 1fr; } }
.ts-th { border: 1px solid var(--line); background: var(--surface); padding: 8px; display: grid; gap: 6px; align-content: start; }
.ts-th.done { border-style: dashed; }
.ts-th.bad { border-color: var(--pain); background: var(--pain-bg); }
.ts-th header { display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap; }
.ts-name { font-family: var(--f-code); font-size: .7rem; letter-spacing: .08em; text-transform: uppercase; font-weight: 700; }
.ts-code { margin: 0; padding: 0; list-style: none; font-family: var(--f-code); font-size: .72rem; display: grid; gap: 2px; }
.ts-code li { padding: 2px 6px; border-left: 3px solid transparent; color: var(--ink-2); overflow-wrap: anywhere; }
.ts-code li.next { border-left-color: var(--accent); background: var(--hl); color: var(--ink); font-weight: 600; }
.ts-code li.wait { border-left-color: var(--pain); background: var(--pain-bg); }
.ts-code li .safe { color: var(--good); font-weight: 400; margin-left: 4px; }
.ts-res { margin: 0; font-family: var(--f-code); font-size: .72rem; color: var(--ink-2); }
.ts-res b { color: var(--ink); }
.ts-res b.bad { color: var(--pain); }
.ts-store { border: 2px solid var(--accent); background: var(--surface); padding: 8px; display: grid; gap: 8px; }
.ts-store.bad { border-color: var(--pain); }
.ts-seats { display: flex; flex-wrap: wrap; gap: 6px; }
.ts-seat { font-family: var(--f-code); font-size: .78rem; border: 1px solid var(--line); background: var(--bg); padding: 4px 8px; display: grid; gap: 1px; min-width: 92px; }
.ts-seat .k { font-size: .6rem; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-2); }
.ts-seat.extra { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
.ts-seat.fresh { animation: pg-hop .3s var(--ease) both; }
.ts-inv { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
@media (max-width: 480px) { .ts-inv { grid-template-columns: 1fr; } }
.ts-lamp { font-size: .86rem; border: 1px solid var(--good); background: var(--good-bg); padding: 4px 8px; }
.ts-lamp.bad { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); font-weight: 600; }
.ts-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ts-trace { display: flex; flex-wrap: wrap; gap: 4px; margin: 0; padding: 0; list-style: none; min-height: 1.6em; }
.ts-trace li { font-family: var(--f-code); font-size: .7rem; border: 1px solid var(--line); padding: 1px 6px; background: var(--surface); }
.ts-runs { width: 100%; border-collapse: collapse; font-size: .85rem; }
.ts-runs th, .ts-runs td { border: 1px solid var(--line); padding: 3px 6px; text-align: right; font-variant-numeric: tabular-nums; }
.ts-runs th:first-child, .ts-runs td:first-child { text-align: left; }
.ts-runs th { font-family: var(--f-code); font-size: .58rem; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); font-weight: 400; }
.ts-runs td.bad { color: var(--pain); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .ts-seat.fresh { animation: none; } }
`;

const MODE_OPTS: { value: Mode; label: string; note: string }[] = [
  { value: "naive", label: "thread-safe calls", note: "get, size and put, each safe on its own" },
  { value: "putIfAbsent", label: "putIfAbsent", note: "The put is an atomic put-if-absent" },
  { value: "lock", label: "one lock", note: "The whole login under one lock" },
  { value: "snapshot", label: "immutable snapshot", note: "Copy, change, compare-and-swap the whole map" },
];
const MODE_NAME: Record<Mode, string> = { naive: "thread-safe calls", putIfAbsent: "putIfAbsent", lock: "one lock", snapshot: "immutable snapshot" };

const GUESSES: { value: Guess; label: string }[] = [
  { value: "never", label: "No: every call is thread-safe" },
  { value: "yes", label: "Yes, in some orders" },
  { value: "bug", label: "Only if the map has a bug" },
];

function ThreadCard({ st, t, onStep, lost }: { st: State; t: Tid; onStep: () => void; lost: boolean }) {
  const th = st.th[t];
  const wait = blocked(st, t);
  const ok = canStep(st, t);
  const safe = st.mode === "naive" || st.mode === "putIfAbsent";
  return (
    <div className={"ts-th" + (th.done ? " done" : "") + (lost ? " bad" : "")}>
      <header>
        <span className="ts-name">{t} · {DEVICE[t]}</span>
        <PgButton primary={ok} onClick={onStep} disabled={!ok}
          title={th.done ? `${t} has returned` : wait ? `${t} waits: ${st.lock} holds the lock` : `Run ${t}'s next line`}>
          {th.done ? "returned" : wait ? `waits for ${st.lock}` : `Step ${t}`}
        </PgButton>
      </header>
      <ol className="ts-code" aria-label={`${t}'s code: login(${USER[t]})`}>
        {LINES[st.mode].map((l, i) => (
          <li key={i} className={!th.done && i === th.pc ? (wait ? "next wait" : "next") : ""}>
            {l}{safe && <span className="safe" title="This call is thread-safe on its own">✓ safe</span>}
          </li>
        ))}
      </ol>
      <p className="ts-res">
        {th.done
          ? <>returned <b className={lost ? "bad" : ""}>{th.result}</b>{lost ? " · no longer stored: logged out" : th.result === FULL ? " · rejected" : ""}</>
          : st.mode === "snapshot" && th.snap ? <>holds snapshot v{th.snapVer}{th.retries ? ` · ${th.retries} retr${th.retries === 1 ? "y" : "ies"}` : ""}</>
          : "running"}
      </p>
    </div>
  );
}

function Store({ st, reduced }: { st: State; reduced: boolean }) {
  const users = Object.keys(st.sessions);
  const os = overSold(st);
  const lo = loggedOut(st);
  return (
    <div className={"ts-store" + (os || lo.length ? " bad" : "")}>
      <span className="label">
        Sessions · {seatsUsed(st)} of {SEATS} seats used{st.mode === "snapshot" ? ` · snapshot v${st.version}` : ""}{st.mode === "lock" ? ` · lock ${st.lock ? `held by ${st.lock}` : "free"}` : ""}
      </span>
      <div className="ts-seats" aria-live="polite">
        {users.map((u, i) => (
          <div key={u + st.sessions[u]} className={"ts-seat" + (i >= SEATS ? " extra" : "") + (u !== "carl" && !reduced ? " fresh" : "")}>
            <span className="k">{i >= SEATS ? "no seat paid for" : `seat ${i + 1}`}</span>
            <span>{u} → {st.sessions[u]}</span>
          </div>
        ))}
      </div>
      <div className="ts-inv">
        <p className={"ts-lamp" + (os ? " bad" : "")}>{os ? `✗ ${seatsUsed(st)} sessions on a ${SEATS}-seat plan` : `✓ at most ${SEATS} seats`}</p>
        <p className={"ts-lamp" + (lo.length ? " bad" : "")}>{lo.length ? `✗ ${lo.map((t) => DEVICE[t]).join(", ")} holds a dead token` : "✓ every token handed out is stored"}</p>
      </div>
    </div>
  );
}

function Runs({ ex }: { ex: Partial<Record<Mode, Explore>> }) {
  const rows = (Object.keys(MODE_NAME) as Mode[]).map((m) => ex[m]).filter((e): e is Explore => !!e);
  if (!rows.length) return <p className="muted">Press Explore every order to count, for the current code, every order the three logins can run in.</p>;
  return (
    <table className="ts-runs">
      <caption className="label" style={{ textAlign: "left" }}>Every possible order, by code</caption>
      <thead><tr><th>Code</th><th>Orders</th><th>Oversold</th><th>Logged out</th><th>Correct</th></tr></thead>
      <tbody>
        {rows.map((e) => (
          <tr key={e.mode}>
            <td>{MODE_NAME[e.mode]}</td>
            <td>{e.orders.toLocaleString("en")}</td>
            <td className={e.overSold ? "bad" : ""}>{e.overSold.toLocaleString("en")}</td>
            <td className={e.loggedOut ? "bad" : ""}>{e.loggedOut.toLocaleString("en")}</td>
            <td>{e.ok.toLocaleString("en")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Result({ st }: { st: State }) {
  const { naive, putIfAbsent: pia, lock, snapshot: snap } = st.explored;
  if (!naive || (!pia && !lock && !snap)) {
    return <p className="muted">{naive ? "Now switch to a fix and explore every order again." : ""}</p>;
  }
  const hand = st.found.overSold + st.found.loggedOut;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your numbers</span>
      <p>
        {hand > 0 ? <>By hand you oversold the plan {st.found.overSold} time{st.found.overSold === 1 ? "" : "s"} and logged a tab out {st.found.loggedOut} time{st.found.loggedOut === 1 ? "" : "s"}. </> : null}
        With every map call thread-safe, {naive.overSold.toLocaleString("en")} of the {naive.orders.toLocaleString("en")} possible orders sold a third seat and {naive.loggedOut.toLocaleString("en")} logged a tab out.
        {pia && <> putIfAbsent brought logouts to {pia.loggedOut} but still oversold in {pia.overSold.toLocaleString("en")} orders.</>}
        {lock && <> One lock left {lock.orders} orders, all correct.</>}
        {snap && <> The immutable snapshot allowed {snap.orders.toLocaleString("en")} orders and broke none, at the cost of {snap.retries.toLocaleString("en")} retries across them.</>}
      </p>
      <p className="pg-takeaway">
        Thread-safe parts do not make a thread-safe class. The seat limit spans the get, the size check and the put, so all
        three must happen as one step: under one lock, or as one compare-and-swap of an immutable value.
      </p>
    </div>
  );
}

export default function ThreadSafety() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const naive = useMemo(() => explore("naive"), []);
  const lost = new Set(loggedOut(st));
  return (
    <PgFrame title="Three logins, two seats" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A workspace pays for {SEATS} seats and carl holds one. ana logs in from two tabs at once and ben from his laptop. Each
        thread runs login(user). <b>Every call on the sessions map is thread-safe. Step the threads in any order and try to
        break the two rules in the box below.</b>
      </p>

      <PgPredict<Guess>
        question={`Every map call is thread-safe. Can the ${SEATS}-seat workspace end up with 3 sessions?`}
        options={GUESSES}
        value={st.guess}
        onChange={(g) => dispatch({ type: "guess", guess: g })}
        revealed={revealed(st)}
        answer={ANSWER}
        explain="If ana's tab and ben both run size() before either runs put(), both see one seat free and both take it. Each call was safe; the gap between the check and the put was not. The same gap between get() and put() lets ana's second tab overwrite her first tab's token."
      />

      <div className="ts-row">
        <span className="label">Code</span>
        <PgChoice<Mode> label="login() implementation" value={st.mode} options={MODE_OPTS} onChange={(m) => dispatch({ type: "mode", mode: m })} />
      </div>

      <div className="ts-stage">
        {TIDS.map((t) => <ThreadCard key={t} st={st} t={t} lost={lost.has(t)} onStep={() => dispatch({ type: "step", t })} />)}
      </div>

      <Store st={st} reduced={reduced} />

      <div className="ts-row">
        <span className="label">Order so far</span>
        <ol className="ts-trace" aria-label="Steps run so far">
          {st.trace.length ? st.trace.map((t, i) => <li key={i}>{t}</li>) : <li>none</li>}
        </ol>
      </div>

      <div className="ts-row">
        <PgButton onClick={() => dispatch({ type: "restart" })}>Start the logins again</PgButton>
        <PgButton onClick={() => naive.firstOverSold && dispatch({ type: "replay", order: naive.firstOverSold })}
          title={`Replay ${naive.firstOverSold?.join(" ")} under the current code`}>Replay an order that oversells</PgButton>
        <PgButton onClick={() => naive.firstLoggedOut && dispatch({ type: "replay", order: naive.firstLoggedOut })}
          title={`Replay ${naive.firstLoggedOut?.join(" ")} under the current code`}>Replay an order that logs out</PgButton>
        <PgButton primary onClick={() => dispatch({ type: "explore" })} title="Count every order the three logins can run in, under this code">Explore every order</PgButton>
        {finished(st) && <span className="muted">all three returned</span>}
      </div>

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">What happened, newest first</span>
          <PgLog entries={st.log} empty="Nothing yet. Step a thread, or replay an order." reduced={reduced} />
        </div>
        <div className="pg-card">
          <span className="label">Compare the fixes</span>
          <Runs ex={st.explored} />
          <dl className="pg-stats">
            <div className={st.found.overSold ? "bad" : ""}><dt>Oversold, by hand</dt><dd>{st.found.overSold}</dd></div>
            <div className={st.found.loggedOut ? "bad" : ""}><dt>Logged out, by hand</dt><dd>{st.found.loggedOut}</dd></div>
          </dl>
          <Result st={st} />
          <p className="pg-note">A model: each step is one call on the shared map, a step never fails part-way, and the replay buttons play an order found under the plain thread-safe calls, so you can watch what each fix does with it.</p>
        </div>
      </div>

      <PgSources links={[
        { title: "The Deadlock Empire", href: "https://deadlockempire.github.io/" },
        { title: "ConcurrentHashMap isn't always enough (DZone)", href: "https://dzone.com/articles/concurrenthashmap-isnt-always-enough" },
      ]} />
    </PgFrame>
  );
}
