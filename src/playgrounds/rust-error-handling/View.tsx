"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  ANSWER, CHALLENGES, CONVERTED, STEPS, badLines, compare, init, lineText, returnsResult, signature, step,
  type Caller, type Defect, type Guess, type Outcome, type State, type Status, type StepId,
} from "./model";

const CSS = `
.rust-error-handling-file { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-error-handling-file button { width: 100%; display: grid; grid-template-columns: 1.4em minmax(0, 1fr) auto; gap: 8px; align-items: center; text-align: left; border: 1px solid var(--line); background: var(--surface); padding: 5px 8px; font-family: var(--f-code); font-size: .74rem; color: var(--ink); }
.rust-error-handling-file button.bad { border-color: var(--pain); }
.rust-error-handling-file .n { color: var(--ink-2); }
.rust-error-handling-file .st { font-size: .64rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); }
.rust-error-handling-file .imported .st { color: var(--good); font-weight: 700; }
.rust-error-handling-file .rejected .st, .rust-error-handling-file .stopped .st { color: var(--pain); font-weight: 700; }
.rust-error-handling-file .unread { opacity: .6; }
.rust-error-handling-out { margin: 0; padding: 8px 10px; border: 1px solid var(--line); background: var(--bg); font-family: var(--f-code); font-size: .76rem; overflow-wrap: anywhere; }
.rust-error-handling-out.bad { border-color: var(--pain); background: var(--pain-bg); }
.rust-error-handling-out.good { border-color: var(--good); background: var(--good-bg); }
.rust-error-handling-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rust-error-handling-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rust-error-handling-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rust-error-handling-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
.rust-error-handling-cmp { border-collapse: collapse; width: 100%; font-size: .84rem; }
.rust-error-handling-cmp th, .rust-error-handling-cmp td { border-bottom: 1px solid var(--line); padding: 4px 6px; text-align: left; vertical-align: top; }
.rust-error-handling-cmp th { font-weight: 600; }
.rust-error-handling-fresh { animation: pg-hop .3s var(--ease) both; }
@media (prefers-reduced-motion: reduce) { .rust-error-handling-fresh { animation: none; } }
`;

const DEFECT_NAME: Record<Defect, string> = { none: "good", amount: "decimal amount", column: "missing column", currency: "unknown currency" };
const STATUS_NAME: Record<Status, string> = { imported: "imported", rejected: "set aside", stopped: "stopped here", unread: "never read" };
const EXPR: Record<StepId, string> = {
  columns: "    let [id, cents, cur] = columns(line)",
  cents: "    let cents = cents.parse::<i64>()",
  currency: "    let currency = cur.parse::<Currency>()",
};
const END: Record<Outcome["end"], string> = { "compile-error": "does not compile", finished: "finished", "returned-err": "returned Err", panicked: "crashed" };

const GUESSES: { value: Guess; label: string }[] = [
  { value: "skip", label: "5: it skips line 3" },
  { value: "stop", label: "2: it stops at line 3" },
  { value: "zero", label: "6: line 3 counts as 0" },
];

function File({ st, onBreak }: { st: State; onBreak: (i: number) => void }) {
  return (
    <ul className="rust-error-handling-file">
      {st.file.map((d, i) => {
        const s = st.outcome?.lines[i];
        return (
          <li key={i}>
            <button className={[d !== "none" ? "bad" : "", s ?? ""].join(" ")} onClick={() => onBreak(i)}
              aria-label={`Line ${i + 1}, ${DEFECT_NAME[d]}${s ? `, ${STATUS_NAME[s]}` : ""}. Click to change what is wrong with it.`}>
              <span className="n">{i + 1}</span>
              <span>{lineText(i, d)}</span>
              <span className="st">{s ? STATUS_NAME[s] : d === "none" ? "" : DEFECT_NAME[d]}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Result({ st }: { st: State }) {
  if (!st.outcome?.compiles) return null;
  const bad = badLines(st.file);
  const rows = compare(st.file);
  const crash = rows[0].outcome, keep = rows[2].outcome;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your file under three designs</span>
      <table className="rust-error-handling-cmp">
        <thead><tr><th>Design</th><th>Imported</th><th>Never read</th><th>Ends</th></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.id}><td>{r.label}</td><td>{r.outcome.imported} of {st.file.length}</td><td>{r.outcome.unread}</td><td>{END[r.outcome.end]}</td></tr>)}
        </tbody>
      </table>
      {bad === 0
        ? <p>Every line is good, so all three designs look the same. Break a line to tell them apart.</p>
        : <p>
            You broke {bad} of {st.file.length} lines. With unwrap the import crashed on line {crash.at} and {crash.unread} {crash.unread === 1 ? "line was" : "lines were"} never
            read. With ? and a match, all {keep.imported} good lines were imported and {keep.rejected} {keep.rejected === 1 ? "was" : "were"} set aside with a reason.
          </p>}
      <p className="pg-takeaway">
        unwrap decides inside the parser, and its only answer is to crash. ? puts the failure in the return type, so the
        caller, which knows there are more lines, decides.
      </p>
    </div>
  );
}

export default function RustErrorHandling() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const d = st.design, o = st.outcome;
  const result = returnsResult(d);
  return (
    <PgFrame title="One bad line" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        A nightly job imports a bank&apos;s settlement file. <b>Click a line to break it</b> in a different way. Switch each
        step of the parser between <code>.unwrap()</code> and <code>?</code>, then run the import.
      </p>

      <PgPredict<Guess>
        question="Line 3 says 12.50 where the parser expects whole cents, and every step uses unwrap. How many of the 6 lines get imported?"
        options={GUESSES} value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.runs > 0} answer={ANSWER}
        explain="In the starting setup, parse returns an Err for line 3 and unwrap turns it into a panic. Lines 1 and 2 were already recorded. Lines 4 to 6 are fine, and nobody ever reads them."
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">settlement.csv</span>
          <File st={st} onBreak={(line) => dispatch({ type: "breakLine", line })} />
        </div>
        <div className="pg-card">
          <span className="label">The parser</span>
          <div className="pgc">
            <div className="pgc-line head"><code>{`fn parse_line(line: &str) -> ${signature(d)} {`}</code></div>
            {STEPS.map((s) => {
              const q = d.steps[s] === "try";
              const err = s === "cents" && o?.end === "compile-error";
              return (
                <div key={s} className={"pgc-line" + (err ? " bad" : q ? " new" : "")}>
                  <code>{EXPR[s]}<b>{q ? "?" : ".unwrap()"}</b>;</code>
                  <PgButton onClick={() => dispatch({ type: "toggleStep", step: s })} title={`Switch this step to ${q ? ".unwrap()" : "?"}`}>use {q ? "unwrap" : "?"}</PgButton>
                </div>
              );
            })}
            <div className="pgc-line"><code>{result ? "    Ok(Payout { id, cents, currency })" : "    Payout { id, cents, currency }"}</code></div>
            <div className="pgc-line head"><code>{"}"}</code></div>
          </div>
          <div>
            <PgButton onClick={() => dispatch({ type: "toggleFrom" })}>{d.fromImpl ? "Delete" : "Write"} impl From&lt;ParseIntError&gt; for LineError</PgButton>
          </div>
          <span className="label">The caller, for each line</span>
          {result
            ? <PgChoice<Caller> label="What the caller does with an Err" value={d.caller} onChange={(caller) => dispatch({ type: "caller", caller })}
                options={[{ value: "match", label: "match: set the line aside" }, { value: "try", label: "?: stop, return the error" }]} />
            : <p className="pg-note">parse_line returns a plain Payout, so the caller has no failure to handle. Nothing in the types says there is one.</p>}
        </div>
      </div>

      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "run" })}>Run the import</PgButton></div>

      {o && (
        <p key={`${st.runs}-${o.end}`} role="status" className={"rust-error-handling-out " + (o.end === "finished" ? "good" : "bad") + (reduced ? "" : " rust-error-handling-fresh")}>
          <b>{END[o.end]}{o.at ? ` on line ${o.at}` : ""}.</b> {o.message}
        </p>
      )}
      {o?.end === "finished" && o.rejected > 0 && (
        <ul className="rust-error-handling-goals" aria-label="Lines set aside">
          {st.file.map((x, i) => x !== "none" && <li key={i}>line {i + 1}: <code>{CONVERTED[x]}</code></li>)}
        </ul>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rust-error-handling-goals">
          {CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}
        </ul>
      </div>

      <Result st={st} />

      <PgSources links={[
        { title: "Railway Oriented Programming (Scott Wlaschin)", href: "https://fsharpforfunandprofit.com/rop/" },
        { title: "The Rust Book, chapter 9.2", href: "https://doc.rust-lang.org/book/ch09-02-recoverable-errors-with-result.html" },
      ]} />
    </PgFrame>
  );
}
