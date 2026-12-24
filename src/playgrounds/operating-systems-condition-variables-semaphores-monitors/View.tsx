"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  EVENTS, ORDERS, PACE, VERSIONS, VERSION_LABEL, badOrders, init, step, stuck, wakeCalls,
  type Guess, type Version, type Word,
} from "./model";

const CSS = `
.oscv-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
.oscv-code { list-style: none; margin: 0 0 8px; padding: 0; font-family: var(--f-code); font-size: .82rem; display: grid; gap: 2px; }
.oscv-code li { padding: 4px 8px; border-left: 3px solid transparent; color: var(--ink-2); }
.oscv-code li.on { border-left-color: var(--accent); color: var(--ink); background: var(--surface); }
.oscv-mem { display: grid; gap: 8px; }
.oscv-mem > div { border: 1px solid var(--line); padding: 6px 10px; display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
.oscv-mem b { font-family: var(--f-code); }
.oscv-mem .bad { border: 2px solid var(--pain); }
.oscv-note { min-height: 2.8em; margin: 0; }
.oscv-stuck { color: var(--pain); font-weight: 700; }
.oscv-table { width: 100%; border-collapse: collapse; font-size: .9rem; }
.oscv-table th, .oscv-table td { padding: 4px 6px; border-bottom: 1px solid var(--line); text-align: right; font-variant-numeric: tabular-nums; }
.oscv-table th:first-child, .oscv-table td:first-child { text-align: left; }
.oscv-table .bad { color: var(--pain); font-weight: 700; }
`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "kept", label: "The wake is kept, so it gets up at once" },
  { value: "stuck", label: "It sleeps, and the event waits" },
  { value: "never", label: "The kernel cannot let this happen" },
];
const WORD: Record<Word, string> = { empty: "empty", events: "events", asleep: "asleep" };
const LINES: Record<Version, { writer: [string, string, string]; request: [string, string] }> = {
  blind: { writer: ["look at the word", "sleep()", "take events, ship"], request: ["add event, word = events", "wake()"] },
  compare: { writer: ["look at the word", "sleep if word == empty", "take events, ship"], request: ["add event, word = events", "wake()"] },
  mark: { writer: ["if empty: word = asleep", "sleep if word == asleep", "take events, ship"], request: ["add event, word = events", "if it was asleep: wake()"] },
};

export default function FutexPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const code = LINES[s.version], isStuck = stuck(s);
  const at = { look: 0, sleep: 1, asleep: 1, take: 2 }[s.writer];
  const lost = s.stuckIn.includes("blind"), saved = s.refused.length > 0;
  return (
    <PgFrame title="The gap before sleep" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A writer thread ships audit events and sleeps when there are none. A request thread adds an event and wakes it. You decide which thread runs next. <b>Get an event stuck behind a sleeping writer, then change how it goes to sleep.</b>
      </p>
      <PgPredict<Guess>
        question="The writer looks and finds nothing. Before it is asleep, a request adds an event and calls wake. Then the writer goes to sleep. What happens?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={lost} answer="stuck"
        explain="The wake found nobody asleep, and a wake is not stored. The writer then slept on what it had seen before."
      />
      <div>
        <span className="label">How the writer goes to sleep</span>
        <PgChoice<Version> label="How the writer goes to sleep" value={s.version} onChange={(version) => dispatch({ type: "version", version })} options={VERSIONS.map((v) => ({ value: v, label: VERSION_LABEL[v] }))} />
      </div>
      <div className="oscv-cols">
        <div className="pg-card">
          <span className="label">Writer{s.writer === "asleep" ? ", asleep" : ""}</span>
          <ol className="oscv-code">{code.writer.map((l, i) => <li key={i} className={i === at && s.writer !== "asleep" ? "on" : ""} aria-current={i === at ? "step" : undefined}>{l}</li>)}</ol>
          <PgButton primary onClick={() => dispatch({ type: "step", who: "writer" })} disabled={s.writer === "asleep"}>Run the writer</PgButton>
        </div>
        <div className="pg-card">
          <span className="label">Request</span>
          <ol className="oscv-code">{code.request.map((l, i) => <li key={i} className={(s.request === "put" ? 0 : 1) === i ? "on" : ""} aria-current={(s.request === "put" ? 0 : 1) === i ? "step" : undefined}>{l}</li>)}</ol>
          <PgButton primary onClick={() => dispatch({ type: "step", who: "request" })}>Run the request</PgButton>
        </div>
        <div className="pg-card">
          <span className="label">Memory and kernel</span>
          <div className="oscv-mem">
            <div><span>Word</span><b>{WORD[s.word]}</b></div>
            <div className={isStuck ? "bad" : ""}><span>Events waiting</span><b>{s.waiting}</b></div>
            <div><span>Asleep in the kernel</span><b>{s.writer === "asleep" ? "writer" : "nobody"}</b></div>
            <div><span>System calls</span><b>{s.calls}</b></div>
          </div>
        </div>
      </div>
      <p className={"oscv-note" + (isStuck ? " oscv-stuck" : "")} aria-live="polite">
        {isStuck ? "Stuck. An event waits, the writer sleeps, and no wake is on its way. Only the next event can free it." : s.note || "Both threads are at their first line."}
      </p>
      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "bad" })}>Play: look, add, wake, sleep</PgButton>
        <PgButton onClick={() => dispatch({ type: "all" })} disabled={!lost}>Try every order and count calls</PgButton>
      </div>

      {s.tried && (
        <div className="pg-card">
          <span className="label">All {ORDERS.length} orders, and {EVENTS.toLocaleString("en-US")} events</span>
          <table className="oscv-table">
            <thead><tr><th>Version</th><th>Orders that get stuck</th><th>Wake calls, quiet</th><th>Wake calls, busy</th></tr></thead>
            <tbody>{VERSIONS.map((v) => (
              <tr key={v}><td>{VERSION_LABEL[v]}</td><td className={badOrders(v) ? "bad" : ""}>{badOrders(v)} of {ORDERS.length}</td><td>{wakeCalls(v, "quiet").toLocaleString("en-US")}</td><td>{wakeCalls(v, "busy").toLocaleString("en-US")}</td></tr>
            ))}</tbody>
          </table>
          <p className="pg-note">Quiet is {PACE.quiet.label}, busy is {PACE.busy.label}. Shipping a batch takes 50 µs in this model.</p>
        </div>
      )}

      {lost && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>
            With <b>Just sleep</b> you left an event behind a sleeping writer.{" "}
            {saved ? <>With <b>{VERSION_LABEL[s.refused[s.refused.length - 1]]}</b> the kernel refused the sleep, and the writer looked again.</> : <>Now choose <b>Sleep if unchanged</b> and play the same order.</>}
          </p>
          {saved && <p className="pg-takeaway">
            A wake is not stored, so the word has to say that something happened. The kernel checks the word and queues the thread as one step.
            {s.tried ? ` With a mark in the word, ${EVENTS.toLocaleString("en-US")} busy events need ${wakeCalls("mark", "busy")} wake call instead of ${EVENTS.toLocaleString("en-US")}.` : " Now try every order."}
          </p>}
        </div>
      )}
      <PgSources links={[
        { title: "Eli Bendersky, Basics of futexes", href: "https://eli.thegreenplace.net/2018/basics-of-futexes/" },
        { title: "the comment in the kernel's futex code", href: "https://github.com/torvalds/linux/blob/master/kernel/futex/waitwake.c" },
      ]} />
    </PgFrame>
  );
}
