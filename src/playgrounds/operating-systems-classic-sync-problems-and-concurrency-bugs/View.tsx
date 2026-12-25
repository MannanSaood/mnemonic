"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  BUGS, SIDES, TOOLS, TOOL_LABEL, WAIT_NOTE, allowed, count, hasTried, init, orders, over, solved, step, world, wrong,
  type Bug, type Guess, type Tool,
} from "./model";

const CSS = `
.oscb-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; }
.oscb-steps { list-style: none; margin: 0; padding: 0; font-family: var(--f-code); font-size: .82rem; display: grid; gap: 2px; }
.oscb-steps li { padding: 4px 8px; border-left: 3px solid transparent; color: var(--ink-2); }
.oscb-steps li.oscb-next { border-left-color: var(--accent); color: var(--ink); background: var(--surface); }
.oscb-steps li.oscb-done { border-left-color: var(--line); }
.oscb-note { margin: 0; min-height: 2.8em; }
.oscb-bad { color: var(--pain); font-weight: 700; }
.oscb-good { color: var(--good); font-weight: 700; }
.oscb-orders { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px; }
.oscb-order { border: 1px solid var(--line); background: var(--surface); padding: 5px 8px; display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%; }
.oscb-order > span { display: flex; gap: 3px; }
.oscb-order i { font-style: normal; font-family: var(--f-code); font-size: .72rem; width: 1.7em; text-align: center; border: 1px solid var(--line); }
.oscb-order i.oscb-two { background: var(--accent); color: var(--accent-ink); }
.oscb-table { width: 100%; border-collapse: collapse; font-size: .88rem; }
.oscb-table th, .oscb-table td { padding: 5px 6px; border-bottom: 1px solid var(--line); text-align: left; }
`;
const BUG_LABEL: Record<Bug, string> = { export: "The export that never gets ready", credit: "The credit that is used twice" };
const SHOULD: Record<Bug, string> = {
  export: "A starter adds a row for an export, and a worker makes the file and sets the row to ready.",
  credit: "An account has 5 credits. Two requests use one each, so 3 have to be left.",
};
const GUESSES: { value: Guess; label: string }[] = [
  { value: "zero", label: "None" },
  { value: "some", label: "Some of them still go wrong" },
  { value: "all", label: "All of them go wrong" },
];

export default function LockOrWaitPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const w = world(s.bug, s.done), bad = wrong(s.bug, s.done), end = over(s.done);
  const n = [s.done.filter((d) => d === 0).length, s.done.filter((d) => d === 1).length];
  const listed = hasTried(s, s.bug, s.tool), c = count(s.bug, s.tool);
  const revealed = hasTried(s, "export", "lock");
  const memory = s.bug === "export"
    ? `File: ${w.file ? "made" : "not yet"}. Row: ${w.row === "none" ? "not there" : w.row}.`
    : `Credits: ${w.credits}.`;
  return (
    <PgFrame title="Together, or first?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">Two bugs and two tools. A lock makes one side finish before the other may enter. A wait makes one side come second. <b>Find the tool that leaves no bad order, for each bug.</b></p>
      <PgPredict<Guess>
        question="The export below sometimes stays at running for ever. You put a lock round each side, so that they can never mix. How many of the remaining orders go wrong?"
        options={GUESSES} value={s.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={revealed} answer="some"
        explain="Two orders are left, and one is still wrong: the worker takes the lock first, finds no row, and the row is added after that. A lock does not care who comes first."
      />
      <div>
        <span className="label">Bug</span>
        <PgChoice<Bug> label="Bug" value={s.bug} onChange={(bug) => dispatch({ type: "bug", bug })} options={BUGS.map((b) => ({ value: b, label: BUG_LABEL[b] }))} />
        <p className="pg-note">{SHOULD[s.bug]}</p>
      </div>
      <div>
        <span className="label">Tool</span>
        <PgChoice<Tool> label="Tool" value={s.tool} onChange={(tool) => dispatch({ type: "tool", tool })} options={TOOLS.map((t) => ({ value: t, label: TOOL_LABEL[t] }))} />
        {s.tool === "wait" && <p className="pg-note">{WAIT_NOTE[s.bug]}</p>}
      </div>
      <div className="oscb-cols">
        {SIDES[s.bug].map((side, i) => {
          const who = i as 0 | 1, can = allowed(s.bug, s.tool, s.done, who);
          return (
            <div key={side.name} className="pg-card">
              <span className="label">{side.name}{n[i] === 2 ? ", done" : can ? "" : s.tool === "lock" ? ", waits for the lock" : ", waits"}</span>
              <ol className="oscb-steps">{side.steps.map((t, j) => <li key={t} className={j === n[i] ? "oscb-next" : j < n[i] ? "oscb-done" : ""} aria-current={j === n[i] ? "step" : undefined}>{t}</li>)}</ol>
              <PgButton primary onClick={() => dispatch({ type: "step", who })} disabled={!can}>Run {side.name.toLowerCase()}</PgButton>
            </div>
          );
        })}
      </div>
      <p className="oscb-note" aria-live="polite">
        {memory}{" "}
        {end && <span className={bad ? "oscb-bad" : "oscb-good"}>
          {bad ? (s.bug === "export" ? "Wrong. The file is there, and the customer sees running for ever." : "Wrong. Two requests went through and one credit was charged.") : "Right."}
        </span>}
      </p>
      <div className="pg-actions">
        <PgButton onClick={() => dispatch({ type: "again" })} disabled={s.done.length === 0}>Run it again</PgButton>
        <PgButton onClick={() => dispatch({ type: "all" })}>Show every order this tool allows</PgButton>
      </div>

      {listed && (
        <div className="pg-card">
          <span className="label">{c.bad} of {c.all} go wrong. Press one to play it.</span>
          <div className="oscb-orders">
            {orders(s.bug, s.tool).map((o) => (
              <button key={o.join("")} className="oscb-order" onClick={() => dispatch({ type: "show", order: o })} aria-label={`Order ${o.map((x) => SIDES[s.bug][x].name).join(", ")}: ${wrong(s.bug, o) ? "wrong" : "right"}`}>
                <span aria-hidden="true">{o.map((x, i) => <i key={i} className={x ? "oscb-two" : ""}>{s.bug === "export" ? "SW"[x] : x + 1}</i>)}</span>
                <b className={wrong(s.bug, o) ? "oscb-bad" : "oscb-good"}>{wrong(s.bug, o) ? "wrong" : "right"}</b>
              </button>
            ))}
          </div>
        </div>
      )}

      {s.tried.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your result: orders that go wrong</span>
          <table className="oscb-table">
            <thead><tr><th>Tool</th><th>Export</th><th>Credit</th></tr></thead>
            <tbody>{TOOLS.map((t) => (
              <tr key={t}><td>{TOOL_LABEL[t]}</td>{BUGS.map((b) => {
                const k = count(b, t);
                return <td key={b} className={hasTried(s, b, t) ? (k.bad ? "oscb-bad" : "oscb-good") : ""}>{hasTried(s, b, t) ? `${k.bad} of ${k.all}` : "?"}</td>;
              })}</tr>
            ))}</tbody>
          </table>
          {solved(s) ? <p className="pg-takeaway">
            The credit needed two steps to stay together, and the lock did that. The export needed one step to come first, and only the wait did that.
            {hasTried(s, "credit", "wait") && " The wait also cured the credit bug, and it costs too much: request 2 can never run unless request 1 comes."}
          </p> : <p>Fill in the table until each bug has a tool with no bad order.</p>}
        </div>
      )}
      <PgSources links={[
        { title: "Lu, Park, Seo and Zhou, Learning from Mistakes", href: "https://www.cs.columbia.edu/~junfeng/10fa-e6998/papers/concurrency-bugs.pdf" },
        { title: "The Deadlock Empire", href: "https://deadlockempire.github.io/" },
      ]} />
    </PgFrame>
  );
}
