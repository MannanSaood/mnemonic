"use client";
import { useState } from "react";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  FIX_MINUTES, HUNCH_MINUTES, ROWS, alive, forecast, guessText, init, keyOf, keyVisible, listed, preset, rowsOf, seconds, step,
  type Fix, type Preset, type Run,
} from "./model";

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
const money = (c: number) => (c / 100).toFixed(2);
const time = (s: number) => (s < 60 ? `${s} s` : s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`);
type Guess = "again" | "half" | "patch";

function lesson(r: Run): string {
  const parts: string[] = [];
  if (r.ruledOut.length) parts.push(`Ruled out ${n(r.ruledOut.length, "guess", "guesses")}, because ${r.ruledOut.length === 1 ? "it" : "they"} predicted the opposite.`);
  if (r.shrunk) parts.push(`The failing input is now ${n(r.rows.length, "row")}.`);
  return parts.join(" ") || "Taught you nothing new. The guesses that are left all expected this.";
}

export default function DebuggingPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const runs = st.log.filter((e): e is Run => e.kind === "run");
  const fixes = st.log.filter((e): e is Fix => e.kind === "fix");
  const last = st.log[st.log.length - 1];
  const live = alive(st);
  const f = forecast(st);
  const rows = rowsOf(st.picked);
  const showKey = keyVisible(st);
  const same = (p: Preset) => preset(st, p).join() === st.picked.join();
  // both halves of the smallest failing input have been run and passed
  const split = st.smallest.length > 2 && (["first", "second"] as const).every((p) => runs.some((r) => !r.failed && r.rows.join() === preset(st, p).join()));

  return (
    <PgFrame title="Shrink the failing file" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <PgPredict<Guess>
        question="An importer adds up this 12-row bank file and comes out 2.50 short. The team has four guesses. What is the best first move?"
        options={[
          { value: "again", label: "Run the whole file again" },
          { value: "half", label: "Run half the file" },
          { value: "patch", label: "Fix the likeliest guess" },
        ]}
        value={guess}
        onChange={setGuess}
        revealed={st.fixed}
        answer="half"
        explain="Half the file gives a useful answer whether it passes or fails. Every guess already expects the whole file to fail, so running it again cannot tell them apart. A fix takes far longer than a run, and it tests one guess."
      />

      <p className="pg-rule"><b>Pick rows, then run only those.</b> Each guess says what it expects. When a run proves it wrong, it is crossed out. Find the cause and fix it.</p>

      <div className="sd-main">
        <div className="sd-col">
          <div className="pg-actions" aria-label="Pick rows">
            {([["all", "All"], ["first", "First half"], ["second", "Second half"], ["smallest", "Smallest failing"]] as [Preset, string][]).map(([p, label]) => (
              <button key={p} className="pg-btn sd-small" aria-pressed={same(p)} disabled={st.fixed} onClick={() => dispatch({ type: "pick", preset: p })}>{label}</button>
            ))}
          </div>
          <div className="sd-rows" role="group" aria-label="Rows in the file">
            {ROWS.map((r, i) => {
              const on = st.picked.includes(i);
              return (
                <button key={r.ref} className={"sd-row" + (on ? " on" : "") + (st.smallest.includes(i) ? "" : " gone")} aria-pressed={on} disabled={st.fixed} onClick={() => dispatch({ type: "toggle", row: i })}>
                  <span>{r.ref}</span><span className="sd-payee">{r.payee}</span><span className="sd-amt">{r.amount}</span>
                  {showKey && st.smallest.includes(i) && <span className="sd-key">key: {keyOf(r, st.fixed ? "|" : "")}</span>}
                </button>
              );
            })}
          </div>
          <small className="sd-dim">Faded rows are not needed for the failure. Halves are halves of the smallest failing input.</small>
        </div>

        <div className="sd-col">
          <span className="label">Guesses that can be wrong</span>
          <ul className="sd-guesses">
            {listed(st).map((g) => {
              const out = st.ruledOut.includes(g.id);
              return (
                <li key={g.id} className={out ? "out" : g.id === "key" ? "fresh" : ""}>
                  <b>{g.text}</b>
                  <span className="sd-exp">{out ? "ruled out" : st.fixed ? "confirmed" : rows.length ? `expects ${g.predictsFail(rows) ? "a failure" : "a pass"}` : "pick some rows"}</span>
                  {!out && !st.fixed && <PgButton onClick={() => dispatch({ type: "fix", guess: g.id })}>Fix this ({FIX_MINUTES} min)</PgButton>}
                </li>
              );
            })}
          </ul>
          {!live.length && !showKey && <p className="sd-hint"><b>Every guess is gone.</b> Keep shrinking. The rows that are left will show you the next one.</p>}
          {!st.fixed && showKey && <p className="sd-hint"><b>Two rows left.</b> Their keys are shown now. Compare them.</p>}
          {split && <p className="sd-hint"><b>Both halves pass alone.</b> So the failure needs a row from each. Pick “Smallest failing” and take out one row at a time.</p>}
        </div>
      </div>

      <div className="pg-actions sd-run">
        <PgButton primary disabled={st.fixed || !rows.length} onClick={() => dispatch({ type: "run" })}>Run {n(rows.length, "row")} ({time(rows.length * 10)})</PgButton>
        {!st.fixed && rows.length > 0 && live.length > 0 && (
          <span className="sd-dim">{f.fail && f.pass ? `${f.fail} expect a failure, ${f.pass} a pass. Either result rules something out.` : `Every guess left expects ${f.fail ? "a failure" : "a pass"}.`}</span>
        )}
      </div>

      <div className={"sd-last" + (last ? (last.kind === "run" ? (last.failed ? " bad" : " good") : last.worked ? " good" : " bad") : "")} aria-live="polite">
        {!last && <p>No runs yet.</p>}
        {last?.kind === "run" && <p><b>{last.failed ? `Failed: ${money(last.short)} short.` : "Passed: the total is right."}</b> {lesson(last)}</p>}
        {last?.kind === "fix" && !last.worked && <p><b>Still 2.50 short after the fix.</b> {FIX_MINUTES} minutes gone, and one guess ruled out.</p>}
        {last?.kind === "fix" && last.worked && <p><b>The whole file adds up.</b> The key now has a separator, so the two payments stay two.</p>}
      </div>

      <dl className="pg-stats sd-stats">
        <div><dt>Runs</dt><dd>{runs.length}</dd></div>
        <div className={fixes.some((x) => !x.worked) ? "bad" : ""}><dt>Wrong fixes</dt><dd>{fixes.filter((x) => !x.worked).length}</dd></div>
        <div><dt>Smallest failing input</dt><dd>{n(st.smallest.length, "row")}</dd></div>
        <div><dt>Time spent</dt><dd>{time(seconds(st))}</dd></div>
      </dl>

      {st.log.length > 1 && (
        <details className="sd-log">
          <summary>Your notes ({st.log.length})</summary>
          <ol>
            {st.log.map((e, i) => (
              <li key={i}>{e.kind === "run"
                ? `Ran ${n(e.rows.length, "row")}: ${e.failed ? "failed" : "passed"}. ${lesson(e)}`
                : `Fixed “${guessText(e.guess)}”: ${e.worked ? "it worked." : "no change."}`}</li>
            ))}
          </ol>
        </details>
      )}

      {st.fixed && (
        <div className="pg-result">
          <p className="pg-takeaway">
            You found it with {n(runs.length, "run")} and {n(fixes.length - 1, "wrong fix", "wrong fixes")} in {time(seconds(st))}.
            Fixing the four starting guesses in turn takes {HUNCH_MINUTES} minutes and leaves the bug in place, because the cause was not on the list.
            The last two rows put it there. Keep them as a test.
          </p>
        </div>
      )}

      <PgSources links={[
        { title: "Wizard Zines debugging mysteries", href: "https://mysteries.wizardzines.com/connection-timeout.html" },
        { title: "The Debugging Book on reducing failure-inducing inputs", href: "https://www.debuggingbook.org/html/DeltaDebugger.html" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.sd-main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; align-items: start; }
.sd-col { display: grid; gap: 8px; min-width: 0; }
.sd-small { font-size: .8rem; padding: 4px 8px; }
.sd-small[aria-pressed="true"] { border-color: var(--accent); background: var(--hl); }
.sd-rows { display: grid; gap: 2px; }
.sd-row { display: grid; grid-template-columns: 5.4em minmax(0, 1fr) auto; gap: 8px; text-align: left; border: 1px solid var(--line); border-left: 4px solid var(--line); background: var(--bg); color: var(--ink-2); padding: 3px 8px; font-family: var(--f-code); font-size: .74rem; }
.sd-row.on { border-left-color: var(--accent); background: var(--surface); color: var(--ink); }
.sd-row:not(.on) .sd-amt { text-decoration: line-through; }
.sd-row.gone { opacity: .6; }
.sd-payee { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-key { grid-column: 1 / -1; color: var(--accent); font-weight: 600; }
.sd-dim { color: var(--ink-2); font-size: .85rem; }
.sd-guesses { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.sd-guesses li { border: 1px solid var(--line); background: var(--bg); padding: 6px 8px; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; justify-content: space-between; font-size: .9rem; }
.sd-guesses b { flex: 1 1 100%; font-weight: 600; }
.sd-guesses li.out { opacity: .65; }
.sd-guesses li.out b { text-decoration: line-through; }
.sd-guesses li.fresh { border-color: var(--accent); }
.sd-guesses .pg-btn { font-size: .78rem; padding: 2px 8px; }
.sd-exp { font-family: var(--f-code); font-size: .68rem; text-transform: uppercase; letter-spacing: .05em; color: var(--ink-2); }
.sd-hint { margin: 0; border-left: 3px solid var(--accent); padding-left: 8px; font-size: .92rem; }
.sd-run { align-items: center; }
.sd-last { border-left: 3px solid var(--line); background: var(--bg); padding: 6px 10px; }
.sd-last p { margin: 0; }
.sd-last.good { border-left-color: var(--good); background: var(--good-bg); }
.sd-last.bad { border-left-color: var(--pain); background: var(--pain-bg); }
.sd-log ol { margin: 6px 0 0; padding-left: 1.5em; font-size: .9rem; }
@media (max-width: 760px) { .sd-main { grid-template-columns: minmax(0, 1fr); } .sd-stats { grid-template-columns: 1fr 1fr; } }
`;
