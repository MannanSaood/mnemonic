"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, BUTTONS, CHALLENGES, EUROS, HAS, MAX_CALLS, TYPE, code, firstError, init, load, runStatus, step,
  type Guess, type Loader, type Name, type Status,
} from "./model";

const CSS = `
.rust-state-and-typestate-prog { margin: 0; padding: 0; list-style: none; display: grid; gap: 3px; font-family: var(--f-code); font-size: .78rem; }
.rust-state-and-typestate-prog li { display: grid; grid-template-columns: 1.6em minmax(0, 1fr); gap: 6px; border: 1px solid var(--line); background: var(--surface); padding: 4px 8px; overflow-wrap: anywhere; }
.rust-state-and-typestate-prog li.bad { border-color: var(--pain); background: var(--pain-bg); }
.rust-state-and-typestate-prog li span { color: var(--ink-2); }
.rust-state-and-typestate-names { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 170px), 1fr)); }
.rust-state-and-typestate-names > div { border: 1px dashed var(--line); padding: 8px; display: grid; gap: 6px; align-content: start; }
.rust-state-and-typestate-names code { font-size: .72rem; overflow-wrap: anywhere; }
.rust-state-and-typestate-v { border-left: 3px solid var(--line); padding: 6px 10px; font-size: .9rem; }
.rust-state-and-typestate-v.no { border-color: var(--pain); background: var(--pain-bg); }
.rust-state-and-typestate-v.yes { border-color: var(--good); background: var(--good-bg); }
.rust-state-and-typestate-v p { margin: 0; overflow-wrap: anywhere; }
.rust-state-and-typestate-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-state-and-typestate-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rust-state-and-typestate-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rust-state-and-typestate-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
`;

const NAMES: Name[] = ["draft", "approved", "sent"];
const ROWS: { value: Status; label: string }[] = [{ value: "Draft", label: "draft" }, { value: "Approved", label: "approved" }, { value: "Sent", label: "sent" }];
const HOW: { value: Loader; label: string }[] = [{ value: "direct", label: "run.send(..)" }, { value: "match", label: "match run { .. }" }];
const pl = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export default function RustStateAndTypestate() {
  const { state: st, dispatch } = useModel(step, init);
  const err = firstError(st.calls);
  const o = runStatus(st.calls, st.checks);
  const loaded = load(st.row, st.how);
  const full = st.calls.length >= MAX_CALLS;
  const statusBad = o.unapproved > 0 || o.unpaid > 0 || o.stoppedAt !== null;
  return (
    <PgFrame title="A call at the wrong time" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A payout run is drafted, approved by finance, and sent to the bank. Write a program that handles one, line by line. Each line
        you add is a payout of €{EUROS} or a step. <b>Then compare when each design notices a mistake.</b>
      </p>

      <PgPredict<Guess>
        question="With one type per state, the draft has been approved. The name draft is still in your function. What does draft.add(..) do now?"
        options={[{ value: "copy", label: "Adds to the draft only" }, { value: "same", label: "Adds to the approved run" }, { value: "refused", label: "It does not compile" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="approve takes the draft by value, so calling it moves the run out of the name draft. There is one run, and it is in one state."
      />

      <div className="pg-card">
        <span className="label">Write the next line</span>
        <div className="rust-state-and-typestate-names">
          {NAMES.map((n) => (
            <div key={n}>
              <code>{n}: {TYPE[n]}</code>
              <div className="pg-actions">
                {BUTTONS.filter((b) => b.on === n).map((b) => <PgButton key={b.m} disabled={full} onClick={() => dispatch({ type: "call", call: b })} title={HAS[n].includes(b.m) ? "This state has the method" : "This state does not have the method"}>{n}.{b.m}</PgButton>)}
              </div>
            </div>
          ))}
        </div>
        <ol className="rust-state-and-typestate-prog" aria-label="Your program">
          {st.calls.map((c, i) => <li key={i} className={err?.line === i ? "bad" : ""}><span>{i + 1}</span><span style={{ color: "inherit" }}>{code(c)}</span></li>)}
        </ol>
        {st.calls.length === 0 && <p className="pg-empty">An empty program.</p>}
        <div className="pg-actions">
          <PgButton disabled={!st.calls.length} onClick={() => dispatch({ type: "undo" })}>Remove last line</PgButton>
          <PgButton disabled={!st.calls.length} onClick={() => dispatch({ type: "clear" })}>Remove all</PgButton>
        </div>
      </div>

      <div className="pg-grid" aria-live="polite">
        <div className="pg-card">
          <span className="label">One type per state</span>
          {err ? (
            <div className="rust-state-and-typestate-v no">
              <p><b>Line {err.line + 1}, error[{err.code}]: {err.text}</b></p>
              <p>{err.why}</p>
            </div>
          ) : <div className="rust-state-and-typestate-v yes"><p>It compiles. {o.paid > 0 ? `€${o.paid} goes out, all of it approved.` : "Nothing has been sent yet."}</p></div>}
          <p className="pg-note">{err ? "No line ran." : `${pl(st.calls.length, "line")} can run.`}</p>
        </div>
        <div className="pg-card">
          <span className="label">One struct with a status field</span>
          <PgChoice<"some" | "all"> label="Checks" value={st.checks ? "all" : "some"} options={[{ value: "some", label: "add has no check" }, { value: "all", label: "every method checks" }]} onChange={(v) => dispatch({ type: "checks", checks: v === "all" })} />
          <div className={`rust-state-and-typestate-v ${statusBad ? "no" : "yes"}`}>
            <p>
              It compiles, whatever you call. {o.stoppedAt !== null ? <b>Line {o.stoppedAt + 1} returns an error while the program runs.</b> : null}
              {o.unapproved > 0 ? <b> The bank paid €{o.paid}. Finance approved €{o.approved}.</b> : null}
              {o.unpaid > 0 ? <b> €{o.unpaid} was added after the run went out. Nobody will pay it.</b> : null}
              {!statusBad ? (o.paid > 0 ? ` €${o.paid} goes out, all of it approved.` : " Nothing has been sent yet.") : null}
            </p>
          </div>
          <p className="pg-note">{pl(o.ran, "line")} ran. Status: {o.status}. Total: €{o.total}.</p>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Tonight&apos;s run comes from the database</span>
        <p className="pg-note">The compiler cannot know which state is in the row, so it loads as an enum, AnyRun, with a variant for each state.</p>
        <PgChoice<Status> label="What the row says" value={st.row} options={ROWS} onChange={(row) => dispatch({ type: "row", row })} />
        <PgChoice<Loader> label="How the job sends it" value={st.how} options={HOW} onChange={(how) => dispatch({ type: "how", how })} />
        <div aria-live="polite" className={`rust-state-and-typestate-v ${loaded.compiles ? "yes" : "no"}`}><p>{loaded.text}</p></div>
      </div>

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rust-state-and-typestate-goals">{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      {st.done.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>
            Your program has {pl(st.calls.length, "line")}. With a status field, {o.ran} of them ran{o.unapproved > 0 ? `, and €${o.unapproved} went out without approval` : o.unpaid > 0 ? `, and €${o.unpaid} will never be paid` : ""}.{" "}
            With one type per state, {err ? `line ${err.line + 1} was refused before the first one ran` : `all ${st.calls.length} may run`}.
          </p>
          <p className="pg-takeaway">
            A state in the type is checked for every call, before the program runs, and a step uses up the old state. A state that you learn at run time still takes a match, once, where it comes in.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "The Rust Book, chapter 18.3", href: "https://doc.rust-lang.org/book/ch18-03-oo-design-patterns.html" },
        { title: "The Embedded Rust Book on typestate programming", href: "https://doc.rust-lang.org/stable/embedded-book/static-guarantees/typestate-programming.html" },
        { title: "Comprehensive Rust, typestate pattern", href: "https://google.github.io/comprehensive-rust/idiomatic/leveraging-the-type-system/typestate-pattern.html" },
      ]} />
    </PgFrame>
  );
}
