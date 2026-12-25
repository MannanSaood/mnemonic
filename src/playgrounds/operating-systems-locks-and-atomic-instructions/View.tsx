"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  NAMES, VERSIONS, VERSION_LABEL, canRun, finished, forgotten, init, orders, quietCalls, step,
  type Guess, type Pc, type Version,
} from "./model";

const CSS = `
.oslk-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; }
.oslk-lines { list-style: none; margin: 0; padding: 0; font-family: var(--f-code); font-size: .8rem; display: grid; gap: 2px; }
.oslk-lines li { padding: 3px 8px; border-left: 3px solid transparent; color: var(--ink-2); }
.oslk-lines li.oslk-on { border-left-color: var(--accent); color: var(--ink); background: var(--surface); }
.oslk-asleep { opacity: .75; border-style: dashed; }
.oslk-lost { border: 2px solid var(--pain); opacity: 1; }
.oslk-mem { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; }
.oslk-mem > div { border: 1px solid var(--line); background: var(--bg); padding: 6px 10px; display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
.oslk-mem b { font-family: var(--f-code); font-size: 1.05rem; }
.oslk-note { min-height: 2.8em; margin: 0; }
.oslk-bad { color: var(--pain); font-weight: 700; }
.oslk-table { width: 100%; border-collapse: collapse; font-size: .88rem; }
.oslk-table th, .oslk-table td { padding: 4px 6px; border-bottom: 1px solid var(--line); text-align: right; font-variant-numeric: tabular-nums; }
.oslk-table th:first-child, .oslk-table td:first-child { text-align: left; }
`;
const GUESSES: { value: Guess; label: string }[] = [
  { value: "queue", label: "It is next in the queue, so the kernel wakes it" },
  { value: "notice", label: "It notices that the lock is free" },
  { value: "forgotten", label: "It sleeps on, beside a free lock" },
];
const STATUS: Record<Pc, string> = { try: "wants the lock", mark: "wants the lock", sleep: "about to sleep", asleep: "asleep", unlock: "has the lock", wake: "calls the kernel", done: "finished" };
const LINES: Record<Version, [Pc[], string][]> = {
  restart: [[["try"], "if word is 0: write 1"], [["mark"], "else swap in 2"], [["sleep", "asleep"], "sleep if word is 2"], [["unlock"], "work, then write 0"], [["wake"], "it was 2: wake one"]],
  keep: [[["try"], "if word is 0: write 1"], [["mark"], "else swap in 2"], [["sleep", "asleep"], "sleep if word is 2"], [["unlock"], "work, then write 0"], [["wake"], "it was 2: wake one"]],
  always: [[["try"], "if word is 0: write 1"], [["sleep", "asleep"], "sleep if word is 1"], [["unlock"], "work, then write 0"], [["wake"], "wake one"]],
};
const share = (v: Version) => { const o = orders(v); return `${o.bad} of ${o.all.toLocaleString("en-US")}`; };

export default function LockWordPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const lost = forgotten(s), over = finished(s);
  const seen = s.forgotIn.length > 0, fixed = s.finishedIn.includes("keep");
  const nothing = s.pc.every((p) => p === "try") && s.calls === 0;
  return (
    <PgFrame title="The number that knows" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        Three threads want one lock. The lock is a number: 0 is free, 1 is taken, 2 is taken and somebody sleeps. You decide which thread runs next. <b>Let all three finish, or leave one asleep for ever.</b>
      </p>
      <PgPredict<Guess>
        question="A has the lock, B and C sleep. A frees it and wakes B. B writes 1, works, writes 0 and finds that 1. What happens to C?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={seen} answer="forgotten"
        explain="The 1 told B that nobody sleeps, so B made no call. The kernel has C in a queue, and it does not know that the queue belongs to a lock."
      />
      <div>
        <span className="label">What the lock does</span>
        <PgChoice<Version> label="What the lock does" value={s.version} onChange={(version) => dispatch({ type: "version", version })} options={VERSIONS.map((v) => ({ value: v, label: VERSION_LABEL[v] }))} />
      </div>
      <div className="oslk-mem">
        <div><span>Number</span><b>{s.word}</b></div>
        <div><span>Kernel queue</span><b>{s.queue.map((q) => NAMES[q]).join(" ") || "empty"}</b></div>
        <div><span>System calls</span><b>{s.calls}</b></div>
      </div>
      <div className="oslk-cols">
        {NAMES.map((name, i) => (
          <div key={name} className={"pg-card" + (s.pc[i] === "asleep" ? ` oslk-asleep${lost ? " oslk-lost" : ""}` : "")}>
            <span className="label">{name}, {STATUS[s.pc[i]]}</span>
            <ol className="oslk-lines">
              {LINES[s.version].map(([pcs, text]) => <li key={text} className={pcs.includes(s.pc[i]) ? "oslk-on" : ""} aria-current={pcs.includes(s.pc[i]) ? "step" : undefined}>{text}</li>)}
            </ol>
            <PgButton primary onClick={() => dispatch({ type: "step", who: i })} disabled={!canRun(s, i)}>Run {name}</PgButton>
          </div>
        ))}
      </div>
      <p className={"oslk-note" + (lost ? " oslk-bad" : "")} aria-live="polite">
        {lost ? `The lock is free, and ${s.queue.map((q) => NAMES[q]).join(" and ")} will sleep for ever. Nobody is left who would call the kernel.`
          : over ? `All three are done, with ${s.calls} system calls.${s.empty ? ` ${s.empty} of them found nobody.` : ""}`
          : s.note || "All three threads are at their first line."}
      </p>
      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "setup" })}>{nothing ? "Play: A takes it, B and C go to sleep" : "Start again with B and C asleep"}</PgButton>
        <PgButton onClick={() => dispatch({ type: "count" })} disabled={!seen}>Try every order</PgButton>
      </div>

      {s.counted && (
        <div className="pg-card">
          <span className="label">Every order of three threads</span>
          <table className="oslk-table">
            <thead><tr><th>Lock</th><th>Orders that forget a thread</th><th>Calls for 1,000 uses, one thread</th></tr></thead>
            <tbody>{VERSIONS.map((v) => (
              <tr key={v}><td>{VERSION_LABEL[v]}</td><td className={orders(v).bad ? "oslk-bad" : ""}>{share(v)}</td><td>{quietCalls(v, 1000).toLocaleString("en-US")}</td></tr>
            ))}</tbody>
          </table>
          <p className="pg-note">So few bad orders are easy to miss in a test. On a real machine some orders are also far more likely than others.</p>
        </div>
      )}

      {seen && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result</span>
          <p>
            You left a thread asleep beside a free lock, because the woken thread wrote 1.{" "}
            {fixed ? <>When it wrote 2, all three finished with {s.calledFor.keep} system calls.</> : <>Now choose <b>{VERSION_LABEL.keep}</b>, start with B and C asleep, and let all three finish.</>}
          </p>
          {fixed && <p className="pg-takeaway">
            The kernel can put a thread to sleep and wake it, but only the number says that somebody sleeps. A woken thread cannot see the others, so it keeps the 2 and risks one call for nothing.
          </p>}
        </div>
      )}
      <PgSources links={[
        { title: "Ulrich Drepper, Futexes Are Tricky", href: "https://www.akkadia.org/drepper/futex.pdf" },
        { title: "Mara Bos, Rust Atomics and Locks, chapter 9", href: "https://marabos.nl/atomics/building-locks.html" },
      ]} />
    </PgFrame>
  );
}
